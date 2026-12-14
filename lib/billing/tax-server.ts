import { AdminHttpError, nowIso, type D1Like } from "@/lib/admin/server/runtime";
import { DEFAULT_TAX_RATES, type TaxRate } from "@/lib/billing/tax";

type Row = { country: string; name: string; label: string; rate: number; active: number };

/** Vergi oranları (tax_rates). Tablo yoksa ya da okunamazsa varsayılanlar döner; ödeme ekranı vergi satırını yine gösterir. */
export async function loadTaxRates(d1: D1Like, includeInactive = false): Promise<TaxRate[]> {
  try {
    const rows = (await d1.prepare(`SELECT country, name, label, rate, active FROM tax_rates${includeInactive ? "" : " WHERE active = 1"} ORDER BY name`).all<Row>()).results ?? [];
    return rows.map((row) => ({ country: row.country, name: row.name, label: row.label, rate: Number(row.rate), active: Boolean(row.active) }));
  } catch {
    return DEFAULT_TAX_RATES;
  }
}

/** /admin › Vergiler: ülke ekler ya da günceller. Oran 0–50 arası, ülke kodu ISO 3166-1 alfa-2. */
export async function saveTaxRate(d1: D1Like, input: Record<string, unknown>) {
  const country = String(input.country ?? "").trim().toUpperCase();
  const name = String(input.name ?? "").trim().slice(0, 60);
  const label = String(input.label ?? "").trim().slice(0, 24) || "Vergi";
  const rate = Number(input.rate);
  if (!/^[A-Z]{2}$/.test(country)) throw new AdminHttpError(400, "Ülke kodu iki harf olmalı (ör. FR).");
  if (!name) throw new AdminHttpError(400, "Ülke adı gerekli.");
  if (!Number.isFinite(rate) || rate < 0 || rate > 50) throw new AdminHttpError(400, "Oran 0 ile 50 arasında olmalı.");
  const active = input.active === false ? 0 : 1;
  await d1.prepare("INSERT INTO tax_rates (country, name, label, rate, active, updated_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(country) DO UPDATE SET name = excluded.name, label = excluded.label, rate = excluded.rate, active = excluded.active, updated_at = excluded.updated_at")
    .bind(country, name, label, Math.round(rate * 100) / 100, active, nowIso()).run();
  return { country, name, label, rate: Math.round(rate * 100) / 100, active: Boolean(active) };
}

export async function deleteTaxRate(d1: D1Like, country: string) {
  await d1.prepare("DELETE FROM tax_rates WHERE country = ?").bind(country.toUpperCase()).run();
  return { ok: true };
}
