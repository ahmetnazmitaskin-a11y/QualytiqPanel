import { serializeLd } from "@/lib/site/structured-data";

/** Sayfaya schema.org JSON-LD bloğu ekler (sunucu bileşeni; istemciye JS göndermez). */
export function JsonLd({ nodes }: { nodes: Record<string, unknown>[] }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeLd(nodes) }} />;
}
