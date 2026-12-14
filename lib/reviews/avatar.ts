
export const REVIEWS_AVATAR_HOST = "https://api.dicebear.com";
export const REVIEWS_AVATAR_STYLE = "personas";

const boldPopBackgrounds = [
  "ff6b6b",
  "ffd93d",
  "6bcb77",
  "4d96ff",
  "845ec2",
  "ff8fab",
  "00b8a9",
  "f08a5d",
  "6c5ce7",
] as const;

export function createPersonaAvatarUrl(seed: string, paletteIndex = 0) {
  const params = new URLSearchParams({
    seed,
    backgroundColor: boldPopBackgrounds[Math.abs(paletteIndex) % boldPopBackgrounds.length],
    radius: "50",
  });

  return `${REVIEWS_AVATAR_HOST}/10.x/${REVIEWS_AVATAR_STYLE}/svg?${params.toString()}`;
}

const TURKISH_DIACRITICS: Readonly<Record<string, string>> = {
  ç: "c",
  ğ: "g",
  ı: "i",
  ö: "o",
  ş: "s",
  ü: "u",
};

/** Kişi adından kararlı avatar tohumu ("Ece Arslan" → "ece-arslan"). */
export function normalizeReviewAvatarSeed(value: string) {
  return value
    .trim()
    .toLocaleLowerCase("tr-TR")
    .replace(/[çğıöşü]/g, (letter) => TURKISH_DIACRITICS[letter] ?? letter)
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function createReviewAvatarUrl(review: { id: number; avatarSeed: string }) {
  return createPersonaAvatarUrl(review.avatarSeed, review.id - 1);
}
