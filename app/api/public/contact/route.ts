import { AdminHttpError } from "@/lib/admin/server/runtime";
import { createLead } from "@/lib/site/leads";
import { API_HEADERS, assertSameOriginWrite, readJsonObject } from "@/lib/security/request";

/* Sitedeki iletişim formu (/iletisim): talebi kaydeder ve destek adresine bildirir. Yalnız kendi sitemizden; IP başına saatlik sınır lib/site/leads.ts'te. */

export async function POST(request: Request) {
  try {
    assertSameOriginWrite(request);
    const body = await readJsonObject(request, 10_000);
    return Response.json(await createLead(request, body), { headers: API_HEADERS });
  } catch (error) {
    if (error instanceof AdminHttpError) return Response.json({ error: error.message }, { status: error.status, headers: API_HEADERS });
    console.error("[contact]", error instanceof Error ? error.message : "hata");
    return Response.json({ error: "Mesajınız gönderilemedi. Biraz sonra tekrar deneyin." }, { status: 503, headers: API_HEADERS });
  }
}
