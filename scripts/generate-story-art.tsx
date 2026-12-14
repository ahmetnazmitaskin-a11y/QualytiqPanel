/* Hikâye/mega menü kart görsellerini `public/site/art/<tür>.svg` dosyalarına yazar: npx tsx scripts/generate-story-art.tsx */
import { mkdirSync, writeFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { StoryArtScene } from "../app/components/site/art-scenes";
import type { ArtKind } from "../lib/site/content";

const KINDS: ArtKind[] = ["ribbon", "terrain", "dots", "rings", "wave", "bars"];
mkdirSync("public/site/art", { recursive: true });
for (const kind of KINDS) {
  const markup = renderToStaticMarkup(<StoryArtScene kind={kind} />)
    .replace("<svg ", '<svg xmlns="http://www.w3.org/2000/svg" ')
    .replace(/ aria-hidden="true"| focusable="false"/g, "");
  writeFileSync(`public/site/art/${kind}.svg`, markup);
  console.log(kind, markup.length);
}
