import { completeOAuth } from "@/lib/integrations/server";
import { oauthBindingCookie, readOAuthBinding } from "@/lib/security/session";

/* Platform OAuth dönüşü (Google, Trustpilot): platformlarda yetkili yönlendirme adresi olarak `${APP_URL}/api/integrations/oauth/callback` kaydedilir.
 * Dönüş, bağlantıyı başlatan tarayıcının OAuth bağlama çerezini ister; çerez tek kullanımlıktır ve burada silinir. */

export async function GET(request: Request) {
  const url = new URL(request.url);
  const target = await completeOAuth(url, readOAuthBinding(request));
  const headers = new Headers({ location: new URL(target, url.origin).toString(), "cache-control": "no-store" });
  headers.append("set-cookie", oauthBindingCookie(request, "", 0));
  return new Response(null, { status: 302, headers });
}
