import { AdminHttpError, newId, nowIso } from "@/lib/admin/server/runtime";
import { db } from "@/lib/customer/server";
import { getHelpArticle } from "@/lib/help/articles";
import { API_HEADERS, assertSameOriginWrite, clientIpHash, readJsonObject } from "@/lib/security/request";
import { enforceRateLimit, RATE_RULES } from "@/lib/security/rate-limit";

/*
 * Yardım rehberi geri bildirimi ("Bu rehber yardımcı oldu mu?"). Yalnız kendi sitemizden, en fazla 1 KB gövde, yalnız var olan
 * rehber adları. Aynı ağ aynı rehbere günde bir oy verir; gün içinde fikrini değiştirirse oy güncellenir. IP özeti tuzludur.
 */
export async function POST(request: Request) {
  try {
    assertSameOriginWrite(request);
    const body = await readJsonObject(request, 1024);
    const slug = typeof body.slug === "string" ? body.slug : "";
    if (!getHelpArticle(slug) || typeof body.helpful !== "boolean") throw new AdminHttpError(400, "Geçersiz geri bildirim.");
    const d1 = await db();
    const voter = await clientIpHash(request, "help-feedback");
    await enforceRateLimit(d1, `feedback:ip:${voter}`, RATE_RULES.feedback);
    const now = nowIso();
    await d1.prepare(`INSERT INTO help_feedback (id, slug, helpful, voter_hash, day, created_at) VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT (slug, voter_hash, day) DO UPDATE SET helpful = excluded.helpful, created_at = excluded.created_at`)
      .bind(newId("hfb"), slug, body.helpful ? 1 : 0, voter, now.slice(0, 10), now).run();
    return Response.json({ ok: true }, { headers: API_HEADERS });
  } catch (error) {
    if (error instanceof AdminHttpError) return Response.json({ error: error.message }, { status: error.status, headers: API_HEADERS });
    return Response.json({ error: "Geri bildirim kaydedilemedi." }, { status: 503, headers: API_HEADERS });
  }
}
