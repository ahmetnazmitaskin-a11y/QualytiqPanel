/*
 * İki adımlı doğrulama (RFC 6238 TOTP, 30 sn, 6 hane, SHA-1): Google Authenticator, 1Password, Microsoft Authenticator vb. ile uyumludur.
 * Sır base32'dir; sunucuda APP_SECRET ile şifreli saklanır (lib/customer/profile.ts). Kurtarma kodları yalnız SHA-256 özetiyle tutulur.
 */

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function randomBase32(length = 32) {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => ALPHABET[byte % 32]).join("");
}

function base32Decode(value: string) {
  const clean = value.replace(/=+$/, "").replace(/\s+/g, "").toUpperCase();
  let bits = 0;
  let buffer = 0;
  const out: number[] = [];
  for (const char of clean) {
    const index = ALPHABET.indexOf(char);
    if (index < 0) continue;
    buffer = (buffer << 5) | index;
    bits += 5;
    if (bits >= 8) {
      out.push((buffer >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return new Uint8Array(out);
}

async function hotp(secret: string, counter: number) {
  const key = await crypto.subtle.importKey("raw", base32Decode(secret), { name: "HMAC", hash: "SHA-1" }, false, ["sign"]);
  const message = new ArrayBuffer(8);
  const view = new DataView(message);
  view.setUint32(0, Math.floor(counter / 2 ** 32));
  view.setUint32(4, counter >>> 0);
  const digest = new Uint8Array(await crypto.subtle.sign("HMAC", key, message));
  const offset = digest[digest.length - 1] & 0x0f;
  const code = ((digest[offset] & 0x7f) << 24) | (digest[offset + 1] << 16) | (digest[offset + 2] << 8) | digest[offset + 3];
  return String(code % 1_000_000).padStart(6, "0");
}

/** ±1 adımlık saat kaymasını kabul eder. */
export async function verifyTotp(secret: string, code: string, now = Date.now()) {
  const clean = code.replace(/\s+/g, "");
  if (!/^\d{6}$/.test(clean)) return false;
  const step = Math.floor(now / 30_000);
  for (const drift of [0, -1, 1]) if ((await hotp(secret, step + drift)) === clean) return true;
  return false;
}

/** Kodun eşleştiği zaman adımı (±1 kayma) ya da null. Girişte son kullanılan adımla karşılaştırılır: aynı kod ikinci kez geçmez. */
export async function matchTotpStep(secret: string, code: string, now = Date.now()): Promise<number | null> {
  const clean = code.replace(/\s+/g, "");
  if (!/^\d{6}$/.test(clean)) return null;
  const step = Math.floor(now / 30_000);
  for (const drift of [0, -1, 1]) if ((await hotp(secret, step + drift)) === clean) return step + drift;
  return null;
}

export const otpauthUri =(secret: string, account: string) =>
  `otpauth://totp/${encodeURIComponent(`Qualytiq:${account}`)}?secret=${secret}&issuer=Qualytiq&algorithm=SHA1&digits=6&period=30`;

/** 10 kurtarma kodu (xxxx-xxxx); kullanıcıya bir kez gösterilir. */
export function recoveryCodes(count = 10) {
  return Array.from({ length: count }, () => {
    const raw = randomBase32(8).toLowerCase();
    return `${raw.slice(0, 4)}-${raw.slice(4)}`;
  });
}
