import { PlaySvg } from "./art-play";
import styles from "./reply-mark.module.css";

/** Sektörler: dört sektör kutusu sırayla gelir, biri hassas konu işareti taşır, onay gelir. */
export function SectorMark() {
  const tiles = [[84, 76], [208, 76], [84, 188], [208, 188]];
  return (
    <PlaySvg className={styles.mark} w={400} h={360}>
      <rect className={styles.bubble} x="52" y="44" width="296" height="272" rx="44" />
      <g className={styles.rows}>
        {tiles.map(([x, y], index) => (
          <g key={`${x}-${y}`} style={{ animationDelay: `${index * 0.3}s` }}>
            <rect x={x} y={y} width="108" height="96" rx="18" />
            <rect x={x + 18} y={y + 18} width="26" height="26" rx="8" data-chip="" />
            <rect x={x + 18} y={y + 60} width={index % 2 ? 54 : 70} height="10" rx="5" data-line="" />
          </g>
        ))}
      </g>
      <circle className={styles.flag} cx="300" cy="96" r="8" />
      <g className={styles.check}>
        <circle cx="318" cy="282" r="38" />
        <path d="M300 282l12 12 24-26" />
      </g>
    </PlaySvg>
  );
}
