/* Şifre ve davet kodu kuralları: kayıt, yeni şifre ve Hesabım › Güvenlik aynı kaynağı kullanır. */

export const PASSWORD_MIN_LENGTH = 10;

export type PasswordRule = { id: "length" | "case" | "digit"; label: string; ok: boolean };

export function checkPassword(value: string) {
  const rules: PasswordRule[] = [
    { id: "length", label: `En az ${PASSWORD_MIN_LENGTH} karakter`, ok: value.length >= PASSWORD_MIN_LENGTH },
    { id: "case", label: "Büyük ve küçük harf", ok: /[a-zçğıöşü]/.test(value) && /[A-ZÇĞİÖŞÜ]/.test(value) },
    { id: "digit", label: "En az bir rakam", ok: /\d/.test(value) },
  ];
  const passed = rules.filter((rule) => rule.ok).length;
  return { rules, passed, valid: passed === rules.length };
}

export const PASSWORD_RULE_TEXT = `En az ${PASSWORD_MIN_LENGTH} karakter; büyük ve küçük harf ile en az bir rakam.`;
export const PASSWORD_ERROR = `Daha güçlü bir şifre seçin: en az ${PASSWORD_MIN_LENGTH} karakter, büyük ve küçük harf ile en az bir rakam.`;

/* Kurallardan geçse de ilk denenen tahminler: yaygın kökler ve marka adı (rakam/simge ekleri atılarak karşılaştırılır).
   Müşteri ve yönetici şifre belirleme noktalarında kullanılır; mevcut şifrelerle giriş etkilenmez. */
const GUESSABLE_ROOTS = ["password", "parola", "sifre", "qwerty", "qwertyuiop", "asdfgh", "abcdef", "welcome", "hosgeldin", "letmein", "admin", "qualytiq", "iloveyou", "monkey", "dragon", "sunshine", "galatasaray", "fenerbahce", "besiktas", "trabzonspor", "istanbul", "ankara", "izmir", "turkiye"];
const ASCII: Record<string, string> = { ç: "c", ğ: "g", ı: "i", ö: "o", ş: "s", ü: "u" };

export function isGuessablePassword(password: string) {
  // Türkçe harfler ASCII'ye indirilir ("İstanbul", "ISTANBUL" ve "Şifre" aynı köke düşer).
  const root = password.toLocaleLowerCase("tr-TR").replace(/[çğıöşü]/g, (char) => ASCII[char] ?? char).replace(/[^a-z]/g, "");
  return root.length < 4 || GUESSABLE_ROOTS.some((word) => root.includes(word) && root.length - word.length <= 3) || /^(.)\1+$/.test(root);
}

export const GUESSABLE_ERROR = "Bu şifre çok kolay tahmin edilir (yaygın bir kelime veya marka adı). Başka bir şifre seçin.";

/* Davet: Ekip › Davetler'in ürettiği `/access/<kod>` bağlantısı veya yalnız kod (sunucu: 16–80 karakter, harf/rakam/-/_). */
const INVITE_CODE = /^[A-Za-z0-9_-]{16,80}$/;

export function parseInviteCode(value: string): string | null {
  const code = value.trim().split("/").filter(Boolean).pop() ?? "";
  return INVITE_CODE.test(code) ? code : null;
}

export const INVITE_PLACEHOLDER = "https://…/access/… veya davet kodu";
