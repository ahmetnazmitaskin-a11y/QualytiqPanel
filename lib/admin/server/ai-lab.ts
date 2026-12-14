import { readOrgSettings, type OrgAiSettings } from "@/lib/reviews/server";
import { ENGINE_VERSION, businessProfile, respondToReview, type EngineMemory } from "@/lib/reviews/engine";
import { resolveModel } from "@/lib/ai/server";
import { audit, type AdminContext } from "./auth";
import { all, bad, first, int, oneOf, run, str, type Input, type Route } from "./http";
import { newId, nowIso } from "./runtime";

/*
 * /admin → AI test laboratuvarı. Müşteri kuyruğundaki yanıt motorunun aynısı (lib/reviews/engine) seçilen işletmenin ayarları ve
 * belleğiyle çalışır; düğüm durumları akışla (SSE) gelir, sonuçta her düğümün model çağrıları, istemleri ve ham çıktıları bulunur.
 * Hiçbir yoruma yanıt yayımlanmaz, işletmenin belleği değişmez. Yönetici sonucu doğru/yanlış olarak açıklamayla kaydeder.
 */

type LabReview = { author: string; rating: number; text: string; platform: string; branch: string };

function readReview(body: Record<string, unknown>): LabReview {
  const review = (body.review && typeof body.review === "object" ? body.review : {}) as Record<string, unknown>;
  return {
    author: str(review, "author", { max: 80 }) ?? "Test müşterisi",
    rating: int(review.rating ?? 3, "Puan", 1, 5),
    text: str(review, "text", { max: 4000 }) ?? "",
    platform: oneOf(review.platform ?? "Google", ["Google", "Trendyol", "Trustpilot", "Amazon"] as const, "Platform"),
    branch: str(review, "branch", { max: 80 }) ?? "Merkez",
  };
}

/** Motoru çalıştırır; yanıt Server-Sent Events akışıdır: progress (düğüm durumları), result (motor sonucu), error. */
async function runEngine(ctx: AdminContext, { body }: Input) {
  const review = readReview(body);
  const orgId = typeof body.orgId === "string" && body.orgId ? body.orgId : null;
  const encoder = new TextEncoder();
  const stream = new TransformStream<Uint8Array, Uint8Array>();
  const writer = stream.writable.getWriter();
  const send = (event: string, data: unknown) => writer.write(encoder.encode(`event: ${event}
data: ${JSON.stringify(data)}

`));
  (async () => {
    try {
      const org = orgId ? await first<{ id: string; name: string; sector: string; city: string | null }>(ctx, "SELECT id, name, sector, city FROM organizations WHERE id = ?", orgId) : null;
      if (orgId && !org) throw new Error("Seçilen işletme bulunamadı; örnek işletmeyle çalıştırılmadı.");
      const settings: OrgAiSettings = org ? await readOrgSettings(ctx.d1, org.id) : {};
      const stored = org ? await first<{ reply_memory: string | null }>(ctx, "SELECT reply_memory FROM org_settings WHERE org_id = ?", org.id) : null;
      let memory: EngineMemory | null = null;
      try { memory = stored?.reply_memory ? JSON.parse(stored.reply_memory) as EngineMemory : null; } catch { memory = null; }
      // İşletme seçilmediyse örnek restoran; Auto Reply açık sayılır (kararın tamamı görülsün).
      const business = businessProfile(org ?? { name: "Örnek İşletme", sector: "Restoran ve kafe", city: "İstanbul" }, review.branch, org ? settings : { autoReply: { enabled: true, consentAt: nowIso() } });
      const { model } = await resolveModel();
      await send("start", { business: { name: business.name, sector: business.sector, autoReplyEnabled: business.autoReplyEnabled }, engine: ENGINE_VERSION, model });
      const result = await respondToReview({
        business, review: review.text, stars: review.rating, memory, withPrompts: true, feature: "lab",
        identity: { orgId: org?.id ?? null, userId: `adm:${ctx.admin.id}`, email: `${ctx.admin.email} (AI test)` },
        onProgress: (nodes) => { void send("progress", { nodes }); },
      });
      // Laboratuvar belleği kalıcı yazmaz; sonuçta yalnız boyutu kalır.
      await send("result", { result: { ...result, memory: undefined } });
    } catch (error) {
      await send("error", { message: error instanceof Error ? error.message : "Motor çalıştırılamadı." });
    } finally {
      await writer.close();
    }
  })();
  return new Response(stream.readable, { headers: { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" } });
}

async function saveEvaluation(ctx: AdminContext, { body }: Input) {
  const verdict = oneOf(body.verdict, ["correct", "incorrect"] as const, "Değerlendirme");
  const note = str(body, "note", { max: 2000, label: "Açıklama" }) ?? "";
  if (verdict === "incorrect" && note.length < 5) throw bad("Yanlış değerlendirmesinde neyin hatalı olduğunu açıklayın.");
  const review = readReview(body);
  const trace = Array.isArray(body.trace) ? body.trace.slice(0, 20) : [];
  const raw = JSON.stringify(trace);
  if (raw.length > 200_000) throw bad("İz çok büyük.");
  const usd = Number(body.costUsd ?? 0);
  const cost = Number.isFinite(usd) && usd > 0 ? Math.round(usd * 1_000_000) : 0;
  const id = newId("eval");
  const { model } = await resolveModel();
  await run(ctx, "INSERT INTO ai_evaluations (id, created_at, admin_email, org_id, review, trace, final_reply, verdict, note, model, cost_micros) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    id, nowIso(), ctx.admin.email, typeof body.orgId === "string" && body.orgId ? body.orgId : null, JSON.stringify(review), raw, str(body, "finalReply", { max: 3000 }) ?? "", verdict, note, model, Math.round(cost));
  await audit(ctx, "ai_lab.evaluate", "system", id, `AI test değerlendirmesi: ${verdict === "correct" ? "doğru" : "yanlış"}`);
  return { ok: true, id };
}

/** Bozuk bir kayıt tüm listeyi düşürmesin. */
function parse<T>(raw: string | null, fallback: T): T {
  try { return raw ? JSON.parse(raw) as T : fallback; } catch { return fallback; }
}

async function listEvaluations(ctx: AdminContext) {
  const [items, stats] = await Promise.all([
    all<{ id: string; created_at: string; admin_email: string; org_id: string | null; review: string; final_reply: string; verdict: string; note: string; model: string; cost_micros: number; trace: string }>(ctx,
      "SELECT * FROM ai_evaluations ORDER BY created_at DESC LIMIT 100"),
    first<{ total: number; correct: number; cost: number }>(ctx, "SELECT COUNT(*) AS total, SUM(CASE WHEN verdict = 'correct' THEN 1 ELSE 0 END) AS correct, SUM(cost_micros) AS cost FROM ai_evaluations"),
  ]);
  return {
    stats: { total: stats?.total ?? 0, correct: stats?.correct ?? 0, cost: stats?.cost ?? 0 },
    items: items.map((item) => ({ ...item, review: parse(item.review, { author: "—", rating: 0, text: "" }), trace: parse(item.trace, []) })),
  };
}

export const AI_LAB_ROUTES: Route[] = [
  { method: "POST", path: "ai-lab/run", permission: "orgs.write", handler: runEngine },
  { method: "POST", path: "ai-lab/evaluations", permission: "orgs.write", handler: saveEvaluation },
  { method: "GET", path: "ai-lab/evaluations", permission: "ai.read", handler: listEvaluations },
];
