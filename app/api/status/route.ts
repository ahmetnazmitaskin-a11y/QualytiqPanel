import { publicStatus } from "@/lib/customer/platform";
import { reviewDb } from "@/lib/reviews/server";

/* Kamuya açık durum verisi (/status sayfası): bakım modu ve son 30 günün olayları (/admin › Durum). */

export async function GET() {
  try {
    return Response.json(await publicStatus(await reviewDb()), { headers: { "cache-control": "public, max-age=60" } });
  } catch {
    return Response.json({ error: "Durum bilgisi alınamadı." }, { status: 503 });
  }
}
