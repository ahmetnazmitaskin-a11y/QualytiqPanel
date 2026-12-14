import { AdminHttpError, appUrl, nowIso, randomToken, readSecret, sha256Hex, signPayload, timingSafeEqual, verifyPayload } from "@/lib/admin/server/runtime";
import { requestOrigin } from "@/lib/runtime-context";
import { safeLocalPath } from "@/lib/security/safe-path";
import { bindClientHash } from "./auth";
import { db } from "./server";

/*
 * Google ile giriş (yalnız sunucu; OpenID Connect, kapsam `openid email profile`). Entegrasyonlarla aynı Google OAuth
 * istemcisini (GOOGLE_OAUTH_CLIENT_ID/SECRET) kullanır; yönlendirme adresi `${APP_URL}/api/auth/google/callback`
 * Google Cloud'da yetkili adres olarak kayıtlıdır.
 *
 * Akış: panel POST /api/customer/auth/google ile izin adresini alır; tarayıcıya tek kullanımlık bağlama çerezi verilir ve
 * özeti imzalı `state` içine girer (izin bağlantısı başkasına gönderilse de dönüş reddedilir). Dönüşte Google'ın
 * doğruladığı e-postayla eşleşen etkin kullanıcı bulunur; iki adımlı doğrulama açıksa oturum ancak kodla açılır.
 * Hesap yoksa kayıt formu ad ve e-postayla doldurulmuş açılır (hesap Google ile otomatik açılmaz: işletme bilgisi ve
 * onaylar kayıtta alınır). Şifre sıfırlama gibi şifreli akışlar değişmez.
 */

const CLIENT_PATTERN = /^[a-f0-9]{32,64}$/;
const redirectUri = async () => `${await appUrl(requestOrigin())}/api/auth/google/callback`;
const form = (values: Record<string, string>) => new URLSearchParams(values).toString();

type LoginState = { kind: "google-login"; client: string; mode: "login" | "signup"; next: string; bind: string };

/** İzin adresi + tarayıcıya verilecek bağlama değeri. */
export async function startGoogleLogin(body: Record<string, unknown>) {
  if (typeof body.clientId !== "string" || !CLIENT_PATTERN.test(body.clientId)) throw new AdminHttpError(400, "İstemci anahtarı geçersiz. Sayfayı yenileyin.");
  const clientId = await readSecret("GOOGLE_OAUTH_CLIENT_ID");
  if (!clientId || !(await readSecret("GOOGLE_OAUTH_CLIENT_SECRET"))) throw new AdminHttpError(503, "Google ile giriş henüz yapılandırılmadı. E-posta ve şifrenizle devam edin.");
  const binding = randomToken(24);
  const state = await signPayload({
    kind: "google-login", client: await sha256Hex(body.clientId), mode: body.mode === "signup" ? "signup" : "login",
    next: safeLocalPath(body.next, "/dashboard"), bind: await sha256Hex(binding),
  } satisfies LoginState, 10 * 60_000);
  const url = `https://accounts.google.com/o/oauth2/v2/auth?${form({
    client_id: clientId, redirect_uri: await redirectUri(), response_type: "code", scope: "openid email profile", prompt: "select_account", state,
  })}`;
  return { url, binding };
}

type Outcome = { location: string; clientHash?: string };

/** Google dönüşü: yönlendirilecek yol; oturum açıldıysa çerez için istemci özeti de döner. */
export async function completeGoogleLogin(url: URL, binding: string | null): Promise<Outcome> {
  const state = await verifyPayload<LoginState>(url.searchParams.get("state"));
  if (state?.kind !== "google-login" || !binding || !timingSafeEqual(await sha256Hex(binding), state.bind)) return { location: "/giris?google=state" };
  const back = state.mode === "signup" ? "/signup" : "/giris";
  const code = url.searchParams.get("code");
  if (!code) return { location: `${back}?google=cancelled` };
  let profile: { email?: string; email_verified?: boolean; name?: string; given_name?: string; family_name?: string };
  try {
    const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
      body: form({ grant_type: "authorization_code", code, client_id: (await readSecret("GOOGLE_OAUTH_CLIENT_ID")) ?? "", client_secret: (await readSecret("GOOGLE_OAUTH_CLIENT_SECRET")) ?? "", redirect_uri: await redirectUri() }),
    });
    if (!tokenResponse.ok) throw new Error(`token ${tokenResponse.status}`);
    const token = await tokenResponse.json() as { access_token?: string };
    const info = await fetch("https://openidconnect.googleapis.com/v1/userinfo", { headers: { authorization: `Bearer ${token.access_token}` } });
    if (!info.ok) throw new Error(`userinfo ${info.status}`);
    profile = await info.json();
  } catch (error) {
    console.error("[google-login]", error);
    return { location: `${back}?google=failed` };
  }
  const email = (profile.email ?? "").toLocaleLowerCase("en-US");
  if (!email || profile.email_verified !== true) return { location: `${back}?google=unverified` };
  const d1 = await db();
  const user = await d1.prepare("SELECT id, org_id, status, two_factor, totp_secret FROM platform_users WHERE email = ? AND status NOT IN ('deleted', 'invited') ORDER BY last_active_at DESC LIMIT 1")
    .bind(email).first<{ id: string; org_id: string; status: string; two_factor: number; totp_secret: string | null }>();
  if (!user) {
    // Ad ve e-posta yalnız URL parçasında taşınır (sunucu günlüklerine ve yönlendirme başlıklarına girmez).
    const prefill = btoa(unescape(encodeURIComponent(JSON.stringify({ email, firstName: profile.given_name ?? profile.name ?? "", lastName: profile.family_name ?? "" }))));
    return { location: `/signup?google=new#g=${encodeURIComponent(prefill)}` };
  }
  if (user.status === "suspended") return { location: `${back}?google=suspended` };
  const now = nowIso();
  // Google adresi doğruladı: hesabın e-postası doğrulanmış sayılır.
  await d1.prepare("UPDATE platform_users SET email_verified_at = COALESCE(email_verified_at, ?) WHERE id = ?").bind(now, user.id).run();
  if (user.two_factor && user.totp_secret) {
    const challenge = randomToken(24);
    await d1.prepare("INSERT INTO login_challenges (token_hash, user_id, org_id, attempts, expires_at, created_at, auth_method) VALUES (?, ?, ?, 0, ?, ?, 'google')")
      .bind(await sha256Hex(challenge), user.id, user.org_id, new Date(Date.now() + 5 * 60_000).toISOString(), now).run();
    return { location: `/giris?next=${encodeURIComponent(state.next)}#g2fa=${challenge}` };
  }
  await bindClientHash(d1, state.client, user.org_id, user.id, "google");
  return { location: state.next, clientHash: state.client };
}
