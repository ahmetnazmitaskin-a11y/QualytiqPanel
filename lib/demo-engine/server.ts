import { AdminHttpError, newId, nowIso, readSecret, type D1Like } from "@/lib/admin/server/runtime";
import { clientIp, clientIpHash } from "@/lib/security/request";
import { businessProfile, respondToReview, type EngineResult } from "@/lib/reviews/engine";
import { reviewDb, type OrgAiSettings } from "@/lib/reviews/server";
import { runInBackground } from "@/lib/runtime-context";

/*
 * Sitedeki canlı deneme (yalnız sunucu): ziyaretçinin yazdığı yorum gerçek yanıt motorundan (lib/reviews/engine) geçer.
 * Örnek işletme profili kullanılır, bellek kaydedilmez. Kötüye kullanıma karşı IP özetiyle saatlik/günlük sınır ve platform
 * günlük tavanı vardır (/admin › Ayarlar › demo_enabled, demo_daily_limit); Turnstile anahtarı tanımlıysa doğrulanır.
 * Yorum metni ve sonuç 24 saat sonra silinir (lib/scheduled.ts › cleanupDemoRuns). Maliyet ai_requests'e "demo" olarak yazılır.
 */

export const DEMO_SECTORS: Record<string, { label: string; name: string }> = {
  restoran: { label: "Restoran ve kafe", name: "Kuzey Mutfak" },
  otel: { label: "Otel ve konaklama", name: "Liman Otel" },
  klinik: { label: "Diş kliniği", name: "Mavi Diş Kliniği" },
  eticaret: { label: "E-ticaret", name: "Atlas Mağaza" },
  kuafor: { label: "Kuaför ve güzellik", name: "Lina Studio" },
};

/** Motor düğümü → sitedeki 8 adım (lib/site/content.ts › ENGINE_STEPS). */
const STEP_NODES: Record<string, string[]> = {
  analist: ["analyst"], yasal: ["legal"], kirmizi: ["brief"], yazar: ["writer", "stock"], kilit: ["locks", "repair"],
  denetci: ["auditor", "decider", "select"], son: ["review"], itiraz: ["checker"],
};

const HOURLY = 3;
const DAILY = 10;

type Row = { id: string; status: string; nodes: string; result: string | null; error: string | null; created_at: string; finished_at: string | null };

async function setting(d1: D1Like, key: string, fallback: string) {
  const row = await d1.prepare("SELECT value FROM system_settings WHERE key = ?").bind(key).first<{ value: string }>();
  return row?.value ?? fallback;
}

const since = (ms: number) => new Date(Date.now() - ms).toISOString();

async function verifyTurnstile(token: unknown, ip: string) {
  const secret = await readSecret("TURNSTILE_SECRET_KEY");
  if (!secret) return;
  if (typeof token !== "string" || !token) throw new AdminHttpError(400, "Doğrulama tamamlanmadı; sayfayı yenileyip tekrar deneyin.");
  const response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
    method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ secret, response: token, remoteip: ip }).toString(),
  });
  const data = await response.json().catch(() => ({})) as { success?: boolean };
  if (!data.success) throw new AdminHttpError(400, "Doğrulama başarısız; tekrar deneyin.");
}

/** Denemeyi başlatır; motor arka planda çalışır, istemci durumu `demoStatus` ile okur. */
export async function startDemo(request: Request, body: Record<string, unknown>) {
  const d1 = await reviewDb();
  if ((await setting(d1, "demo_enabled", "true")) === "false") throw new AdminHttpError(503, "Canlı deneme şu an kapalı. 14 günlük ücretsiz denemeyle kendi yorumlarınızda deneyebilirsiniz.");
  const review = typeof body.review === "string" ? body.review.replace(/\s+/g, " ").trim().slice(0, 600) : "";
  const stars = Math.round(Number(body.stars));
  const sector = typeof body.sector === "string" && DEMO_SECTORS[body.sector] ? body.sector : "restoran";
  if (!Number.isInteger(stars) || stars < 1 || stars > 5) throw new AdminHttpError(400, "Yıldız 1–5 arasında olmalı.");
  if (review.length < 3) throw new AdminHttpError(400, "Bir yorum yazın ya da hazır örneklerden birini seçin.");
  const ip = clientIp(request);
  await verifyTurnstile(body.turnstile, ip);
  const ipHash = await clientIpHash(request, "demo");
  const [hour, day, total] = await Promise.all([
    d1.prepare("SELECT COUNT(*) AS n FROM demo_runs WHERE ip_hash = ? AND created_at >= ?").bind(ipHash, since(3_600_000)).first<{ n: number }>(),
    d1.prepare("SELECT COUNT(*) AS n FROM demo_runs WHERE ip_hash = ? AND created_at >= ?").bind(ipHash, since(86_400_000)).first<{ n: number }>(),
    d1.prepare("SELECT COUNT(*) AS n FROM demo_runs WHERE created_at >= ?").bind(since(86_400_000)).first<{ n: number }>(),
  ]);
  if ((hour?.n ?? 0) >= HOURLY) throw new AdminHttpError(429, `Saatte en fazla ${HOURLY} deneme yapılabilir. Kendi yorumlarınızda sınırsız denemek için ücretsiz hesap açın.`);
  if ((day?.n ?? 0) >= DAILY) throw new AdminHttpError(429, `Bugünkü ${DAILY} deneme hakkınız doldu. Ücretsiz hesapla kendi yorumlarınızda devam edebilirsiniz.`);
  const limit = Math.max(0, Number(await setting(d1, "demo_daily_limit", "300")) || 0);
  if ((total?.n ?? 0) >= limit) throw new AdminHttpError(429, "Bugünkü canlı deneme kapasitesi doldu. Yarın tekrar deneyin ya da ücretsiz hesap açın.");
  const id = newId("demo");
  // Sınırlar kayıtla aynı sorguda yeniden denetlenir: eşzamanlı istekler ön denetimi birlikte geçip ücretli motor çağrısını çoğaltamaz.
  const inserted = await d1.prepare(`INSERT INTO demo_runs (id, ip_hash, sector, stars, review, status, nodes, result, error, created_at, finished_at) SELECT ?, ?, ?, ?, ?, 'running', '{}', NULL, NULL, ?, NULL
    WHERE (SELECT COUNT(*) FROM demo_runs WHERE ip_hash = ? AND created_at >= ?) < ? AND (SELECT COUNT(*) FROM demo_runs WHERE ip_hash = ? AND created_at >= ?) < ? AND (SELECT COUNT(*) FROM demo_runs WHERE created_at >= ?) < ?`)
    .bind(id, ipHash, sector, stars, review, nowIso(), ipHash, since(3_600_000), HOURLY, ipHash, since(86_400_000), DAILY, since(86_400_000), limit).run() as { meta?: { changes?: number } };
  if (inserted?.meta?.changes === 0) throw new AdminHttpError(429, "Deneme sınırına ulaşıldı. Biraz sonra tekrar deneyin ya da ücretsiz hesap açın.");
  runInBackground(() => runDemo(d1, id, review, stars, sector));
  return { id };
}

function steps(nodes: Record<string, { status: string }>) {
  return Object.fromEntries(Object.entries(STEP_NODES).map(([step, ids]) => {
    const states = ids.map((id) => nodes[id]?.status).filter(Boolean) as string[];
    const status = states.includes("running") ? "running" : states.includes("error") ? "error" : states.some((state) => state === "done") ? "done" : states.length && states.every((state) => state === "skipped") ? "skipped" : "pending";
    return [step, status];
  }));
}

async function runDemo(d1: D1Like, id: string, review: string, stars: number, sector: string) {
  const info = DEMO_SECTORS[sector];
  const settings: OrgAiSettings = { tone: { style: "warm", address: "siz" }, toggles: { signature: true, emoji: false } };
  const business = businessProfile({ name: info.name, sector: info.label, city: "İstanbul" }, "Merkez", settings);
  let last = "";
  try {
    const result = await respondToReview({
      business, review, stars, identity: { orgId: null, userId: null, email: "site-canli-deneme" }, feature: "demo",
      onProgress: (nodes) => {
        const next = JSON.stringify(steps(nodes));
        if (next === last) return;
        last = next;
        void d1.prepare("UPDATE demo_runs SET nodes = ? WHERE id = ? AND status = 'running'").bind(next, id).run();
      },
    });
    await d1.prepare("UPDATE demo_runs SET status = 'done', nodes = ?, result = ?, finished_at = ? WHERE id = ?")
      .bind(JSON.stringify(steps(result.nodes)), JSON.stringify(summary(result)), nowIso(), id).run();
  } catch (error) {
    const message = error instanceof Error ? error.message : "Bilinmeyen hata";
    console.error("[demo]", message);
    await d1.prepare("UPDATE demo_runs SET status = 'failed', error = ?, finished_at = ? WHERE id = ?").bind("Motor şu an yanıt veremedi. Biraz sonra tekrar deneyin.", nowIso(), id).run();
  }
}

/** Ziyaretçiye gösterilecek alanlar (maliyet, model ve istemler gösterilmez). */
function summary(result: EngineResult) {
  return {
    outcome: result.outcome, reply: result.reply, reasons: result.reasons.slice(0, 6), riskCodes: result.riskCodes, language: result.language,
    sentiment: result.sentiment, topic: result.topic, repaired: result.repaired, ms: result.ms, safeAcknowledgement: result.safeAcknowledgement,
    legal: result.legal?.violation ? { summary: result.legal.summary ?? null } : null,
  };
}

export async function demoStatus(id: string) {
  if (!/^demo_[a-z0-9]{6,40}$/.test(id)) throw new AdminHttpError(404, "Deneme bulunamadı.");
  const d1 = await reviewDb();
  const row = await d1.prepare("SELECT id, status, nodes, result, error, created_at, finished_at FROM demo_runs WHERE id = ?").bind(id).first<Row>();
  if (!row) throw new AdminHttpError(404, "Deneme bulunamadı.");
  // Asılı kalan deneme (iş kesildiyse) 4 dakikada başarısız sayılır.
  if (row.status === "running" && Date.now() - new Date(row.created_at).getTime() > 240_000) {
    await d1.prepare("UPDATE demo_runs SET status = 'failed', error = ? WHERE id = ?").bind("Motor zaman aşımına uğradı. Tekrar deneyin.", id).run();
    return { status: "failed", steps: JSON.parse(row.nodes || "{}"), result: null, error: "Motor zaman aşımına uğradı. Tekrar deneyin." };
  }
  return { status: row.status, steps: JSON.parse(row.nodes || "{}"), result: row.result ? JSON.parse(row.result) : null, error: row.error };
}

/** 24 saatten eski deneme kayıtları silinir (metin saklanmaz). */
export async function cleanupDemoRuns(d1: D1Like) {
  await d1.prepare("DELETE FROM demo_runs WHERE created_at < ?").bind(since(86_400_000)).run();
}
