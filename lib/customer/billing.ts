import { AdminHttpError } from "@/lib/admin/server/runtime";
import { reviewDb } from "@/lib/reviews/server";
import { PERMISSION } from "@/lib/team-permissions";
import { requirePermission, resolveClient } from "./server";

/*
 * Müşteri paneli abonelik geçmişi (yalnız sunucu): işletmenin faturaları ve paket/abonelik olayları (mrr_events).
 * Ödeme sağlayıcısı bağlanana kadar faturalar yönetici panelinden kesilir; ödeme kayıtları ödenen/başarısız faturalardan türetilir.
 */

const PLAN_NAMES: Record<string, string> = { trial: "Deneme", starter: "Starter", growth: "Growth", pro: "Pro", enterprise: "Enterprise" };
const EVENT_TITLES: Record<string, string> = { new: "Abonelik başladı", expansion: "Paket yükseltildi", contraction: "Paket düşürüldü", churn: "Abonelik sona erdi", reactivation: "Abonelik yeniden etkinleşti" };
const STATUS: Record<string, "Ödendi" | "Bekliyor" | "Başarısız"> = { paid: "Ödendi", pending: "Bekliyor", failed: "Başarısız", refunded: "Ödendi", void: "Başarısız" };

// Abonelik sayfalarındaki tek tarih biçimi: "5 Ara 2026" (billing-center.tsx › formatBillingDate ile aynı).
const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("tr-TR", { day: "numeric", month: "short", year: "numeric" }) : "");
const usd = (cents: number) => Math.round(cents) / 100;

export async function billingHistory(clientId: unknown) {
  const d1 = await reviewDb();
  const identity = await resolveClient(d1, clientId);
  if (!identity) throw new AdminHttpError(401, "Oturum bulunamadı. Sayfayı yenileyin.");
  // Faturalar ve ödemeler yalnız faturalandırma izniyle (hazır rollerde Owner) görülür.
  await requirePermission(d1, identity, PERMISSION.billing);
  const org = await d1.prepare("SELECT plan, status, created_at, trial_ends_at, renews_at, cancelled_at FROM organizations WHERE id = ?").bind(identity.orgId)
    .first<{ plan: string; status: string; created_at: string; trial_ends_at: string | null; renews_at: string | null; cancelled_at: string | null }>();
  const [invoiceRows, events] = await Promise.all([
    d1.prepare("SELECT id, number, period, amount_cents, status, issued_at, paid_at, refunded_cents, provider_ref FROM invoices WHERE org_id = ? ORDER BY issued_at DESC LIMIT 60").bind(identity.orgId)
      .all<{ id: string; number: string; period: string; amount_cents: number; status: string; issued_at: string; paid_at: string | null; refunded_cents: number; provider_ref: string | null }>(),
    d1.prepare("SELECT type, amount_cents, note, created_at FROM mrr_events WHERE org_id = ? ORDER BY created_at DESC LIMIT 40").bind(identity.orgId)
      .all<{ type: string; amount_cents: number; note: string; created_at: string }>(),
  ]);
  const planName = PLAN_NAMES[org?.plan ?? "trial"] ?? org?.plan ?? "";
  const invoices = invoiceRows.results.map((row) => ({
    id: row.number || row.id, period: row.period, amount: usd(row.amount_cents), status: STATUS[row.status] ?? "Bekliyor", date: day(row.issued_at), paidAt: day(row.paid_at), plan: row.number.startsWith("QL-") ? "" : planName,
    method: row.provider_ref?.startsWith("wallet:") ? "Cüzdan" : row.provider_ref ? "Kart" : "Havale / sözleşme",
    // Panelin kestiği faturalarda (QL-…) açıklama satırı period alanındadır.
    lines: [{ label: row.number.startsWith("QL-") ? row.period : `${planName} · ${row.period}`, amount: usd(row.amount_cents) }, ...(row.refunded_cents ? [{ label: "İade", amount: -usd(row.refunded_cents) }] : [])],
  }));
  const payments = invoiceRows.results.filter((row) => row.status === "paid" || row.status === "failed" || row.status === "refunded").map((row) => ({
    id: `pay-${row.id}`, date: day(row.paid_at ?? row.issued_at), amount: usd(row.amount_cents), method: row.provider_ref?.startsWith("wallet:") ? "Cüzdan" : "Kart", result: (row.status === "failed" ? "Başarısız" : "Başarılı") as "Başarılı" | "Başarısız",
    note: row.status === "refunded" ? "İade edildi" : row.status === "failed" ? "Ödeme alınamadı" : "", invoice: row.number || row.id,
  }));
  const timeline = [
    ...events.results.map((event) => ({ at: event.created_at, date: day(event.created_at), title: EVENT_TITLES[event.type] ?? "Abonelik değişikliği", detail: event.note || `${event.amount_cents >= 0 ? "+" : ""}${usd(event.amount_cents).toLocaleString("tr-TR")} USD aylık` })),
    ...(org?.cancelled_at ? [{ at: org.cancelled_at, date: day(org.cancelled_at), title: "İptal talebi", detail: "Haklar dönem sonuna kadar sürer." }] : []),
    ...(org ? [{ at: org.created_at, date: day(org.created_at), title: "Hesap açıldı", detail: org.trial_ends_at ? `Deneme ${day(org.trial_ends_at)} tarihine kadar.` : `${planName} paketiyle.` }] : []),
  ].toSorted((a, b) => b.at.localeCompare(a.at)).map(({ date, title, detail }) => ({ date, title, detail }));
  return { invoices, payments, timeline };
}
