import { completeGoogleLogin } from "@/lib/customer/google-login";
import { db } from "@/lib/customer/server";
import { issueSessionForHash, oauthBindingCookie, readOAuthBinding } from "@/lib/security/session";

/* Google ile giriş dönüşü: Google Cloud'da yetkili yönlendirme adresi `${APP_URL}/api/auth/google/callback` olarak kayıtlıdır.
 * Bağlama çerezi tek kullanımlıktır ve burada silinir; giriş başarılıysa oturum çerezi bu yanıtla verilir. */

export async function GET(request: Request) {
  const url = new URL(request.url);
  const outcome = await completeGoogleLogin(url, readOAuthBinding(request));
  const headers = new Headers({ location: new URL(outcome.location, url.origin).toString(), "cache-control": "no-store" });
  headers.append("set-cookie", oauthBindingCookie(request, "", 0));
  if (outcome.clientHash) for (const cookie of (await issueSessionForHash(await db(), request, outcome.clientHash)) ?? []) headers.append("set-cookie", cookie);
  return new Response(null, { status: 302, headers });
}
