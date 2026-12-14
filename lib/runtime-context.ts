import { AsyncLocalStorage } from "node:async_hooks";

/*
 * İstek bağlamı: Worker giriş noktası (worker/index.ts) her isteği bu bağlamla çalıştırır. Yanıt döndükten sonra da
 * sürmesi gereken işler (yorum kuyruğu) ctx.waitUntil ile isteğe bağlanır; bağlam yoksa (ör. testler) iş yine başlar.
 */

export type BackgroundContext = { waitUntil(promise: Promise<unknown>): void; origin?: string };

export const requestContext = new AsyncLocalStorage<BackgroundContext>();

export function runInBackground(task: () => Promise<unknown>) {
  const promise = task().catch((error: unknown) => console.error("[background]", error));
  requestContext.getStore()?.waitUntil(promise);
  return promise;
}

/** İsteğin kökeni (ör. http://localhost:3000); arka plan işi kendini yeni bir istekle zincirlemek için kullanır. */
export const requestOrigin = () => requestContext.getStore()?.origin;
