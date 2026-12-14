import { readSecret, timingSafeEqual } from "@/lib/admin/server/runtime";
import { runScheduledTasks } from "@/lib/scheduled";

/* Dış zamanlayıcı ucu: Cron Trigger yoksa her 1–5 dakikada `Authorization: Bearer <CRON_SECRET>` ile çağrılır. */

async function handle(request: Request) {
  const secret = await readSecret("CRON_SECRET");
  const given = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  if (!secret || !timingSafeEqual(given, secret)) return Response.json({ error: "Yetkisiz." }, { status: 401 });
  return Response.json({ ok: true, tasks: await runScheduledTasks() }, { headers: { "cache-control": "no-store" } });
}

export const GET = handle;
export const POST = handle;
