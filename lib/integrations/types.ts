import { readTextLimited } from "@/lib/security/body";

/*
 * Platform bağdaştırıcı sözleşmesi (yalnız sunucu). Her platform yorumları okur (fetch) ve destekliyorsa yanıtı yayınlar (reply).
 * Yapılandırma (belirteçler, konum/mülk kimlikleri) integration_connections.config alanında APP_SECRET ile şifreli saklanır.
 */

export type FetchedReview = {
  externalId: string;
  author: string;
  rating: number;
  text: string;
  reviewAt: string;
  branch: string;
  language?: string;
  url?: string;
  /** Platformda zaten yayımlanmış işletme yanıtı (başka araçla veya platformda elle yazılmış). */
  reply?: string | null;
};

export type ConnectionConfig = Record<string, unknown> & { branch?: string };

export type AdapterContext = {
  orgId: string;
  config: ConnectionConfig;
  /** Yenilenen belirteç gibi değişiklikleri kalıcı yazar. */
  save(next: ConnectionConfig): Promise<void>;
};

export type ReplyResult = { state: "sent" | "moderation" };

export type Adapter = {
  provider: string;
  platform: string;
  /** oauth: platform yetkilendirme ekranı; form: işletme kimliğini yazar (platform API'si Qualytiq iş ortağı hesabıyla çağrılır). */
  auth: "oauth" | "form";
  /** Form bağlantısında istenen alanlar. */
  fields?: { key: string; label: string; hint: string; pattern: RegExp; /** Yapıştırılan adresten kimliği alan ifade (ilk yakalama grubu). */ extract?: RegExp; multiline?: boolean; secret?: boolean; maxLength?: number }[];
  /** Gerekli sunucu gizli değerleri (yoksa bağlantı 503 ile açıklanır). */
  secrets: string[];
  /** Giden entegrasyon (Slack, Zapier): yorum okumaz, olayları işletmenin webhook adresine gönderir. */
  outbound?: boolean;
  fetch(context: AdapterContext, since: string | null): Promise<FetchedReview[]>;
  reply?(context: AdapterContext, review: { externalId: string }, text: string): Promise<ReplyResult>;
  /** Form bağlantısını doğrular ve görünen hesap adını döndürür. */
  verify?(context: AdapterContext): Promise<string>;
  /** OAuth: istemci kimliği/sırrı gizli değer adları, yetkilendirme adresi ve kod → yapılandırma değişimi. */
  oauth?: {
    clientId: string;
    clientSecret: string;
    authorizeUrl(input: { clientId: string; redirectUri: string; state: string }): string;
    exchange(input: { code: string; clientId: string; clientSecret: string; redirectUri: string; extra: Record<string, string> }): Promise<{ config: ConnectionConfig; account: string }>;
  };
};

export class PlatformError extends Error {
  constructor(public provider: string, public status: number, message: string) {
    super(message);
  }
}

const PLATFORM_TIMEOUT_MS = 20_000;
const PLATFORM_MAX_BYTES = 5_000_000;

/** JSON isteği; hata gövdesini kısaltarak PlatformError'a çevirir. Yanıt vermeyen ya da aşırı büyük yanıt döndüren platform eşitlemeyi kilitleyemez. */
export async function platformJson<T>(provider: string, url: string, init: RequestInit = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, { signal: AbortSignal.timeout(PLATFORM_TIMEOUT_MS), ...init, headers: { accept: "application/json", ...(init.body ? { "content-type": "application/json" } : {}), ...init.headers } });
  } catch {
    throw new PlatformError(provider, 504, `${provider}: platforma ulaşılamadı veya zamanında yanıt vermedi`);
  }
  const raw = await readTextLimited(response, PLATFORM_MAX_BYTES).catch(() => null);
  if (raw === null) throw new PlatformError(provider, 502, `${provider}: yanıt okunamadı veya çok büyük`);
  if (!response.ok) throw new PlatformError(provider, response.status, `${provider} ${response.status}: ${raw.replace(/\s+/g, " ").slice(0, 220) || response.statusText}`);
  try { return (raw ? JSON.parse(raw) : {}) as T; } catch { throw new PlatformError(provider, 502, `${provider}: beklenmeyen yanıt biçimi`); }
}

export const clampRating = (value: number) => Math.max(1, Math.min(5, Math.round(value)));
