import { ipMatches } from "@/lib/admin/health";
import { AdminHttpError, type D1Like } from "./runtime";

/** IP kuralları: engelleme her zaman uygulanır; izin listesi varsa yalnız listedekiler girebilir. IP bilinmiyorsa (yerel geliştirme) izin listesi uygulanmaz. */
/* Kurallar her yönetim isteğinde gerekir; 15 sn isolate önbelleği, kural eklenip silinince invalidateIpRules ile boşaltılır. */
let rulesCache: { at: number; rules: Promise<{ kind: string; rule: string }[]> } | null = null;

export function invalidateIpRules() {
  rulesCache = null;
}

export async function enforceIpRules(d1: D1Like, ip: string | null) {
  if (!rulesCache || Date.now() - rulesCache.at > 15_000) {
    const pending = d1.prepare("SELECT kind, rule FROM ip_rules").all<{ kind: string; rule: string }>().then(({ results }) => results);
    rulesCache = { at: Date.now(), rules: pending };
    pending.catch(() => { rulesCache = null; });
  }
  const rules = await rulesCache.rules;
  if (!rules.length || !ip) return;
  if (rules.some((rule) => rule.kind === "block" && ipMatches(ip, rule.rule))) throw new AdminHttpError(403, "Bu IP adresinden yönetim erişimi engellendi.");
  const allow = rules.filter((rule) => rule.kind === "allow");
  if (allow.length && !allow.some((rule) => ipMatches(ip, rule.rule))) throw new AdminHttpError(403, "Bu IP adresi yönetim izin listesinde değil.");
}
