import { handleAdminRequest } from "@/lib/admin/server/handlers";

/* Platform yönetimi API'si: tüm istekler lib/admin/server/handlers.ts yönlendiricisine gider. */

type RouteContext = { params: Promise<{ path?: string[] }> };

async function handle(request: Request, context: RouteContext) {
  const { path = [] } = await context.params;
  return handleAdminRequest(request, path);
}

export const GET = handle;
export const POST = handle;
export const PATCH = handle;
export const DELETE = handle;
