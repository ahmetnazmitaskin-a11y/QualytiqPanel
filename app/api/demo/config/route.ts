import { readSecret } from "@/lib/admin/server/runtime";
import { reviewDb } from "@/lib/reviews/server";

/* Canlı deneme yapılandırması: açık mı, Turnstile site anahtarı (gizli değildir; tarayıcıda kullanılır). */

export async function GET() {
  try {
    const d1 = await reviewDb();
    const row = await d1.prepare("SELECT value FROM system_settings WHERE key = 'demo_enabled'").first<{ value: string }>();
    return Response.json({ enabled: row?.value !== "false", turnstileSiteKey: (await readSecret("TURNSTILE_SITE_KEY")) ?? null }, { headers: { "cache-control": "no-store" } });
  } catch {
    return Response.json({ enabled: false, turnstileSiteKey: null });
  }
}
