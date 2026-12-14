import { AdminHttpError, appUrl, decryptSecret, encryptSecret, newId, nowIso, randomToken, readSecret, sha256Hex, signPayload, timingSafeEqual, verifyPayload, type D1Like } from "@/lib/admin/server/runtime";
import { requirePermission, resolveClient, userBranchScope, type CustomerIdentity } from "@/lib/customer/server";
import { notifyOrg, notifyReview } from "@/lib/notifications/server";
import { referralSignupReward } from "@/lib/billing/wallet-server";
import { platformOfProvider } from "@/lib/platforms";
import { ACTIVE_STATUSES, kickQueue, reviewEdited } from "@/lib/reviews/pipeline";
import { insertReview, reviewDb } from "@/lib/reviews/server";
import { requestOrigin, runInBackground } from "@/lib/runtime-context";
import { PERMISSION } from "@/lib/team-permissions";
import { RATE_RULES, enforceRateLimit } from "@/lib/security/rate-limit";
import { dispatchReviewEvent, isOutbound } from "./outbound";
import { ADAPTERS } from "./providers";
import { PlatformError, type Adapter, type AdapterContext, type ConnectionConfig, type FetchedReview } from "./types";

/*
 * Platform bağlantıları (yalnız sunucu): bağlanma (OAuth veya form), yorum eşitleme, platforma yanıt yayını ve zamanlanmış eşitleme.
 * Eşitleme: yeni yorum kaydedilir ve AI kuyruğuna alınır; platformda zaten yanıtlanmış yorum "yanıtlandı" olarak işaretlenir;
 * düzenlenen yorum yeniden işlenir. İlk eşitlemede yalnız son 30 günün yanıtsız yorumları kuyruğa girer (eski yorumlar AI hakkını tüketmesin).
 */

const SYNC_EVERY_MS = 30 * 60_000;
const INITIAL_QUEUE_DAYS = 30;
const bad = (message: string) => new AdminHttpError(400, message);

type ConnectionRow = { id: string; org_id: string; provider: string; status: string; config: string | null; account: string | null; last_sync_at: string | null; error: string | null; sync_count: number };

function adapterOf(provider: string): Adapter {
  const adapter = ADAPTERS[provider];
  if (!adapter) throw new AdminHttpError(404, "Bu platform için otomatik bağlantı yok.");
  return adapter;
}

async function customer(clientId: unknown) {
  const d1 = await reviewDb();
  const identity = await resolveClient(d1, clientId);
  if (!identity) throw new AdminHttpError(401, "Oturum bulunamadı. Sayfayı yenileyin.");
  return { d1, identity };
}

async function missingSecrets(adapter: Adapter) {
  const missing: string[] = [];
  for (const name of adapter.secrets) if (!(await readSecret(name))) missing.push(name);
  return missing;
}

const redirectUri = async () => `${await appUrl(requestOrigin())}/api/integrations/oauth/callback`;

/** Panel kataloğu: her platformun sunucuda yapılandırılıp yapılandırılmadığı, bağlantı biçimi ve alanları. */
export async function integrationCatalog(clientId: unknown) {
  const { d1, identity } = await customer(clientId);
  const rows = (await d1.prepare("SELECT provider, status, config, account, last_sync_at, error, sync_count FROM integration_connections WHERE org_id = ?").bind(identity.orgId).all<ConnectionRow>()).results;
  const providers = await Promise.all(Object.values(ADAPTERS).map(async (adapter) => {
    const row = rows.find((item) => item.provider === adapter.provider);
    const config = row?.config ? await decryptSecret<ConnectionConfig>(row.config) : null;
    const locations = Array.isArray(config?.locations) ? (config.locations as { name: string; title: string; branch: string; enabled: boolean }[]).map(({ name, title, branch, enabled }) => ({ name, title, branch, enabled })) : null;
    return {
      provider: adapter.provider, platform: adapter.platform, auth: adapter.auth, outbound: Boolean(adapter.outbound), configured: !(await missingSecrets(adapter)).length,
      fields: (adapter.fields ?? []).map(({ key, label, hint, multiline, secret, maxLength }) => ({ key, label, hint, multiline: Boolean(multiline), secret: Boolean(secret), maxLength: maxLength ?? 300 })), replies: platformOfProvider(adapter.provider)?.replies ?? "manual",
      connection: row && row.status !== "disconnected" ? { status: row.status, account: row.account, live: Boolean(config), lastSyncAt: row.last_sync_at, error: row.error, syncCount: row.sync_count, branch: typeof config?.branch === "string" ? config.branch : null, locations } : null,
    };
  }));
  return { providers };
}

async function saveConnection(d1: D1Like, orgId: string, provider: string, config: ConnectionConfig, account: string) {
  const sealed = await encryptSecret(config);
  const existing = await d1.prepare("SELECT id FROM integration_connections WHERE org_id = ? AND provider = ?").bind(orgId, provider).first<{ id: string }>();
  if (existing) await d1.prepare("UPDATE integration_connections SET status = 'connected', config = ?, account = ?, error = NULL, cursor = NULL WHERE id = ?").bind(sealed, account.slice(0, 120), existing.id).run();
  else {
    // Eşzamanlı iki bağlama aynı platform için iki satır açmasın: ekleme yalnız satır yoksa yapılır, kaybeden istek güncellemeye düşer.
    const inserted = await d1.prepare("INSERT INTO integration_connections (id, org_id, provider, status, last_sync_at, error, sync_count, config, account, cursor) SELECT ?, ?, ?, 'connected', NULL, NULL, 0, ?, ?, NULL WHERE NOT EXISTS (SELECT 1 FROM integration_connections WHERE org_id = ? AND provider = ?)")
      .bind(newId("int"), orgId, provider, sealed, account.slice(0, 120), orgId, provider).run() as { meta?: { changes?: number } };
    if (inserted?.meta?.changes === 0) await d1.prepare("UPDATE integration_connections SET status = 'connected', config = ?, account = ?, error = NULL, cursor = NULL WHERE org_id = ? AND provider = ?").bind(sealed, account.slice(0, 120), orgId, provider).run();
  }
}

function contextFor(d1: D1Like, row: Pick<ConnectionRow, "id" | "org_id">, config: ConnectionConfig): AdapterContext {
  return {
    orgId: row.org_id, config,
    save: async (next) => { await d1.prepare("UPDATE integration_connections SET config = ? WHERE id = ?").bind(await encryptSecret(next), row.id).run(); },
  };
}

const branchOf = (value: unknown) => (typeof value === "string" ? value.trim().slice(0, 80) : "") || "Merkez";

/** OAuth başlatma: imzalı `state` (işletme, kullanıcı, platform, şube; 15 dk) ile platformun izin ekranı adresi döner. */
/**
 * Şube kapsamlı kullanıcı bağlantıyı yalnız kendi şubesi için kurar ve yalnız tamamen kendi şubelerine ait bir bağlantıyı
 * değiştirir/keser (işletmenin diğer şubelerini besleyen bağlantı onun eliyle kopmaz veya başka hesaba devrolmaz).
 */
export async function assertConnectionWithin(d1: D1Like, identity: CustomerIdentity, provider: string, branch?: unknown) {
  const scope = await userBranchScope(d1, identity.userId);
  if (!scope) return;
  if (branch !== undefined && !scope.has(branchOf(branch))) throw new AdminHttpError(403, "Bağlantıyı yalnız yetkili olduğunuz bir şube için kurabilirsiniz.");
  const row = await d1.prepare("SELECT status, config FROM integration_connections WHERE org_id = ? AND provider = ?").bind(identity.orgId, provider).first<{ status: string; config: string | null }>();
  if (!row?.config || row.status === "disconnected") return;
  const config = await decryptSecret<ConnectionConfig>(row.config).catch(() => null);
  const branches = [config?.branch, ...(Array.isArray(config?.locations) ? (config.locations as { branch?: string }[]).map((location) => location.branch) : [])].filter((name): name is string => typeof name === "string");
  if (branches.some((name) => !scope.has(branchOf(name)))) throw new AdminHttpError(403, "Bu bağlantı yetki kapsamınız dışındaki şubeleri de besliyor; işletme yöneticisi değiştirebilir.");
}

export async function startOAuth(clientId: unknown, provider: string, body: Record<string, unknown>) {
  const { d1, identity } = await customer(clientId);
  await requirePermission(d1, identity, PERMISSION.integrations);
  await assertConnectionWithin(d1, identity, provider, body.branch);
  const adapter = adapterOf(provider);
  if (!adapter.oauth) throw bad("Bu platform form ile bağlanır.");
  const missing = await missingSecrets(adapter);
  if (missing.length) throw new AdminHttpError(503, `${adapter.platform} bağlantısı sunucuda henüz yapılandırılmadı (${missing.join(", ")}). Entegrasyonlar sayfasından bağlantı talebi gönderebilirsiniz.`);
  const extra: Record<string, string> = { branch: branchOf(body.branch) };
  for (const field of adapter.fields ?? []) {
    const value = typeof body[field.key] === "string" ? (body[field.key] as string).trim().replace(/^https?:\/\//, "").replace(/\/.*$/, "") : "";
    if (!field.pattern.test(value)) throw bad(`${field.label} geçersiz.`);
    extra[field.key] = value;
  }
  // Bağlama değeri tarayıcıya çerezle verilir, özeti state içine girer: izin bağlantısı başka birine gönderilse de dönüş reddedilir.
  const binding = randomToken(24);
  const state = await signPayload({ orgId: identity.orgId, userId: identity.userId, provider, extra, bind: await sha256Hex(binding) }, 15 * 60_000);
  return { url: adapter.oauth.authorizeUrl({ clientId: (await readSecret(adapter.oauth.clientId))!, redirectUri: await redirectUri(), state }), binding };
}

/** OAuth dönüşü (/api/integrations/oauth/callback): kod belirteçle değiştirilir, bağlantı kaydedilir ve ilk eşitleme başlar. */
export async function completeOAuth(url: URL, binding: string | null) {
  const back = (query: string) => `/dashboard/integration?${query}`;
  const state = await verifyPayload<{ orgId: string; userId: string; provider: string; extra: Record<string, string>; bind?: string }>(url.searchParams.get("state"));
  if (!state?.bind || !binding || !timingSafeEqual(await sha256Hex(binding), state.bind)) return back("error=state");
  const adapter = ADAPTERS[state.provider];
  if (!adapter?.oauth) return back("error=provider");
  const code = url.searchParams.get("code");
  if (!code) return back(`error=${encodeURIComponent(url.searchParams.get("error") ?? "denied")}&provider=${state.provider}`);
  const d1 = await reviewDb();
  try {
    const { config, account } = await adapter.oauth.exchange({
      code, clientId: (await readSecret(adapter.oauth.clientId)) ?? "", clientSecret: (await readSecret(adapter.oauth.clientSecret)) ?? "", redirectUri: await redirectUri(), extra: state.extra ?? {},
    });
    await saveConnection(d1, state.orgId, state.provider, config, account);
    runInBackground(() => syncConnection(d1, state.orgId, state.provider));
    return back(`connected=${state.provider}`);
  } catch (error) {
    console.error("[integrations] oauth", error);
    return back(`error=${encodeURIComponent(error instanceof Error ? error.message.slice(0, 160) : "exchange")}&provider=${state.provider}`);
  }
}

/** Form bağlantısı (Tripadvisor, Booking.com, Hotels.com): kimlik doğrulanır, bağlantı kaydedilir, ilk eşitleme yapılır. */
export async function connectWithForm(clientId: unknown, provider: string, body: Record<string, unknown>) {
  const { d1, identity } = await customer(clientId);
  await requirePermission(d1, identity, PERMISSION.integrations);
  const adapter = adapterOf(provider);
  if (adapter.auth !== "form") throw bad("Bu platform hesap yetkilendirmesiyle bağlanır.");
  await assertConnectionWithin(d1, identity, provider, body.branch);
  await enforceRateLimit(d1, `integration-connect:${identity.orgId}`, RATE_RULES.integrationConnect);
  const missing = await missingSecrets(adapter);
  if (missing.length) throw new AdminHttpError(503, `${adapter.platform} bağlantısı sunucuda henüz yapılandırılmadı (${missing.join(", ")}). Entegrasyonlar sayfasından bağlantı talebi gönderebilirsiniz.`);
  const config: ConnectionConfig = { branch: branchOf(body.branch) };
  for (const field of adapter.fields ?? []) {
    const raw = typeof body[field.key] === "string" ? (body[field.key] as string).trim() : "";
    // Tripadvisor adresi yapıştırılırsa d1234567 kısmı alınır.
    const value = field.extract ? raw.match(field.extract)?.[1] ?? raw : field.key === "locationId" ? raw.match(/-d(\d{4,12})-/)?.[1] ?? raw.match(/\d{4,12}/)?.[0] ?? "" : raw;
    if (!field.pattern.test(value)) throw bad(`${field.label} geçersiz.`);
    config[field.key] = value;
  }
  const row = { id: "pending", org_id: identity.orgId };
  let account: string;
  try {
    account = adapter.verify ? await adapter.verify(contextFor(d1, row, config)) : adapter.platform;
  } catch (error) {
    const detail = error instanceof Error ? error.message : "bilinmeyen hata";
    // Bağdaştırıcı zaten ne kontrol edileceğini söylüyorsa genel öneri tekrarlanmaz.
    throw new AdminHttpError(error instanceof PlatformError && error.status === 404 ? 404 : 502, `${adapter.platform} doğrulanamadı: ${detail}.${/kontrol edin\)?$/.test(detail) ? "" : " Kimliği ve Qualytiq yetkisini kontrol edin."}`);
  }
  await saveConnection(d1, identity.orgId, provider, config, account);
  const result = await syncConnection(d1, identity.orgId, provider);
  return { ok: true, account, ...result };
}

/** Bağlantının şube eşlemesi (tek şube veya Google konum → şube). */
export async function updateConnection(clientId: unknown, provider: string, body: Record<string, unknown>) {
  const { d1, identity } = await customer(clientId);
  await requirePermission(d1, identity, PERMISSION.integrations);
  const row = await d1.prepare("SELECT id, org_id, config FROM integration_connections WHERE org_id = ? AND provider = ?").bind(identity.orgId, provider).first<ConnectionRow>();
  const config = row?.config ? await decryptSecret<ConnectionConfig>(row.config) : null;
  if (!row || !config) throw new AdminHttpError(404, "Bu platform için canlı bağlantı yok.");
  // Şube kapsamlı kullanıcı yalnız kendi şubeleri arasında eşleme yapar: başka şubenin konumunu kendine çekip yorumlarını göremez.
  const scope = await userBranchScope(d1, identity.userId);
  const allowed = (from: unknown, to: unknown) => !scope || (scope.has(branchOf(from)) && scope.has(branchOf(to)));
  if (typeof body.branch === "string" && branchOf(body.branch) !== branchOf(config.branch) && !allowed(config.branch, body.branch)) throw new AdminHttpError(403, "Yalnız yetkili olduğunuz şubeler arasında eşleme yapabilirsiniz.");
  if (scope && Array.isArray(body.locations) && Array.isArray(config.locations)) {
    for (const item of body.locations as { name?: string; branch?: string; enabled?: boolean }[]) {
      const current = (config.locations as { name: string; branch: string; enabled: boolean }[]).find((location) => location.name === String(item.name));
      const changed = current && ((item.branch !== undefined && branchOf(item.branch) !== current.branch) || (item.enabled !== false) !== current.enabled);
      if (changed && !allowed(current.branch, item.branch ?? current.branch)) throw new AdminHttpError(403, "Yalnız yetkili olduğunuz şubelerin konumlarını değiştirebilirsiniz.");
    }
  }
  if (typeof body.branch === "string") config.branch = branchOf(body.branch);
  if (Array.isArray(body.locations) && Array.isArray(config.locations)) {
    const updates = new Map((body.locations as { name?: string; branch?: string; enabled?: boolean }[]).map((item) => [String(item.name), item]));
    config.locations = (config.locations as { name: string; branch: string; enabled: boolean }[]).map((location) => {
      const update = updates.get(location.name);
      return update ? { ...location, branch: branchOf(update.branch ?? location.branch), enabled: update.enabled !== false } : location;
    });
  }
  await contextFor(d1, row, config).save(config);
  return { ok: true };
}

/** Elle "Şimdi eşitle". */
export async function syncNow(clientId: unknown, provider: string) {
  const { d1, identity } = await customer(clientId);
  await requirePermission(d1, identity, PERMISSION.integrations);
  await enforceRateLimit(d1, `integration-sync:${identity.orgId}:${provider.slice(0, 40)}`, RATE_RULES.integrationSync);
  return syncConnection(d1, identity.orgId, provider);
}

async function markReplied(d1: D1Like, reviewId: number, reply: string) {
  await d1.prepare(`UPDATE reviews SET reply = ?, reply_source = 'platform', replied_at = COALESCE(replied_at, ?), replied_by = COALESCE(replied_by, 'Platformda'), status = 'answered', publish_state = 'sent', published_at = COALESCE(published_at, ?),
    publish_at = NULL, pipeline_status = CASE WHEN pipeline_status IN (${ACTIVE_STATUSES.map(() => "?").join(",")}, 'scheduled') THEN 'done' ELSE pipeline_status END, pipeline_note = CASE WHEN pipeline_status IN (${ACTIVE_STATUSES.map(() => "?").join(",")}, 'scheduled') THEN 'Platformda yanıtlanmış' ELSE pipeline_note END WHERE id = ?`)
    .bind(reply.slice(0, 3000), nowIso(), nowIso(), ...ACTIVE_STATUSES, ...ACTIVE_STATUSES, reviewId).run();
}

/** Bir bağlantının yorumlarını okur ve kaydeder; bağlantı durumu, sayaç ve hata güncellenir. */
export async function syncConnection(d1: D1Like, orgId: string, provider: string, claimed?: { lastSyncAt: string | null }) {
  const adapter = adapterOf(provider);
  const row = await d1.prepare("SELECT * FROM integration_connections WHERE org_id = ? AND provider = ?").bind(orgId, provider).first<ConnectionRow>();
  const config = row?.config ? await decryptSecret<ConnectionConfig>(row.config) : null;
  if (!row || !config || row.status === "disconnected") throw new AdminHttpError(404, "Bu platform için canlı bağlantı yok.");
  // Döngü bağlantıyı sahiplenirken last_sync_at'i şimdiye çeker; ilk aktarım ve okuma aralığı sahiplenmeden önceki değere göre belirlenir.
  const lastSyncAt = claimed ? claimed.lastSyncAt : row.last_sync_at;
  const initial = !lastSyncAt;
  // Önceki okumayla 2 gün örtüşme: platformda gecikmeli görünen yorumlar kaçmaz.
  const since = lastSyncAt ? new Date(new Date(lastSyncAt).getTime() - 2 * 86_400_000).toISOString() : null;
  let fetched: FetchedReview[];
  try {
    fetched = await adapter.fetch(contextFor(d1, row, config), since);
  } catch (error) {
    const message = error instanceof Error ? error.message.slice(0, 300) : "Bilinmeyen hata";
    await d1.prepare("UPDATE integration_connections SET status = 'error', error = ?, last_sync_at = ? WHERE id = ?").bind(message, nowIso(), row.id).run();
    if (row.status !== "error") runInBackground(() => notifyOrg(d1, orgId, "integration", `${adapter.platform} bağlantısında hata`, `${adapter.platform} yorumları okunamadı: ${message}\n\nBağlantıyı Entegrasyonlar sayfasından yeniden yetkilendirebilirsiniz.`));
    throw new AdminHttpError(502, message);
  }
  const lowScore = await lowScoreThreshold(d1, orgId);
  let added = 0;
  let updated = 0;
  let queued = 0;
  for (const review of fetched) {
    const existing = await d1.prepare("SELECT id, text, rating, reply FROM reviews WHERE org_id = ? AND platform = ? AND external_id = ?").bind(orgId, adapter.platform, review.externalId)
      .first<{ id: number; text: string; rating: number; reply: string | null }>();
    if (existing) {
      if (existing.text !== review.text || existing.rating !== review.rating) { await reviewEdited(d1, orgId, existing.id, { text: review.text, rating: review.rating }); updated += 1; }
      if (review.reply && !existing.reply) { await markReplied(d1, existing.id, review.reply); updated += 1; }
      continue;
    }
    const id = await insertReview(d1, orgId, {
      platform: adapter.platform, branch: review.branch, author: review.author, rating: review.rating, text: review.text, reviewAt: review.reviewAt,
      externalId: review.externalId, externalUrl: review.url, language: review.language?.slice(0, 2), imported: initial,
    });
    if (!id) continue;
    added += 1;
    if (review.reply) { await markReplied(d1, id, review.reply); continue; }
    const recent = Date.now() - new Date(review.reviewAt).getTime() < INITIAL_QUEUE_DAYS * 86_400_000;
    if (!initial || recent) {
      await d1.prepare("UPDATE reviews SET pipeline_status = 'queued', queued_at = ?, pipeline_step_at = ? WHERE id = ?").bind(nowIso(), nowIso(), id).run();
      queued += 1;
    }
    if (!initial) runInBackground(() => dispatchReviewEvent(d1, orgId, id, "newReview"));
    if (!initial && review.rating <= lowScore) runInBackground(() => notifyReview(d1, orgId, id, "lowScore"));
  }
  await d1.prepare("UPDATE integration_connections SET status = 'connected', error = NULL, last_sync_at = ?, sync_count = sync_count + 1 WHERE id = ?").bind(nowIso(), row.id).run();
  if (queued) kickQueue(orgId);
  // Davet kayıt ödülü: ilk eşitleme yorum aktardığında (koşullar wallet-server.ts › referralSignupReward).
  if (added) runInBackground(() => referralSignupReward(d1, orgId));
  return { fetched: fetched.length, added, updated, queued };
}

async function lowScoreThreshold(d1: D1Like, orgId: string) {
  const row = await d1.prepare("SELECT settings FROM org_settings WHERE org_id = ?").bind(orgId).first<{ settings: string }>();
  try { return Math.max(1, Math.min(3, Number((JSON.parse(row?.settings ?? "{}") as { responses?: { lowScore?: string } }).responses?.lowScore ?? 2) || 2)); } catch { return 2; }
}

/**
 * Yanıtı platformda yayınlar (onaylı yayın ve otomatik yayın sonrası). Platform yanıt API'si yoksa "manual" (kopyalanıp platformda
 * elle yayınlanır), test/demo yorumunda (platform kaydı yok) hiçbir şey yapılmaz. Hata yayını geri almaz; "failed" ve neden kaydedilir.
 */
export async function deliverReply(d1: D1Like, orgId: string, reviewId: number) {
  const review = await d1.prepare("SELECT platform, external_id, reply FROM reviews WHERE id = ? AND org_id = ?").bind(reviewId, orgId).first<{ platform: string; external_id: string | null; reply: string | null }>();
  if (!review?.external_id || !review.reply) return { state: null };
  const provider = Object.values(ADAPTERS).find((adapter) => adapter.platform === review.platform);
  const row = provider ? await d1.prepare("SELECT id, org_id, status, config FROM integration_connections WHERE org_id = ? AND provider = ?").bind(orgId, provider.provider).first<ConnectionRow>() : null;
  const config = row?.config ? await decryptSecret<ConnectionConfig>(row.config) : null;
  const set = (state: string, error: string | null) => d1.prepare("UPDATE reviews SET publish_state = ?, publish_error = ?, published_at = CASE WHEN ? IN ('sent','moderation') THEN ? ELSE published_at END WHERE id = ?").bind(state, error, state, nowIso(), reviewId).run();
  if (!provider?.reply || !row || !config || row.status === "disconnected") { await set("manual", null); return { state: "manual" as const }; }
  // Aynı yanıt eşzamanlı iki istekle (çift tıklama, döngü + "şimdi yayınla") platforma iki kez gitmesin: gönderim koşullu olarak sahiplenilir.
  // Yarıda kalan gönderim (Worker kesintisi) 2 dakika sonra yeniden denenebilir; sahiplenme zamanı publish_error alanında durur.
  const claimed = await d1.prepare("UPDATE reviews SET publish_state = 'sending', publish_error = ? WHERE id = ? AND (publish_state IS NULL OR publish_state <> 'sending' OR publish_error < ?)")
    .bind(nowIso(), reviewId, new Date(Date.now() - 2 * 60_000).toISOString()).run() as { meta?: { changes?: number } };
  if (claimed?.meta?.changes === 0) return { state: null };
  try {
    const result = await provider.reply(contextFor(d1, row, config), { externalId: review.external_id }, review.reply);
    await set(result.state, null);
    return result;
  } catch (error) {
    const message = error instanceof Error ? error.message.slice(0, 300) : "Yayın hatası";
    await set("failed", message);
    return { state: "failed" as const, error: message };
  }
}

/** Başarısız yayını yeniden dener veya elle yayınlandı olarak işaretler (Yorumlar › ayrıntı). */
export async function publishAction(identity: CustomerIdentity, reviewId: number, action: string) {
  const d1 = await reviewDb();
  if (action === "retry") {
    // Yeniden yayın platform API'sine istek atar; döngüyle paylaşılan kota tüketilmesin.
    await enforceRateLimit(d1, `publish-retry:${identity.orgId}`, RATE_RULES.publishRetry);
    return deliverReply(d1, identity.orgId, reviewId);
  }
  if (action === "manual-done") {
    await d1.prepare("UPDATE reviews SET publish_state = 'sent', publish_error = NULL, published_at = ? WHERE id = ? AND org_id = ? AND status = 'answered'").bind(nowIso(), reviewId, identity.orgId).run();
    return { state: "sent" as const };
  }
  throw bad("İşlem geçersiz.");
}

/** Zamanlanmış eşitleme (Worker cron / /api/cron): son eşitlemesi 30 dakikadan eski canlı bağlantılar. */
export async function tickIntegrations() {
  const d1 = await reviewDb();
  const due = (await d1.prepare("SELECT id, org_id, provider, last_sync_at FROM integration_connections WHERE config IS NOT NULL AND status IN ('connected','error') AND (last_sync_at IS NULL OR last_sync_at < ?) ORDER BY last_sync_at LIMIT 20")
    .bind(new Date(Date.now() - SYNC_EVERY_MS).toISOString()).all<{ id: string; org_id: string; provider: string; last_sync_at: string | null }>()).results;
  for (const item of due) {
    // Giden entegrasyonların (Slack, Zapier) okunacak yorumu yoktur.
    if (isOutbound(item.provider)) continue;
    // Önceki tur hâlâ eşitliyorsa (her dakika tetiklenir) aynı bağlantı ikinci kez okunmaz: last_sync_at koşullu olarak sahiplenilir.
    const claim = await d1.prepare("UPDATE integration_connections SET last_sync_at = ? WHERE id = ? AND last_sync_at IS ?").bind(nowIso(), item.id, item.last_sync_at).run() as { meta?: { changes?: number } };
    if (claim?.meta?.changes === 0) continue;
    try { await syncConnection(d1, item.org_id, item.provider, { lastSyncAt: item.last_sync_at }); } catch (error) { console.error("[integrations] sync", item.provider, error instanceof Error ? error.message : error); }
  }
  return due.length;
}
