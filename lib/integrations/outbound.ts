import { appUrl, decryptSecret, nowIso, type D1Like } from "@/lib/admin/server/runtime";
import { requestOrigin } from "@/lib/runtime-context";
import { PlatformError, type Adapter, type ConnectionConfig } from "./types";

/*
 * Giden entegrasyonlar (yalnız sunucu): Slack ve Zapier yorum kaynağı değildir; Qualytiq olaylarını işletmenin verdiği
 * webhook adresine gönderir. Adres integration_connections.config içinde şifreli saklanır.
 * - Slack (Incoming Webhook): kritik olaylar — düşük puan, riskli yorum, bağlantı hatası, AI hakkı eşiği.
 * - Zapier (Catch Hook): tüm olaylar, yeni yorum dahil; Zap'ta her alan ayrı seçilebilsin diye düz JSON gönderilir.
 * Adresler yalnız hooks.slack.com / hooks.zapier.com kalıbında kabul edilir (sunucu başka adrese istek atmaz).
 * Teslim hatası akışı durdurmaz; bağlantının error alanına yazılır.
 */

export type OutboundEvent = "newReview" | "lowScore" | "risky" | "aiReady" | "published" | "overdue" | "integration" | "limit";
type ReviewPayload = { id: number; platform: string; branch: string; author: string; rating: number; text: string };

const SLACK_EVENTS = new Set<OutboundEvent>(["lowScore", "risky", "integration", "limit"]);
const EVENT_LABELS: Record<OutboundEvent, string> = {
  newReview: "Yeni yorum", lowScore: "Düşük puanlı yorum", risky: "Riskli yorum", aiReady: "AI yanıt taslağı hazır",
  published: "Yanıt yayımlandı", overdue: "Yanıt süresi aşıldı", integration: "Entegrasyon hatası", limit: "AI hakkı eşiği",
};
const OUTBOUND_PROVIDERS = ["slack", "zapier"] as const;
export const isOutbound = (provider: string) => (OUTBOUND_PROVIDERS as readonly string[]).includes(provider);

async function post(provider: string, url: string, body: unknown) {
  // Yönlendirme izlenmez (Workers "error" desteklemez): 3xx de başarısızlık sayılır, istek başka adrese gitmez.
  const response = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(8000), redirect: "manual" });
  if (response.status < 200 || response.status >= 300) {
    const name = provider === "slack" ? "Slack" : "Zapier";
    if ([403, 404, 410].includes(response.status)) throw new PlatformError(provider, response.status, `${name} adresi geçersiz veya kaldırılmış (${response.status}). ${provider === "slack" ? "Slack'te webhook'u yeniden oluşturup adresi" : "Zapier'de Catch Hook adresini"} kontrol edin`);
    const detail = (await response.text().catch(() => "")).slice(0, 120);
    throw new PlatformError(provider, response.status, `${name} ${response.status}${detail ? `: ${detail}` : ""}`);
  }
}

const excerpt = (text: string) => (text.length > 280 ? `${text.slice(0, 277)}…` : text || "(metinsiz değerlendirme)");
/** Slack mrkdwn içinde kullanıcı metni: <, >, & kaçışlanır (bağlantı/etiket enjeksiyonu olmasın). */
const slackSafe = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function slackMessage(event: OutboundEvent, input: { review?: ReviewPayload; url?: string; subject?: string; body?: string }) {
  if (input.review) {
    const { review } = input;
    const stars = "★".repeat(Math.max(0, Math.min(5, review.rating)));
    return { text: `*${EVENT_LABELS[event]}* · ${stars} · ${slackSafe(review.branch)} · ${slackSafe(review.platform)}\n>${slackSafe(review.author)}: “${slackSafe(excerpt(review.text))}”\n<${input.url}|Yorumu Qualytiq'te aç>` };
  }
  return { text: `*${slackSafe(input.subject ?? EVENT_LABELS[event])}*\n${slackSafe(input.body ?? "")}` };
}

export const slack: Adapter = {
  provider: "slack", platform: "Slack", auth: "form", secrets: [], outbound: true,
  fields: [
    { key: "webhookUrl", label: "Slack Webhook adresi", hint: "Slack › Uygulamalar › Incoming Webhooks › kanal seçip \"Add New Webhook\". https://hooks.slack.com/services/… ile başlar. Şifreli saklanır.", pattern: /^https:\/\/hooks\.slack\.com\/services\/[A-Za-z0-9_/-]{20,120}$/, secret: true },
  ],
  async verify(context) {
    await post("slack", String(context.config.webhookUrl), { text: "Qualytiq bağlandı. Düşük puanlı ve riskli yorumlar, bağlantı hataları ve AI hakkı uyarıları bu kanala gelecek." });
    return "Slack kanalı";
  },
  async fetch() { return []; },
};

export const zapier: Adapter = {
  provider: "zapier", platform: "Zapier", auth: "form", secrets: [], outbound: true,
  fields: [
    { key: "hookUrl", label: "Zapier Catch Hook adresi", hint: "Zapier'de tetikleyici olarak \"Webhooks by Zapier › Catch Hook\" seçin ve verilen adresi yapıştırın (https://hooks.zapier.com/hooks/catch/…). Şifreli saklanır.", pattern: /^https:\/\/hooks\.zapier\.com\/hooks\/catch\/\d{3,12}\/[A-Za-z0-9]{3,40}\/?$/, secret: true },
  ],
  async verify(context) {
    // Zapier tetikleyiciyi test ederken örnek kaydı görsün: gerçek yük biçiminde bir deneme olayı gönderilir.
    await post("zapier", String(context.config.hookUrl), { event: "test", eventLabel: "Bağlantı testi", sentAt: nowIso(), review: { id: 0, platform: "Google", branch: "Merkez", author: "Örnek Müşteri", rating: 5, text: "Qualytiq bağlantı testi.", url: "" } });
    return "Zapier Zap'ı";
  },
  async fetch() { return []; },
};

/** Olayı bağlı Slack/Zapier hedeflerine iletir; hata yalnız bağlantıya yazılır. */
export async function dispatchOutbound(d1: D1Like, orgId: string, event: OutboundEvent, input: { review?: ReviewPayload; subject?: string; body?: string }) {
  try {
    const rows = (await d1.prepare(`SELECT id, provider, config FROM integration_connections WHERE org_id = ? AND provider IN (${OUTBOUND_PROVIDERS.map(() => "?").join(",")}) AND status IN ('connected','error') AND config IS NOT NULL`)
      .bind(orgId, ...OUTBOUND_PROVIDERS).all<{ id: string; provider: string; config: string }>()).results;
    if (!rows.length) return;
    const url = input.review ? `${await appUrl(requestOrigin())}/dashboard/reviews?review=${input.review.id}` : undefined;
    for (const row of rows) {
      if (row.provider === "slack" && !SLACK_EVENTS.has(event)) continue;
      const config = await decryptSecret<ConnectionConfig>(row.config).catch(() => null);
      if (!config) continue;
      try {
        if (row.provider === "slack") await post("slack", String(config.webhookUrl), slackMessage(event, { ...input, url }));
        else await post("zapier", String(config.hookUrl), { event, eventLabel: EVENT_LABELS[event], sentAt: nowIso(), ...(input.review ? { review: { ...input.review, url } } : { subject: input.subject ?? "", body: input.body ?? "" }) });
        await d1.prepare("UPDATE integration_connections SET status = 'connected', error = NULL, last_sync_at = ?, sync_count = sync_count + 1 WHERE id = ?").bind(nowIso(), row.id).run();
      } catch (error) {
        await d1.prepare("UPDATE integration_connections SET status = 'error', error = ? WHERE id = ?").bind((error instanceof Error ? error.message : "Teslim edilemedi").slice(0, 300), row.id).run();
      }
    }
  } catch (error) {
    console.error("[outbound]", error);
  }
}

/** Yorum olayını yorum kaydından yükleyip iletir. */
export async function dispatchReviewEvent(d1: D1Like, orgId: string, reviewId: number, event: OutboundEvent) {
  const review = await d1.prepare("SELECT id, platform, branch, author, rating, text FROM reviews WHERE id = ? AND org_id = ?").bind(reviewId, orgId).first<ReviewPayload>();
  if (review) await dispatchOutbound(d1, orgId, event, { review });
}
