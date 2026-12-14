import { AdminHttpError } from "@/lib/admin/server/runtime";
import { demoStatus } from "@/lib/demo-engine/server";

/* Canlı denemenin durumu: adım adım ilerleme ve sonuç (istemci saniyede bir okur). */

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    return Response.json(await demoStatus(id), { headers: { "cache-control": "no-store" } });
  } catch (error) {
    if (error instanceof AdminHttpError) return Response.json({ error: error.message }, { status: error.status });
    return Response.json({ error: "Durum okunamadı." }, { status: 503 });
  }
}
