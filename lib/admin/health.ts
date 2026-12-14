/*
 * Müşteri sağlık skoru (0–100). Sunucu ham sinyalleri toplar, skor burada hesaplanır; her düşüş
 * bir gerekçeyle döner, böylece yönetici skorun neden düştüğünü görür. Çalışma zamanı bağımlılığı yoktur.
 */

export type HealthInput = {
  status: string;
  aiUsed: number;
  aiQuota: number;
  lastActiveDays: number | null;
  failedInvoices: number;
  openTickets: number;
  urgentTickets: number;
  integrationErrors: number;
  integrations: number;
  users: number;
  usersWithTwoFactor: number;
  trialDaysLeft: number | null;
};

export type HealthFactor = { label: string; impact: number };
export type HealthTier = "healthy" | "watch" | "risk";
export type HealthResult = { score: number; tier: HealthTier; factors: HealthFactor[] };

export const HEALTH_TIER_LABELS: Record<HealthTier, string> = { healthy: "Sağlıklı", watch: "İzlenmeli", risk: "Riskli" };

export function healthScore(input: HealthInput): HealthResult {
  const factors: HealthFactor[] = [];
  const penalize = (label: string, impact: number) => { if (impact > 0) factors.push({ label, impact: -Math.round(impact) }); };

  if (input.status === "suspended") penalize("İşletme askıda", 45);
  if (input.status === "past_due") penalize("Ödeme gecikti", 30);
  if (input.failedInvoices > 0) penalize(`${input.failedInvoices} başarısız tahsilat`, Math.min(15, input.failedInvoices * 8));

  const usage = input.aiQuota > 0 ? input.aiUsed / input.aiQuota : 0;
  if (usage < 0.1) penalize("AI kullanımı çok düşük (kotanın %10'undan az)", 18);
  else if (usage < 0.3) penalize("AI kullanımı düşük", 8);
  if (usage >= 0.95) factors.push({ label: "Kotası dolmak üzere (yükseltme fırsatı)", impact: 0 });

  if (input.lastActiveDays === null) penalize("Hiç giriş yapılmadı", 20);
  else if (input.lastActiveDays > 21) penalize(`${input.lastActiveDays} gündür giriş yok`, 20);
  else if (input.lastActiveDays > 7) penalize(`${input.lastActiveDays} gündür giriş yok`, 8);

  if (input.urgentTickets > 0) penalize(`${input.urgentTickets} acil/yüksek öncelikli açık talep`, Math.min(15, input.urgentTickets * 8));
  else if (input.openTickets > 1) penalize(`${input.openTickets} açık talep`, 4);

  if (input.integrations === 0) penalize("Bağlı yorum kaynağı yok", 15);
  else if (input.integrationErrors > 0) penalize(`${input.integrationErrors} hatalı entegrasyon`, Math.min(15, input.integrationErrors * 6));

  if (input.users > 0 && input.usersWithTwoFactor / input.users < 0.5) penalize("Kullanıcıların yarısından azında 2FA açık", 4);
  if (input.trialDaysLeft !== null && input.trialDaysLeft <= 3) penalize(`Deneme ${Math.max(0, input.trialDaysLeft)} gün içinde bitiyor`, 6);

  const score = Math.max(0, Math.min(100, 100 + factors.reduce((sum, factor) => sum + factor.impact, 0)));
  const tier: HealthTier = score >= 75 ? "healthy" : score >= 50 ? "watch" : "risk";
  return { score, tier, factors: factors.sort((a, b) => a.impact - b.impact) };
}

/** IPv4 adresi veya CIDR bloğu eşleşmesi; IPv6 yalnız birebir karşılaştırılır. */
export function ipMatches(ip: string, rule: string) {
  const [base, bitsText] = rule.split("/");
  if (!bitsText) return ip === base;
  const toInt = (value: string) => {
    const parts = value.split(".").map(Number);
    if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return null;
    return ((parts[0] << 24) >>> 0) + (parts[1] << 16) + (parts[2] << 8) + parts[3];
  };
  const bits = Number(bitsText);
  const a = toInt(ip);
  const b = toInt(base);
  if (a === null || b === null || !Number.isInteger(bits) || bits < 0 || bits > 32) return false;
  const mask = bits === 0 ? 0 : (0xffffffff << (32 - bits)) >>> 0;
  return (a & mask) === (b & mask);
}

export function isValidIpRule(rule: string) {
  if (/^[0-9a-f:]{2,39}$/i.test(rule) && rule.includes(":")) return true;
  const [base, bits] = rule.split("/");
  const parts = base.split(".");
  if (parts.length !== 4 || parts.some((part) => !/^\d{1,3}$/.test(part) || Number(part) > 255)) return false;
  return bits === undefined || (/^\d{1,2}$/.test(bits) && Number(bits) <= 32);
}
