import type { ArtKind } from "@/lib/site/content";

/*
 * Kart görseli: `art-scenes.tsx`teki deterministik SVG sahnelerin önceden üretilmiş dosyası (`public/site/art/<tür>.svg`).
 * Satır içi SVG yerine dosya kullanılır: sahneler binlerce yol içerir ve hikâye şeridi her kartı üç kez çizer; dosya bir kez
 * indirilir ve önbelleğe girer. Sahne değişirse `npx tsx scripts/generate-story-art.tsx` ile yeniden üretin.
 */
export function StoryArt({ kind, className }: { kind: ArtKind; className?: string }) {
  // eslint-disable-next-line @next/next/no-img-element -- statik, dekoratif SVG; optimizasyon gerekmez
  return <img className={className} src={`/site/art/${kind}.svg`} alt="" aria-hidden="true" width={900} height={600} loading="lazy" decoding="async" draggable={false} />;
}
