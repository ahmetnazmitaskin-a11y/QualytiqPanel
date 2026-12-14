import { handlePaddleWebhook } from "@/lib/billing/paddle";

/* Paddle bildirim ucu: Paddle › Developer tools › Notifications'ta bu adres ve abonelik/işlem olayları seçilir; imza PADDLE_WEBHOOK_SECRET ile doğrulanır. */

export async function POST(request: Request) {
  try {
    return await handlePaddleWebhook(request);
  } catch (error) {
    console.error("[paddle] webhook", error);
    // 5xx: Paddle olayı yeniden dener.
    return new Response("error", { status: 500 });
  }
}
