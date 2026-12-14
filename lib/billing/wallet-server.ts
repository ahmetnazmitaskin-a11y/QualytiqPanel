import { AdminHttpError, appUrl, newId, nowIso, type D1Like } from "@/lib/admin/server/runtime";
import { firstName, sendEmail } from "@/lib/email/server";
import { requestOrigin } from "@/lib/runtime-context";
import { GIFT_EXPIRY_MONTHS, GIFT_HOLD_DAYS, REFERRAL_MONTHLY_CAP, REFERRAL_PURCHASE_REWARD, REFERRAL_SIGNUP_REWARD, type WalletKind, type WalletStatus } from "@/lib/billing/wallet";

/*
 * Cüzdan defteri (lib/billing/wallet.ts kuralları). Ödeme sağlayıcısından bağımsızdır; paddle.ts ve entegrasyon eşitlemesi buradaki
 * işlevleri çağırır. D1'de işlem (transaction) yoktur: bakiye değişiklikleri koşullu tek güncellemeyle yapılır, defter satırı ardından yazılır.
 */

type Changes = { meta?: { changes?: number } };
const changed = (result: unknown) => ((result as Changes)?.meta?.changes ?? 0) > 0;
const DAY = 86_400_000;
const addMonths = (iso: string, months: number) => { const date = new Date(iso); date.setMonth(date.getMonth() + months); return date.toISOString(); };

export type LedgerEntry = {
  orgId: string; kind: WalletKind; amountCents: number; source: "paid" | "gift" | "mixed"; status?: WalletStatus; note: string;
  paidCents?: number; availableAt?: string | null; expiresAt?: string | null; remainingCents?: number; providerRef?: string | null; refOrgId?: string | null; flag?: string | null;
};

export async function addEntry(d1: D1Like, entry: LedgerEntry) {
  const id = newId("wtx");
  await d1.prepare(`INSERT INTO wallet_transactions (id, org_id, kind, amount_cents, paid_cents, note, provider_ref, created_at, status, source, available_at, expires_at, remaining_cents, ref_org_id, flag)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .bind(id, entry.orgId, entry.kind, entry.amountCents, entry.paidCents ?? 0, entry.note, entry.providerRef ?? null, nowIso(), entry.status ?? "active", entry.source,
      entry.availableAt ?? null, entry.expiresAt ?? null, entry.remainingCents ?? 0, entry.refOrgId ?? null, entry.flag ?? null).run();
  return id;
}

/** Hemen kullanılabilir hediye kredi (yükleme bonusu): 12 ay geçerli. */
export async function grantGift(d1: D1Like, orgId: string, kind: WalletKind, cents: number, note: string, providerRef: string | null = null) {
  if (cents <= 0) return;
  await d1.prepare("UPDATE organizations SET gift_cents = gift_cents + ?, updated_at = ? WHERE id = ?").bind(cents, nowIso(), orgId).run();
  await addEntry(d1, { orgId, kind, amountCents: cents, source: "gift", note, expiresAt: addMonths(nowIso(), GIFT_EXPIRY_MONTHS), remainingCents: cents, providerRef });
}

/** Bekleyen hediye (davet ödülü): 14 gün sonra kullanılabilir olur, ondan 12 ay sonra sona erer. */
async function pendingGift(d1: D1Like, entry: Omit<LedgerEntry, "source" | "status" | "availableAt" | "expiresAt" | "remainingCents">) {
  const availableAt = new Date(Date.now() + GIFT_HOLD_DAYS * DAY).toISOString();
  return addEntry(d1, { ...entry, source: "gift", status: "pending", availableAt, expiresAt: addMonths(availableAt, GIFT_EXPIRY_MONTHS) });
}

async function emailOwner(d1: D1Like, orgId: string, subject: string, body: string) {
  try {
    const owner = await d1.prepare("SELECT email, name FROM platform_users WHERE org_id = ? AND role = 'Owner' AND status = 'active' LIMIT 1").bind(orgId).first<{ email: string; name: string }>();
    if (!owner) return;
    const url = `${await appUrl(requestOrigin())}/dashboard/billing/wallet`;
    await sendEmail(d1, { to: owner.email, orgId, template: "wallet:referral", subject, text: `Merhaba ${firstName(owner.name)},\n\n${body}\n\nCüzdanınız: ${url}` });
  } catch (error) { console.error("[wallet] e-posta", error); }
}

/**
 * Bekleyen hediyeleri kesinleştirir ve süresi dolanları kapatır. orgId verilirse yalnız o işletme (okuma/harcama öncesi), verilmezse
 * tümü (zamanlanmış iş). Satın alma ödülü, davet edilenin ödemesi iade edildiyse verilmez.
 */
export async function settleWallet(d1: D1Like, orgId?: string) {
  const now = nowIso();
  const scope = orgId ? " AND org_id = ?" : "";
  const due = (await d1.prepare(`SELECT id, org_id, kind, amount_cents, ref_org_id, provider_ref FROM wallet_transactions WHERE status = 'pending' AND available_at <= ?${scope} LIMIT 200`)
    .bind(...(orgId ? [now, orgId] : [now])).all<{ id: string; org_id: string; kind: string; amount_cents: number; ref_org_id: string | null; provider_ref: string | null }>()).results ?? [];
  for (const row of due) {
    if (row.kind === "referral_purchase" && row.ref_org_id && row.provider_ref && !row.provider_ref.startsWith("wallet:")) {
      const ok = await d1.prepare("SELECT 1 AS ok FROM invoices WHERE org_id = ? AND provider_ref = ? AND status = 'paid' AND COALESCE(refunded_cents, 0) = 0").bind(row.ref_org_id, row.provider_ref).first();
      if (!ok) { await d1.prepare("UPDATE wallet_transactions SET status = 'revoked', flag = 'refunded' WHERE id = ? AND status = 'pending'").bind(row.id).run(); continue; }
    }
    if (!changed(await d1.prepare("UPDATE wallet_transactions SET status = 'active', remaining_cents = amount_cents WHERE id = ? AND status = 'pending'").bind(row.id).run())) continue;
    await d1.prepare("UPDATE organizations SET gift_cents = gift_cents + ?, updated_at = ? WHERE id = ?").bind(row.amount_cents, now, row.org_id).run();
    await emailOwner(d1, row.org_id, `Cüzdanınıza ${(row.amount_cents / 100).toFixed(2)} $ hediye kredi eklendi`,
      `Davet ödülünüzün 14 günlük bekleme süresi doldu ve ${(row.amount_cents / 100).toFixed(2)} $ hediye kredi kullanılabilir oldu. Krediyi paket, ek kullanıcı, ek şube ve AI yanıt paketlerinde kullanabilirsiniz; ${GIFT_EXPIRY_MONTHS} ay geçerlidir.`);
  }
  const expired = (await d1.prepare(`SELECT id, org_id, remaining_cents FROM wallet_transactions WHERE status = 'active' AND source = 'gift' AND remaining_cents > 0 AND expires_at <= ?${scope} LIMIT 200`)
    .bind(...(orgId ? [now, orgId] : [now])).all<{ id: string; org_id: string; remaining_cents: number }>()).results ?? [];
  for (const row of expired) {
    if (!changed(await d1.prepare("UPDATE wallet_transactions SET status = 'expired', remaining_cents = 0 WHERE id = ? AND status = 'active' AND remaining_cents = ?").bind(row.id, row.remaining_cents).run())) continue;
    await d1.prepare("UPDATE organizations SET gift_cents = MAX(0, gift_cents - ?), updated_at = ? WHERE id = ?").bind(row.remaining_cents, now, row.org_id).run();
    await addEntry(d1, { orgId: row.org_id, kind: "expire", amountCents: -row.remaining_cents, source: "gift", note: "Hediye kredinin süresi doldu" });
  }
}

/** Cüzdandan harcama: önce hediye kredi, sonra ödenmiş bakiye. Yetersizse 409 ve eksik tutar döner. */
/**
 * Otomatik fatura (2026-12-11): ödeme sağlayıcısının kesmediği ödemeler (cüzdandan yapılan satın alımlar, yerel önizleme yüklemeleri)
 * Faturalar listesine "ödendi" olarak düşer. Numara QL-YYYYAA-XXXXXX; açıklama satırı period alanındadır. Kartla ödenenlerin
 * faturasını Paddle keser ve webhook'ta eklenir. Cüzdan faturaları gelir toplamına katılmaz (para yüklemede zaten alınmıştır).
 */
export async function recordInvoice(d1: D1Like, orgId: string, cents: number, description: string, providerRef: string) {
  if (cents <= 0) return;
  const now = nowIso();
  const number = `QL-${now.slice(0, 7).replace("-", "")}-${crypto.getRandomValues(new Uint32Array(1))[0].toString(36).toUpperCase().padStart(6, "0").slice(0, 6)}`;
  await d1.prepare("INSERT INTO invoices (id, org_id, number, period, amount_cents, status, issued_at, paid_at, refunded_cents, provider_ref) SELECT ?, ?, ?, ?, ?, 'paid', ?, ?, 0, ? WHERE NOT EXISTS (SELECT 1 FROM invoices WHERE provider_ref = ?)")
    .bind(newId("inv"), orgId, number, description.slice(0, 160), cents, now, now, providerRef, providerRef).run();
}

export async function spendWallet(d1: D1Like, orgId: string, cents: number, note: string, providerRef: string | null = null) {
  if (cents <= 0) return { gift: 0, paid: 0, entryId: null as string | null };
  await settleWallet(d1, orgId);
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const org = await d1.prepare("SELECT wallet_cents, gift_cents FROM organizations WHERE id = ?").bind(orgId).first<{ wallet_cents: number; gift_cents: number }>();
    if (!org) throw new AdminHttpError(404, "İşletme bulunamadı.");
    const total = org.wallet_cents + org.gift_cents;
    if (total < cents) throw new AdminHttpError(409, `Cüzdan bakiyeniz yetersiz: ${((cents - total) / 100).toFixed(2)} $ eksik. Cüzdana yükleme yapın ya da kartla ödeyin.`);
    const gift = Math.min(org.gift_cents, cents);
    const paid = cents - gift;
    const ok = changed(await d1.prepare("UPDATE organizations SET gift_cents = gift_cents - ?, wallet_cents = wallet_cents - ?, updated_at = ? WHERE id = ? AND gift_cents = ? AND wallet_cents = ?")
      .bind(gift, paid, nowIso(), orgId, org.gift_cents, org.wallet_cents).run());
    if (!ok) continue;
    // Hediye kredi en erken sona erecek kalemden düşülür.
    let left = gift;
    if (left > 0) {
      const grants = (await d1.prepare("SELECT id, remaining_cents FROM wallet_transactions WHERE org_id = ? AND status = 'active' AND source = 'gift' AND remaining_cents > 0 ORDER BY expires_at ASC").bind(orgId).all<{ id: string; remaining_cents: number }>()).results ?? [];
      for (const grant of grants) {
        if (left <= 0) break;
        const take = Math.min(grant.remaining_cents, left);
        await d1.prepare("UPDATE wallet_transactions SET remaining_cents = remaining_cents - ? WHERE id = ?").bind(take, grant.id).run();
        left -= take;
      }
    }
    const entryId = await addEntry(d1, { orgId, kind: "spend", amountCents: -cents, paidCents: paid, source: gift && paid ? "mixed" : gift ? "gift" : "paid", note, providerRef });
    await recordInvoice(d1, orgId, cents, note, `wallet:${entryId}`);
    return { gift, paid, entryId };
  }
  throw new AdminHttpError(409, "Cüzdan bakiyesi aynı anda değişti. Lütfen tekrar deneyin.");
}

/**
 * Davet kayıt ödülü (iki tarafa 1 $, 14 gün bekler). Koşullar: davetle gelmiş, sahibinin e-postası doğrulanmış, platform eşitlemesi en az
 * bir yorum aktarmış ve aynı işletme (aynı platform yorum kimlikleri) başka bir hesapta bağlı değil. Davet eden ayda en çok 5 ödül alır.
 */
export async function referralSignupReward(d1: D1Like, orgId: string) {
  const org = await d1.prepare("SELECT name, referred_by, referral_signup_rewarded_at FROM organizations WHERE id = ?").bind(orgId).first<{ name: string; referred_by: string | null; referral_signup_rewarded_at: string | null }>();
  if (!org?.referred_by || org.referral_signup_rewarded_at) return;
  const verified = await d1.prepare("SELECT 1 AS ok FROM platform_users WHERE org_id = ? AND role = 'Owner' AND email_verified_at IS NOT NULL LIMIT 1").bind(orgId).first();
  if (!verified) return;
  const sample = (await d1.prepare("SELECT platform, external_id FROM reviews WHERE org_id = ? AND external_id IS NOT NULL LIMIT 20").bind(orgId).all<{ platform: string; external_id: string }>()).results ?? [];
  if (!sample.length) return;
  if (!changed(await d1.prepare("UPDATE organizations SET referral_signup_rewarded_at = ? WHERE id = ? AND referral_signup_rewarded_at IS NULL AND referred_by IS NOT NULL").bind(nowIso(), orgId).run())) return;
  const cents = REFERRAL_SIGNUP_REWARD * 100;
  let duplicate = false;
  for (const item of sample.slice(0, 5)) {
    if (await d1.prepare("SELECT 1 AS ok FROM reviews WHERE platform = ? AND external_id = ? AND org_id <> ? LIMIT 1").bind(item.platform, item.external_id, orgId).first()) { duplicate = true; break; }
  }
  if (duplicate) {
    // Aynı işletme başka hesapta bağlı: ödül verilmez, yönetim panelinde incelenmek üzere işaretlenir.
    await addEntry(d1, { orgId: org.referred_by, kind: "referral_signup", amountCents: cents, source: "gift", status: "revoked", note: `Davet kayıt ödülü · ${org.name}`, refOrgId: orgId, flag: "duplicate_platform" });
    return;
  }
  const monthStart = new Date(); monthStart.setUTCDate(1); monthStart.setUTCHours(0, 0, 0, 0);
  const used = await d1.prepare("SELECT COUNT(*) AS total FROM wallet_transactions WHERE org_id = ? AND kind = 'referral_signup' AND ref_org_id IS NOT NULL AND note LIKE 'Davet kayıt%' AND status IN ('pending', 'active', 'expired') AND created_at >= ?").bind(org.referred_by, monthStart.toISOString()).first<{ total: number }>();
  if ((used?.total ?? 0) >= REFERRAL_MONTHLY_CAP) {
    await addEntry(d1, { orgId: org.referred_by, kind: "referral_signup", amountCents: cents, source: "gift", status: "revoked", note: `Davet kayıt ödülü · ${org.name}`, refOrgId: orgId, flag: "monthly_cap" });
  } else {
    await pendingGift(d1, { orgId: org.referred_by, kind: "referral_signup", amountCents: cents, note: `Davet kayıt ödülü · ${org.name}`, refOrgId: orgId });
  }
  await pendingGift(d1, { orgId, kind: "referral_signup", amountCents: cents, note: "Davetle katılım ödülü", refOrgId: org.referred_by });
}

/** Davet satın alma ödülü: davet edilenin ilk paket ödemesinde davet edene 10 $ (14 gün bekler; ödeme iade edilirse verilmez). */
export async function referralPurchaseReward(d1: D1Like, orgId: string, providerRef: string) {
  if (!changed(await d1.prepare("UPDATE organizations SET referral_rewarded_at = ? WHERE id = ? AND referred_by IS NOT NULL AND referral_rewarded_at IS NULL").bind(nowIso(), orgId).run())) return;
  const org = await d1.prepare("SELECT name, referred_by FROM organizations WHERE id = ?").bind(orgId).first<{ name: string; referred_by: string }>();
  if (!org?.referred_by) return;
  // Satın alma ödülü de ayda 5 ile sınırlıdır (2026-12-11 kullanıcı kararı: aylık en fazla 5 × 1 $ + 5 × 10 $).
  const monthStart = new Date(); monthStart.setUTCDate(1); monthStart.setUTCHours(0, 0, 0, 0);
  const used = await d1.prepare("SELECT COUNT(*) AS total FROM wallet_transactions WHERE org_id = ? AND kind = 'referral_purchase' AND status IN ('pending', 'active', 'expired') AND created_at >= ?").bind(org.referred_by, monthStart.toISOString()).first<{ total: number }>();
  const entry = { orgId: org.referred_by, kind: "referral_purchase" as const, amountCents: REFERRAL_PURCHASE_REWARD * 100, note: `Davet satın alma ödülü · ${org.name}`, refOrgId: orgId, providerRef };
  if ((used?.total ?? 0) >= REFERRAL_MONTHLY_CAP) await addEntry(d1, { ...entry, source: "gift", status: "revoked", flag: "monthly_cap" });
  else await pendingGift(d1, entry);
}

/* ------------------------------------------------------------ Yönetim paneli */

export async function listReferralGrants(d1: D1Like, filter: string) {
  const where = filter === "flagged" ? "w.flag IS NOT NULL" : filter === "pending" ? "w.status = 'pending'" : "1 = 1";
  return (await d1.prepare(`SELECT w.id, w.org_id, o.name AS org_name, w.kind, w.amount_cents, w.status, w.flag, w.available_at, w.created_at, w.ref_org_id, r.name AS ref_name
    FROM wallet_transactions w LEFT JOIN organizations o ON o.id = w.org_id LEFT JOIN organizations r ON r.id = w.ref_org_id
    WHERE w.kind IN ('referral_signup', 'referral_purchase') AND ${where} ORDER BY w.created_at DESC LIMIT 200`).all()).results ?? [];
}

/** Ödülü geri al: bekleyen iptal edilir; kesinleşmişse kalan kredi bakiyeden düşülür. */
export async function revokeReferralGrant(d1: D1Like, id: string) {
  const row = await d1.prepare("SELECT id, org_id, status, remaining_cents FROM wallet_transactions WHERE id = ? AND kind IN ('referral_signup', 'referral_purchase')").bind(id).first<{ id: string; org_id: string; status: string; remaining_cents: number }>();
  if (!row) throw new AdminHttpError(404, "Ödül bulunamadı.");
  if (row.status === "pending") {
    await d1.prepare("UPDATE wallet_transactions SET status = 'revoked', flag = COALESCE(flag, 'admin') WHERE id = ? AND status = 'pending'").bind(id).run();
  } else if (row.status === "active") {
    if (!changed(await d1.prepare("UPDATE wallet_transactions SET status = 'revoked', remaining_cents = 0, flag = COALESCE(flag, 'admin') WHERE id = ? AND status = 'active'").bind(id).run())) return { ok: true };
    if (row.remaining_cents > 0) {
      await d1.prepare("UPDATE organizations SET gift_cents = MAX(0, gift_cents - ?), updated_at = ? WHERE id = ?").bind(row.remaining_cents, nowIso(), row.org_id).run();
      await addEntry(d1, { orgId: row.org_id, kind: "revoke", amountCents: -row.remaining_cents, source: "gift", note: "Davet ödülü geri alındı" });
    }
  } else throw new AdminHttpError(409, "Bu ödül zaten kapanmış.");
  return { ok: true };
}

/**
 * Cüzdan kuponu (2026-12-11): /admin'de oluşturulan kod, hediye kredi olarak hemen yüklenir (12 ay geçerli). Her işletme bir kodu
 * bir kez kullanır; kullanım sınırı ve son tarih koşullu güncellemeyle denetlenir.
 */
export async function redeemWalletCoupon(d1: D1Like, orgId: string, rawCode: string) {
  const code = rawCode.trim().toUpperCase();
  if (!/^[A-Z0-9-]{3,24}$/.test(code)) throw new AdminHttpError(400, "Kupon kodu geçersiz.");
  const coupon = await d1.prepare("SELECT code, amount_cents, max_redemptions, redemptions, expires_at, active FROM wallet_coupons WHERE code = ?").bind(code)
    .first<{ code: string; amount_cents: number; max_redemptions: number | null; redemptions: number; expires_at: string | null; active: number }>();
  if (!coupon || !coupon.active) throw new AdminHttpError(404, "Bu kupon bulunamadı ya da kullanıma kapalı.");
  if (coupon.expires_at && coupon.expires_at < nowIso()) throw new AdminHttpError(400, "Bu kuponun süresi dolmuş.");
  const used = await d1.prepare("SELECT code FROM wallet_coupon_redemptions WHERE code = ? AND org_id = ?").bind(code, orgId).first();
  if (used) throw new AdminHttpError(409, "Bu kuponu daha önce kullandınız.");
  const claimed = await d1.prepare("UPDATE wallet_coupons SET redemptions = redemptions + 1 WHERE code = ? AND active = 1 AND (max_redemptions IS NULL OR redemptions < max_redemptions)").bind(code).run();
  if (!changed(claimed)) throw new AdminHttpError(409, "Bu kuponun kullanım sınırı doldu.");
  await d1.prepare("INSERT INTO wallet_coupon_redemptions (code, org_id, amount_cents, created_at) VALUES (?, ?, ?, ?)").bind(code, orgId, coupon.amount_cents, nowIso()).run();
  await grantGift(d1, orgId, "coupon", coupon.amount_cents, `Kupon: ${code}`, `coupon:${code}`);
  return { ok: true, code, amount: coupon.amount_cents / 100 };
}

/** /admin › Cüzdanlar: elle düzeltme. Artı tutar hediye kredi olarak eklenir; eksi tutar önce hediye krediden, sonra bakiyeden düşer. */
export async function adjustWallet(d1: D1Like, orgId: string, cents: number, note: string) {
  if (!Number.isInteger(cents) || cents === 0 || Math.abs(cents) > 1_000_000) throw new AdminHttpError(400, "Tutar geçersiz (en fazla 10.000 USD).");
  if (cents > 0) {
    await grantGift(d1, orgId, "adjust", cents, note || "Yönetici düzeltmesi");
    return { ok: true };
  }
  const org = await d1.prepare("SELECT COALESCE(gift_cents, 0) AS gift, COALESCE(wallet_cents, 0) AS paid FROM organizations WHERE id = ?").bind(orgId).first<{ gift: number; paid: number }>();
  if (!org) throw new AdminHttpError(404, "İşletme bulunamadı.");
  const amount = -cents;
  if (amount > org.gift + org.paid) throw new AdminHttpError(400, "Düşülecek tutar bakiyeden fazla.");
  const fromGift = Math.min(org.gift, amount);
  const fromPaid = amount - fromGift;
  const result = await d1.prepare("UPDATE organizations SET gift_cents = gift_cents - ?, wallet_cents = wallet_cents - ?, updated_at = ? WHERE id = ? AND gift_cents >= ? AND wallet_cents >= ?")
    .bind(fromGift, fromPaid, nowIso(), orgId, fromGift, fromPaid).run();
  if (!changed(result)) throw new AdminHttpError(409, "Bakiye değişti; tekrar deneyin.");
  // Hediye kalemleri harcamadaki gibi en erken sona erecekten azaltılır (süre sonu düşümü bakiyeyi aşmasın).
  let left = fromGift;
  const grants = left > 0 ? (await d1.prepare("SELECT id, remaining_cents FROM wallet_transactions WHERE org_id = ? AND status = 'active' AND source = 'gift' AND remaining_cents > 0 ORDER BY expires_at ASC").bind(orgId).all<{ id: string; remaining_cents: number }>()).results ?? [] : [];
  for (const grant of grants) {
    if (left <= 0) break;
    const take = Math.min(grant.remaining_cents, left);
    await d1.prepare("UPDATE wallet_transactions SET remaining_cents = remaining_cents - ? WHERE id = ?").bind(take, grant.id).run();
    left -= take;
  }
  await addEntry(d1, { orgId, kind: "adjust", amountCents: -amount, paidCents: fromPaid, source: fromPaid && fromGift ? "mixed" : fromPaid ? "paid" : "gift", note: note || "Yönetici düzeltmesi" });
  return { ok: true };
}
