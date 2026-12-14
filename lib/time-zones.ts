/* Saat dilimleri — tek kaynak (Hesabım › Dil ve bölge, Şirket ayarları › Dil ve bölge).
   Desteklenen dillerin başlıca pazarları; her etiket güncel UTC farkını taşır (yaz saati dahil, Intl ile hesaplanır). */

const ZONES = [
  { value: "Europe/Istanbul", city: "İstanbul" },
  { value: "Europe/London", city: "Londra" },
  { value: "Europe/Berlin", city: "Berlin" },
  { value: "Europe/Paris", city: "Paris" },
  { value: "Europe/Madrid", city: "Madrid" },
  { value: "Europe/Rome", city: "Roma" },
  { value: "Europe/Amsterdam", city: "Amsterdam" },
  { value: "Europe/Moscow", city: "Moskova" },
  { value: "Asia/Riyadh", city: "Riyad" },
  { value: "Asia/Tokyo", city: "Tokyo" },
  { value: "Asia/Seoul", city: "Seul" },
  { value: "America/Sao_Paulo", city: "São Paulo" },
] as const;

/** "UTC+3", "UTC+5:30", "UTC" biçiminde güncel fark. */
export function utcOffsetLabel(timeZone: string, at = new Date()) {
  try {
    const part = new Intl.DateTimeFormat("en-US", { timeZone, timeZoneName: "shortOffset" }).formatToParts(at).find((item) => item.type === "timeZoneName")?.value ?? "GMT";
    return part.replace("GMT", "UTC");
  } catch {
    return "UTC";
  }
}

export const TIME_ZONES = ZONES.map((zone) => ({ value: zone.value, label: `${zone.city} (${utcOffsetLabel(zone.value)})` }));
