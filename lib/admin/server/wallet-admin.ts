import { adjustWallet } from "@/lib/billing/wallet-server";
import { deleteTaxRate, loadTaxRates, saveTaxRate } from "@/lib/billing/tax-server";
import type { AdminContext } from "./auth";
import { all, audit, bad, first, int, isoDate, mustFind, run, str, type Input, type Route } from "./http";
import { nowIso } from "./runtime";

/*
 * Yönetim › Cüzdan ve vergi (2026-12-11, kullanıcı isteği): işletme cüzdan bakiyeleri ve elle düzeltme, cüzdan kuponları
 * (hediye kredi yükleyen kodlar) ve ülkeye göre vergi oranları. Her yazma işlemi denetim kaydına düşer.
 */

async function walletOverview(ctx: AdminContext, { query }: Input) {
  const q = (query.get("q") ?? "").trim();
  const like = `%${q.replace(/[%_]/g, "")}%`;
  const [totals, orgs, recent] = await Promise.all([
    first<{ paid: number; gift: number; holders: number }>(ctx, "SELECT COALESCE(SUM(wallet_cents), 0) AS paid, COALESCE(SUM(gift_cents), 0) AS gift, SUM(CASE WHEN COALESCE(wallet_cents, 0) + COALESCE(gift_cents, 0) > 0 THEN 1 ELSE 0 END) AS holders FROM organizations"),
    all<{ id: string; name: string; plan: string; wallet_cents: number; gift_cents: number; last_at: string | null }>(ctx,
      `SELECT o.id, o.name, o.plan, COALESCE(o.wallet_cents, 0) AS wallet_cents, COALESCE(o.gift_cents, 0) AS gift_cents,
        (SELECT MAX(created_at) FROM wallet_transactions w WHERE w.org_id = o.id) AS last_at
       FROM organizations o WHERE ${q ? "(o.name LIKE ? OR o.id = ?)" : "COALESCE(o.wallet_cents, 0) + COALESCE(o.gift_cents, 0) > 0 OR EXISTS (SELECT 1 FROM wallet_transactions w WHERE w.org_id = o.id)"}
       ORDER BY COALESCE(o.wallet_cents, 0) + COALESCE(o.gift_cents, 0) DESC, o.name LIMIT 100`, ...(q ? [like, q] : [])),
    all<{ id: string; org_id: string; org_name: string | null; kind: string; amount_cents: number; status: string; note: string; created_at: string }>(ctx,
      "SELECT w.id, w.org_id, o.name AS org_name, w.kind, w.amount_cents, w.status, w.note, w.created_at FROM wallet_transactions w LEFT JOIN organizations o ON o.id = w.org_id ORDER BY w.created_at DESC LIMIT 40"),
  ]);
  const topups = await first<{ total: number }>(ctx, "SELECT COALESCE(SUM(amount_cents), 0) AS total FROM wallet_transactions WHERE kind = 'topup' AND created_at >= ?", new Date(Date.now() - 30 * 86_400_000).toISOString());
  return { totals: { paid: totals?.paid ?? 0, gift: totals?.gift ?? 0, holders: totals?.holders ?? 0, topups30: topups?.total ?? 0 }, orgs, recent };
}

async function adjustOrgWallet(ctx: AdminContext, { params, body }: Input) {
  const org = await mustFind<{ id: string; name: string }>(ctx, "SELECT id, name FROM organizations WHERE id = ?", params.orgId ?? "", "İşletme");
  const cents = int(body.cents, "Tutar", -1_000_000, 1_000_000);
  if (!cents) throw bad("Sıfırdan farklı bir tutar girin.");
  const note = str(body, "note", { required: true, max: 160, label: "Gerekçe" }) ?? "";
  await adjustWallet(ctx.d1, org.id, cents, note);
  await audit(ctx, "billing.wallet_adjust", "organization", org.id, `${org.name}: ${cents > 0 ? "+" : "−"}${(Math.abs(cents) / 100).toFixed(2)} USD · ${note}`);
  return { ok: true };
}

async function listWalletCoupons(ctx: AdminContext) {
  const [items, recent] = await Promise.all([
    all(ctx, "SELECT code, description, amount_cents, max_redemptions, redemptions, expires_at, active, created_by, created_at FROM wallet_coupons ORDER BY created_at DESC LIMIT 200"),
    all(ctx, "SELECT r.code, r.org_id, o.name AS org_name, r.amount_cents, r.created_at FROM wallet_coupon_redemptions r LEFT JOIN organizations o ON o.id = r.org_id ORDER BY r.created_at DESC LIMIT 30"),
  ]);
  return { items, recent };
}

async function createWalletCoupon(ctx: AdminContext, { body }: Input) {
  const code = (str(body, "code", { required: true, max: 24, label: "Kod" }) ?? "").toUpperCase();
  if (!/^[A-Z0-9][A-Z0-9-]{2,23}$/.test(code)) throw bad("Kod harf veya rakamla başlayan 3–24 karakter olmalı (harf, rakam, -).");
  const amount = int(body.amountCents, "Tutar", 100, 100_000);
  const max = body.maxRedemptions === null || body.maxRedemptions === undefined || body.maxRedemptions === "" ? null : int(body.maxRedemptions, "Kullanım sınırı", 1, 100_000);
  const expiresAt = isoDate(body.expiresAt, "Son kullanma");
  const exists = await first(ctx, "SELECT code FROM wallet_coupons WHERE code = ?", code);
  if (exists) throw bad("Bu kodla bir cüzdan kuponu zaten var.");
  await run(ctx, "INSERT INTO wallet_coupons (code, description, amount_cents, max_redemptions, redemptions, expires_at, active, created_by, created_at) VALUES (?, ?, ?, ?, 0, ?, 1, ?, ?)",
    code, str(body, "description", { max: 160, label: "Açıklama" }) ?? "", amount, max, expiresAt, ctx.admin.email, nowIso());
  await audit(ctx, "billing.wallet_coupon_create", "wallet_coupon", code, `${code}: ${(amount / 100).toFixed(2)} USD hediye kredi${max ? ` · ${max} kullanım` : ""}`);
  return { ok: true, code };
}

async function updateWalletCoupon(ctx: AdminContext, { params, body }: Input) {
  const coupon = await mustFind<{ code: string }>(ctx, "SELECT code FROM wallet_coupons WHERE code = ?", (params.code ?? "").toUpperCase(), "Cüzdan kuponu");
  if (!("active" in body)) throw bad("Değişiklik yok.");
  const active = body.active ? 1 : 0;
  await run(ctx, "UPDATE wallet_coupons SET active = ? WHERE code = ?", active, coupon.code);
  await audit(ctx, "billing.wallet_coupon_update", "wallet_coupon", coupon.code, `${coupon.code}: ${active ? "etkinleştirildi" : "durduruldu"}`);
  return { ok: true };
}

async function listTaxRates(ctx: AdminContext) {
  return { items: await loadTaxRates(ctx.d1, true) };
}

async function upsertTaxRate(ctx: AdminContext, { body }: Input) {
  const saved = await saveTaxRate(ctx.d1, body);
  await audit(ctx, "billing.tax_rate_save", "tax_rate", saved.country, `${saved.country} · ${saved.label} %${saved.rate}${saved.active ? "" : " (kapalı)"}`);
  return { ok: true, item: saved };
}

async function removeTaxRate(ctx: AdminContext, { params }: Input) {
  const country = (params.country ?? "").toUpperCase();
  await deleteTaxRate(ctx.d1, country);
  await audit(ctx, "billing.tax_rate_delete", "tax_rate", country, `${country} vergi oranı silindi`);
  return { ok: true };
}

export const WALLET_ADMIN_ROUTES: Route[] = [
  { method: "GET", path: "wallets", permission: "billing.read", handler: walletOverview },
  { method: "POST", path: "wallets/:orgId/adjust", permission: "billing.write", handler: adjustOrgWallet },
  { method: "GET", path: "wallet-coupons", permission: "billing.read", handler: listWalletCoupons },
  { method: "POST", path: "wallet-coupons", permission: "billing.write", handler: createWalletCoupon },
  { method: "PATCH", path: "wallet-coupons/:code", permission: "billing.write", handler: updateWalletCoupon },
  { method: "GET", path: "tax-rates", permission: "billing.read", handler: listTaxRates },
  { method: "POST", path: "tax-rates", permission: "billing.write", handler: upsertTaxRate },
  { method: "DELETE", path: "tax-rates/:country", permission: "billing.write", handler: removeTaxRate },
];
