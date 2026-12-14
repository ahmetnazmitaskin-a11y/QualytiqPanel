import { AsYouType, getCountries, getCountryCallingCode, parsePhoneNumberFromString, type CountryCode } from "libphonenumber-js/min";

/* Tüm ülkeler: ISO kodu, Türkçe ad (Intl.DisplayNames) ve telefon kodu. Bayraklar public/flags/{KOD}.svg. */

export type Country = { code: CountryCode; name: string; dial: string };

let cache: Country[] | null = null;

export function getCountryList(): Country[] {
  if (cache) return cache;
  const names = new Intl.DisplayNames(["tr"], { type: "region" });
  const collator = new Intl.Collator("tr");
  cache = getCountries()
    .map((code) => ({ code, name: names.of(code) ?? code, dial: `+${getCountryCallingCode(code)}` }))
    .sort((a, b) => collator.compare(a.name, b.name));
  return cache;
}

export function getCountry(code: string): Country | undefined {
  return getCountryList().find((country) => country.code === code);
}

export const flagSrc = (code: string) => `/flags/${code}.svg`;

/** Ulusal numarayı yazarken ülke biçimine göre biçimlendirir (ör. 532 111 22 33). */
export function formatNational(value: string, country: CountryCode) {
  const digits = value.replace(/[^\d]/g, "");
  return digits ? new AsYouType(country).input(digits) : "";
}

/** Numara bu ülke için olası uzunluktaysa uluslararası biçimi (+90 532 …) döner. */
export function toInternational(value: string, country: CountryCode): string | null {
  const parsed = parsePhoneNumberFromString(value, country);
  return parsed && parsed.isPossible() ? parsed.formatInternational() : null;
}
