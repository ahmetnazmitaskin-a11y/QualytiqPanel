import { SectorTile } from "./sector-tile";
import type { Tone } from "@/lib/site/businesses";

/*
 * İşletme kartı: Tüm işletmeler dizini ve "Benzer işletmeler" ana sayfadaki sektör kartının (SectorTile) aynısını kullanır;
 * fotoğraf işletmeye özeldir (CC0, public/site/businesses/{slug}.webp; temsilî). Veri dosyasından yalnız tip alır; istemci
 * dizini 50 işletmenin tam içeriğini paketlemez.
 */

/** Grup tonunun açık yüzey karşılığı (ikon karosu, rozet). `ai` gradyanı açık yüzeyde mor tonuna düşer. */
export const softTone = (tone: Tone) => (tone === "ai" ? "violet" : tone);

export type BusinessCardData = { slug: string; name: string; short: string; icon: string; tone: Tone };

export function BusinessCard({ item, priority = false }: { item: BusinessCardData; priority?: boolean }) {
  return <SectorTile href={`/sektorler/${item.slug}`} image={`/site/businesses/${item.slug}.webp`} title={item.name} text={item.short} width={720} height={450} priority={priority} />;
}
