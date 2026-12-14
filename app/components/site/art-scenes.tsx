import { useId } from "react";
import type { ArtKind } from "@/lib/site/content";

/*
 * Kart görsellerinin kaynağı (yalnız `scripts/generate-story-art.tsx` kullanır; çıktı `public/site/art/*.svg`). Kart görselleri: koyu kartın üstünde kodla çizilen soyut sahneler (dalgalı tel yüzey, ışıklı nokta düzlemi, kurdele, yörünge
 * halkaları). Fotoğraf yerine geçen dekoratif görsellerdir; ekran okuyucudan gizlenir. Deterministik SVG'dir: sunucu ve tarayıcı
 * aynı çıktıyı üretir, sürekli hareket yoktur (kart üzerine gelince yalnız ölçek). Renkler palette.css'in koyu tema ton
 * mürekkepleridir (violet/ocean/teal/rose/amber).
 */

const W = 900;
const H = 600;
const r1 = (value: number) => Math.round(value * 10) / 10;

/** Elmas biçimli eğik düzlem izdüşümü: x, z ∈ [-1, 1], y yükseklik. */
function project(x: number, z: number, y = 0, spread = 330, depth = 95, lift = 120) {
  const xr = (x - z) * Math.SQRT1_2;
  const zr = (x + z) * Math.SQRT1_2;
  return [r1(W / 2 + xr * spread), r1(H / 2 + zr * depth - y * lift)] as const;
}

const gauss = (x: number, z: number, cx: number, cz: number, s: number) => Math.exp(-((x - cx) ** 2 + (z - cz) ** 2) / (2 * s * s));
const height = (x: number, z: number) =>
  0.62 * gauss(x, z, 0.12, -0.42, 0.16) + 0.34 * gauss(x, z, -0.5, 0.28, 0.22) + 0.3 * gauss(x, z, 0.58, 0.42, 0.2) + 0.06 * Math.sin(4 * x) * Math.cos(3 * z);

/* ------------------------------------------------------------------ Sahneler */

const TERRAIN = (() => {
  const n = 26;
  const point = (i: number, j: number) => { const x = -1 + (2 * i) / (n - 1); const z = -1 + (2 * j) / (n - 1); return project(x, z, height(x, z)); };
  const lines: string[] = [];
  for (let i = 0; i < n; i += 1) {
    lines.push(Array.from({ length: n }, (_, j) => { const [x, y] = point(i, j); return `${j ? "L" : "M"}${x} ${y}`; }).join(""));
    lines.push(Array.from({ length: n }, (_, j) => { const [x, y] = point(j, i); return `${j ? "L" : "M"}${x} ${y}`; }).join(""));
  }
  let dots = "";
  for (let i = 0; i < n; i += 1) for (let j = 0; j < n; j += 1) { const [x, y] = point(i, j); dots += `M${x} ${y}h0`; }
  return { lines, dots };
})();

const DOTS = (() => {
  const n = 34;
  const bands = ["", "", ""];
  for (let i = 0; i < n; i += 1) {
    for (let j = 0; j < n; j += 1) {
      const x = -1 + (2 * i) / (n - 1);
      const z = -1 + (2 * j) / (n - 1);
      const glow = gauss(x, z, 0.05, 0.1, 0.42) + 0.25 * Math.sin(3 * x + 2 * z) ** 2;
      const [px, py] = project(x, z, 0, 360, 110);
      bands[glow > 0.75 ? 2 : glow > 0.35 ? 1 : 0] += `M${px} ${py}h0`;
    }
  }
  return bands;
})();

const RIBBON = Array.from({ length: 30 }, (_, k) => {
  const t = k / 29 - 0.5;
  return `M70 ${r1(300 + t * 6)}C${r1(300)} ${r1(300 + t * 250)} ${r1(560)} ${r1(286 - t * 280)} 830 ${r1(288 - t * 4)}`;
});

const RINGS = Array.from({ length: 13 }, (_, k) => ({ rx: 40 + k * 30, opacity: r1(0.95 - k * 0.06) }));

/** Üst üste dalgalar: ortada yükselen, kenarlarda sönen sinüs katmanları. */
const WAVES = Array.from({ length: 22 }, (_, k) => {
  const points = Array.from({ length: 46 }, (_, i) => {
    const x = 40 + i * 18.2;
    const envelope = Math.exp(-(((x - 450) / 290) ** 2));
    return `${i ? "L" : "M"}${r1(x)} ${r1(196 + k * 10 + 70 * envelope * Math.sin(x * 0.011 + k * 0.32))}`;
  });
  return { d: points.join(""), opacity: r1(0.25 + (k / 21) * 0.7) };
});

/** Eş ölçülü sütun grafiği: arkadan öne çizilen prizmalar (üst, sol, sağ yüz). */
const BARS = (() => {
  const heights = [[0.35, 0.5, 0.42, 0.62], [0.48, 0.66, 0.58, 0.8], [0.4, 0.72, 0.9, 0.7], [0.55, 0.62, 0.84, 1]];
  const cell = 0.36;
  const bars: { top: string; left: string; right: string; depth: number }[] = [];
  heights.forEach((row, i) => row.forEach((h, j) => {
    const x = -0.72 + j * cell;
    const z = -0.72 + i * cell;
    const s = cell * 0.62;
    const lift = h * 1.9;
    const p = (dx: number, dz: number, y: number) => project(x + dx, z + dz, y, 300, 120, 120).join(" ");
    bars.push({
      depth: i + j,
      top: `M${p(0, 0, lift)}L${p(s, 0, lift)}L${p(s, s, lift)}L${p(0, s, lift)}Z`,
      left: `M${p(0, s, lift)}L${p(s, s, lift)}L${p(s, s, 0)}L${p(0, s, 0)}Z`,
      right: `M${p(s, 0, lift)}L${p(s, s, lift)}L${p(s, s, 0)}L${p(s, 0, 0)}Z`,
    });
  }));
  return bars.sort((a, b) => a.depth - b.depth);
})();

/* ---------------------------------------------------------------- Bileşen */

/** Kart görseli; `className` kapsayıcıya verilir (boyutu kart belirler). */
export function StoryArtScene({ kind, className }: { kind: ArtKind; className?: string }) {
  const id = useId().replace(/:/g, "");
  return (
    <svg className={className} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
      <defs>
        <radialGradient id={`${id}-fade`} cx="50%" cy="52%" r="50%">
          <stop offset="0.55" stopColor="#fff" />
          <stop offset="1" stopColor="#000" />
        </radialGradient>
        <mask id={`${id}-mask`}><rect width={W} height={H} fill={`url(#${id}-fade)`} /></mask>
      </defs>
      {kind === "terrain" ? (
        <g mask={`url(#${id}-mask)`}>
          <defs>
            <linearGradient id={`${id}-tg`} x1="0" y1="180" x2="0" y2="420" gradientUnits="userSpaceOnUse">
              <stop offset="0" stopColor="#c9f0a9" />
              <stop offset="0.45" stopColor="#8fd3c9" />
              <stop offset="1" stopColor="#4ea3ea" />
            </linearGradient>
          </defs>
          <g fill="none" stroke={`url(#${id}-tg)`} strokeWidth="1" strokeOpacity="0.8">{TERRAIN.lines.map((d, index) => <path key={index} d={d} />)}</g>
          <path d={TERRAIN.dots} stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeOpacity="0.85" />
        </g>
      ) : null}
      {kind === "dots" ? (
        <g mask={`url(#${id}-mask)`}>
          <defs>
            <radialGradient id={`${id}-glow`} cx="450" cy="320" r="300" gradientUnits="userSpaceOnUse" gradientTransform="matrix(1 0 0 0.34 0 211)">
              <stop offset="0" stopColor="#e9d8ff" stopOpacity="0.85" />
              <stop offset="0.35" stopColor="#5a8de0" stopOpacity="0.75" />
              <stop offset="1" stopColor="#2f5c9c" stopOpacity="0" />
            </radialGradient>
          </defs>
          <ellipse cx="450" cy="320" rx="330" ry="112" fill={`url(#${id}-glow)`} />
          <path d={DOTS[0]} stroke="#9cc2ef" strokeOpacity="0.28" strokeWidth="4" strokeLinecap="square" />
          <path d={DOTS[1]} stroke="#dfe9fb" strokeOpacity="0.6" strokeWidth="4" strokeLinecap="square" />
          <path d={DOTS[2]} stroke="#fff" strokeOpacity="0.95" strokeWidth="4.5" strokeLinecap="square" />
        </g>
      ) : null}
      {kind === "ribbon" ? (
        <g>
          <defs>
            <linearGradient id={`${id}-rg`} x1="70" y1="0" x2="830" y2="0" gradientUnits="userSpaceOnUse">
              <stop offset="0" stopColor="#eba6c2" />
              <stop offset="0.32" stopColor="#5a5dc4" />
              <stop offset="0.66" stopColor="#d9546f" />
              <stop offset="1" stopColor="#f2c14e" />
            </linearGradient>
            <filter id={`${id}-blur`} x="-10%" y="-40%" width="120%" height="180%"><feGaussianBlur stdDeviation="9" /></filter>
          </defs>
          <g fill="none" stroke={`url(#${id}-rg)`} strokeWidth="5" opacity="0.55" filter={`url(#${id}-blur)`}>{RIBBON.filter((_, index) => index % 4 === 0).map((d) => <path key={d} d={d} />)}</g>
          <g fill="none" stroke={`url(#${id}-rg)`} strokeWidth="1.4">{RIBBON.map((d) => <path key={d} d={d} />)}</g>
        </g>
      ) : null}
      {kind === "rings" ? (
        <g mask={`url(#${id}-mask)`}>
          <defs>
            <linearGradient id={`${id}-og`} x1="60" y1="0" x2="840" y2="0" gradientUnits="userSpaceOnUse">
              <stop offset="0" stopColor="#8fd3c9" />
              <stop offset="0.5" stopColor="#b4b6f0" />
              <stop offset="1" stopColor="#eba6c2" />
            </linearGradient>
          </defs>
          <g fill="none" stroke={`url(#${id}-og)`} strokeWidth="1.3">
            {RINGS.map((ring) => <ellipse key={ring.rx} cx="450" cy="310" rx={ring.rx} ry={r1(ring.rx * 0.3)} opacity={ring.opacity} />)}
          </g>
          <path d="M130 410C250 404 300 352 390 346S540 300 610 256 730 196 790 170" fill="none" stroke="#e7b87f" strokeWidth="3" strokeLinecap="round" />
          {[[390, 346], [610, 256], [790, 170]].map(([cx, cy]) => <circle key={cx} cx={cx} cy={cy} r="7" fill="#121230" stroke="#e7b87f" strokeWidth="3" />)}
        </g>
      ) : null}
      {kind === "wave" ? (
        <g>
          <defs>
            <linearGradient id={`${id}-wg`} x1="40" y1="0" x2="860" y2="0" gradientUnits="userSpaceOnUse">
              <stop offset="0" stopColor="#4ea3ea" stopOpacity="0" />
              <stop offset="0.3" stopColor="#9cc2ef" />
              <stop offset="0.6" stopColor="#b4b6f0" />
              <stop offset="1" stopColor="#8fd3c9" stopOpacity="0" />
            </linearGradient>
          </defs>
          <g fill="none" stroke={`url(#${id}-wg)`} strokeWidth="1.3">{WAVES.map((wave) => <path key={wave.d.slice(0, 24)} d={wave.d} opacity={wave.opacity} />)}</g>
        </g>
      ) : null}
      {kind === "bars" ? (
        <g mask={`url(#${id}-mask)`} strokeLinejoin="round">
          {BARS.map((bar) => (
            <g key={bar.top}>
              <path d={bar.left} fill="#2f3f86" />
              <path d={bar.right} fill="#3b4fa8" />
              <path d={bar.top} fill="#9ea0e5" stroke="#c4c5f0" strokeWidth="1" />
            </g>
          ))}
        </g>
      ) : null}
    </svg>
  );
}
