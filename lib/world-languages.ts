/*
 * Yorum yanıtlamada desteklenen diller (tek kaynak): yanıt motorunun desteklediği 60 dil (İngilizce dahil), Türkçe adlarıyla.
 * Yerel adlar çalışma zamanında Intl.DisplayNames ile üretilir; arayüz dili listesi (12 dil) `lib/languages.ts`'te ayrıdır.
 */

const LANGUAGES: readonly (readonly [string, string])[] = [["sq","Arnavutça"], ["am","Amharca"], ["ar","Arapça"], ["hy","Ermenice"], ["bn","Bengalce"], ["bs","Boşnakça"], ["bg","Bulgarca"], ["my","Birmanca"], ["ca","Katalanca"], ["zh","Çince"], ["hr","Hırvatça"], ["cs","Çekçe"], ["da","Danca"], ["nl","Felemenkçe"], ["en","İngilizce"], ["et","Estonca"], ["fi","Fince"], ["fr","Fransızca"], ["ka","Gürcüce"], ["de","Almanca"], ["el","Yunanca"], ["gu","Guceratça"], ["hi","Hintçe"], ["hu","Macarca"], ["is","İzlandaca"], ["id","Endonezce"], ["it","İtalyanca"], ["ja","Japonca"], ["kn","Kannada"], ["kk","Kazakça"], ["ko","Korece"], ["lv","Letonca"], ["lt","Litvanca"], ["mk","Makedonca"], ["ms","Malayca"], ["ml","Malayalamca"], ["mr","Marathice"], ["mn","Moğolca"], ["no","Norveççe"], ["fa","Farsça"], ["pl","Lehçe"], ["pt","Portekizce"], ["pa","Pencapça"], ["ro","Romence"], ["ru","Rusça"], ["sr","Sırpça"], ["sk","Slovakça"], ["sl","Slovence"], ["so","Somalice"], ["es","İspanyolca"], ["sw","Svahili"], ["sv","İsveççe"], ["tl","Tagalogca"], ["ta","Tamilce"], ["te","Teluguca"], ["th","Tayca"], ["tr","Türkçe"], ["uk","Ukraynaca"], ["ur","Urduca"], ["vi","Vietnamca"]];
const CODES = LANGUAGES.map(([code]) => code);

export type WorldLanguage = { code: string; label: string; native: string };

function names() {
  return LANGUAGES.map(([code, label]): WorldLanguage => {
    let native: string = label;
    try { native = new Intl.DisplayNames([code], { type: "language" }).of(code) ?? label; } catch { native = label; }
    return { code, label, native: native.charAt(0).toLocaleUpperCase(code) + native.slice(1) };
  }).toSorted((a, b) => (a.code === "tr" ? -1 : b.code === "tr" ? 1 : a.label.localeCompare(b.label, "tr")));
}

let cached: WorldLanguage[] | null = null;
/** Türkçe başta, ardından Türkçe ada göre sıralı yanıt dilleri. */
export function worldLanguages(): WorldLanguage[] {
  cached ??= names();
  return cached;
}

export const WORLD_LANGUAGE_CODES: readonly string[] = CODES;

export function worldLanguageLabel(code: string) {
  return worldLanguages().find((language) => language.code === code)?.label ?? code;
}
