/*
 * Rapor hakkı ve otomatik rapor takvimi — istemci ve sunucunun ortak, saf hesapları (çalışma zamanı bağımlılığı yok).
 * Plan saatleri Türkiye saatidir (UTC+3, yaz saati yok); sunucu da tarayıcı da aynı sonucu üretir.
 */

export type PlanKey = "trial" | "starter" | "growth" | "pro" | "enterprise";

/** Paket başına aylık rapor hakkı; null = sınırsız. Elle oluşturulan ve otomatik üretilen raporlar aynı haktan düşer. */
export const REPORT_QUOTAS: Record<PlanKey, number | null> = { trial: 0, starter: 10, growth: 30, pro: 100, enterprise: null };

export type Cadence = "weekly" | "monthly" | "yearly";
/** day: haftalıkta 0 = Pazartesi … 6 = Pazar; aylık ve yıllıkta ayın günü. month: yıllıkta 0 = Ocak. */
export type SchedulePlan = { id: string; name: string; cadence: Cadence; day: number; month: number; time: string; scope: string; format: "PDF" | "PDF + Excel"; recipients: string[]; active: boolean };

const TR_OFFSET = 3 * 3_600_000;
const MONTHS = ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"];

/** Türkiye saatine göre takvim alanları (UTC alanlarında taşınır). */
const trParts = (date: Date) => { const local = new Date(date.getTime() + TR_OFFSET); return { year: local.getUTCFullYear(), month: local.getUTCMonth(), day: local.getUTCDate() }; };
const daysIn = (year: number, month: number) => new Date(Date.UTC(year, month + 1, 0)).getUTCDate();

/** Planın verilen andan sonraki ilk çalışma zamanı; plan durdurulmuşsa null. */
export function nextRunAt(plan: Pick<SchedulePlan, "cadence" | "day" | "month" | "time" | "active">, from = new Date()): Date | null {
  if (!plan.active) return null;
  const [hour, minute] = plan.time.split(":").map((part) => Number(part) || 0);
  const at = (year: number, month: number, day: number) => new Date(Date.UTC(year, month, day, hour, minute) - TR_OFFSET);
  const { year, month, day } = trParts(from);
  if (plan.cadence === "weekly") {
    const target = (plan.day + 1) % 7; // JS: 0 = Pazar
    for (let offset = 0; offset <= 7; offset += 1) {
      const candidate = at(year, month, day + offset);
      if (new Date(candidate.getTime() + TR_OFFSET).getUTCDay() === target && candidate > from) return candidate;
    }
    return null;
  }
  if (plan.cadence === "monthly") {
    for (let offset = 0; offset <= 2; offset += 1) {
      const y = year + Math.floor((month + offset) / 12);
      const m = (month + offset) % 12;
      const candidate = at(y, m, Math.min(Math.max(1, plan.day), daysIn(y, m)));
      if (candidate > from) return candidate;
    }
    return null;
  }
  for (let offset = 0; offset <= 1; offset += 1) {
    const candidate = at(year + offset, plan.month, Math.min(Math.max(1, plan.day), daysIn(year + offset, plan.month)));
    if (candidate > from) return candidate;
  }
  return null;
}

/** Türkiye saatine göre içinde bulunulan ayın sonu (bir sonraki ayın 1'i 00:00). */
const monthEnd = (now: Date) => { const { year, month } = trParts(now); return new Date(Date.UTC(year, month + 1, 1) - TR_OFFSET); };
/** Türkiye saatine göre ayın başı (hak dönemi başlangıcı). */
export const monthStart = (now = new Date()) => { const { year, month } = trParts(now); return new Date(Date.UTC(year, month, 1) - TR_OFFSET); };

/** Planın bu ay (şimdiden ay sonuna kadar) üreteceği rapor sayısı. */
export function sendsThisMonth(plan: Pick<SchedulePlan, "cadence" | "day" | "month" | "time" | "active">, now = new Date()) {
  const end = monthEnd(now);
  let count = 0;
  for (let cursor = nextRunAt(plan, now); cursor && cursor < end && count < 6; cursor = nextRunAt(plan, cursor)) count += 1;
  return count;
}

/** Hakkın yenileneceği tarih: sonraki ayın 1'i. */
export function quotaResetLabel(now = new Date()) {
  const { year, month } = trParts(now);
  const next = new Date(Date.UTC(year, month + 1, 1));
  return `1 ${MONTHS[next.getUTCMonth()]} ${next.getUTCFullYear()}`;
}
