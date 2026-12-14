import { AdminHttpError } from "@/lib/admin/server/runtime";
import { startDemo } from "@/lib/demo-engine/server";
import { assertSameOriginWrite, readJsonObject } from "@/lib/security/request";

/* Sitedeki canlı deneme: yorumu gerçek yanıt motoruna gönderir (lib/demo-engine/server.ts). Yalnız aynı kökenden. */

export async function POST(request: Request) {
  try {
    // Ortak köken kontrolü: Origin yoksa da tarayıcının Sec-Fetch-Site başlığı aynı köken olmalı (betikle doğrudan çağrı kapalı).
    assertSameOriginWrite(request);
    const body = await readJsonObject(request, 4000);
    return Response.json(await startDemo(request, body), { headers: { "cache-control": "no-store" } });
  } catch (error) {
    if (error instanceof AdminHttpError) return Response.json({ error: error.message }, { status: error.status });
    return Response.json({ error: "Deneme başlatılamadı. Biraz sonra tekrar deneyin." }, { status: 503 });
  }
}
