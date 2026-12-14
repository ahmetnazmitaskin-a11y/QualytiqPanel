import type { CSSProperties, ReactNode } from "react";
import { PlaySvg } from "./art-play";
import s from "./illustrations.module.css";

/*
 * Qualytiq sayfa çizimleri (2026-12-05): internet fotoğrafı yerine kodla çizilen, animasyonlu düz vektör sahneler.
 * Geniş sahne 1200 × 500 (ortalı hero), hero çerçevesi 600 × 500 (bölünmüş hero), koyu kart 700 × 600 (InkFeature).
 * Hepsi dekoratiftir (aria-hidden); anlattıkları sayfa metninde yazılıdır. Logo, gerçek marka veya metin içermez.
 */

type Tone = "violet" | "teal" | "amber" | "rose" | "ocean" | "slate" | "green" | "coral";
const TONE: Record<Tone, string> = { violet: "#6b6ed8", teal: "#3fbfa6", amber: "#f2b84b", rose: "#f0708a", ocean: "#4a8fe0", slate: "#7a8299", green: "#4caf7a", coral: "#f08a60" };

/** Ortak döngüdeki gecikme. */
const d = (sec: number) => ({ "--d": `${sec}s` }) as CSSProperties;

function Svg({ w, h, children }: { w: number; h: number; children: ReactNode }) {
  return <PlaySvg w={w} h={h}>{children}</PlaySvg>;
}

function starPoints(cx: number, cy: number, r: number) {
  return Array.from({ length: 10 }, (_, i) => {
    const angle = (-90 + i * 36) * (Math.PI / 180);
    const radius = i % 2 ? r * 0.45 : r;
    return `${(cx + radius * Math.cos(angle)).toFixed(1)},${(cy + radius * Math.sin(angle)).toFixed(1)}`;
  }).join(" ");
}

function Stars({ x, y, n = 5, size = 7 }: { x: number; y: number; n?: number; size?: number }) {
  return <g>{Array.from({ length: 5 }, (_, i) => <polygon key={i} points={starPoints(x + i * size * 2.3, y, size)} className={i < n ? s.amber : s.bar} />)}</g>;
}

function Bars({ x, y, widths, gap = 14, h = 8, delay = 0, step = 0.15, tone = s.bar, animate = true }: { x: number; y: number; widths: number[]; gap?: number; h?: number; delay?: number; step?: number; tone?: string; animate?: boolean }) {
  return <g>{widths.map((w, i) => <rect key={i} className={`${animate ? s.write : ""} ${tone}`} x={x} y={y + i * gap} width={w} height={h} rx={h / 2} style={animate ? d(delay + i * step) : undefined} />)}</g>;
}

function Check({ cx, cy, r = 18, delay = 0, ring }: { cx: number; cy: number; r?: number; delay?: number; ring?: string }) {
  return (
    <g className={s.pop} style={d(delay)}>
      <circle className={s.teal} cx={cx} cy={cy} r={r} stroke={ring} strokeWidth={ring ? r * 0.22 : 0} />
      <path className={s.checkPath} d={`M${cx - r * 0.42} ${cy + r * 0.02}l${r * 0.3} ${r * 0.3} ${r * 0.56} -${r * 0.6}`} strokeWidth={r * 0.2} />
    </g>
  );
}

function Cross({ cx, cy, r = 13 }: { cx: number; cy: number; r?: number }) {
  return (
    <g>
      <circle className={s.rose} cx={cx} cy={cy} r={r} />
      <path className={s.whiteStroke} d={`M${cx - r * 0.35} ${cy - r * 0.35}l${r * 0.7} ${r * 0.7}M${cx + r * 0.35} ${cy - r * 0.35}l-${r * 0.7} ${r * 0.7}`} strokeWidth={r * 0.2} />
    </g>
  );
}

function Review({ x, y, w = 230, h = 74, tone, stars = 5, delay = 0, flag = false, motion = s.slide }: { x: number; y: number; w?: number; h?: number; tone: Tone; stars?: number; delay?: number; flag?: boolean; motion?: string }) {
  return (
    <g className={motion} style={d(delay)}>
      <rect className={s.card} x={x} y={y} width={w} height={h} rx={16} />
      <circle cx={x + 22} cy={y + 22} r={9} fill={TONE[tone]} />
      <Stars x={x + 44} y={y + 22} n={stars} size={6} />
      <Bars x={x + 16} y={y + 42} widths={[w - 40, w - 96]} gap={13} h={7} animate={false} />
      {flag ? <circle className={s.rose} cx={x + w - 20} cy={y + 20} r={7} /> : null}
    </g>
  );
}

/** Sohbet balonu (kuyruk sol alt ya da sağ alt). */
function Bubble({ x, y, w, h, r = 22, tail = "left", className }: { x: number; y: number; w: number; h: number; r?: number; tail?: "left" | "right" | "none"; className: string }) {
  const tailPath = tail === "left" ? `M${x + 34} ${y + h - 2}l-10 24 32-24Z` : tail === "right" ? `M${x + w - 34} ${y + h - 2}l10 24 -32-24Z` : "";
  return <g className={className}><rect x={x} y={y} width={w} height={h} rx={r} />{tailPath ? <path d={tailPath} /> : null}</g>;
}

function Cursor({ x, y, delay }: { x: number; y: number; delay: number }) {
  return (
    <g className={s.cursor} style={d(delay)}>
      <path d={`M${x} ${y}l0 34 9-8 7 15 7-3-7-15 12-1Z`} className={s.white} stroke="#1d1d40" strokeWidth="2.5" strokeLinejoin="round" />
    </g>
  );
}

/** Yolda ilerleyen nokta (CSS offset-path). Hareketi azaltta görünmez. */
function Traveler({ path, tone, delay }: { path: string; tone: string; delay: number }) {
  return <circle className={s.travel} r={7} fill={tone} style={{ ...d(delay), offsetPath: `path('${path}')` }} />;
}

/* ================================================================ Geniş sahneler (1200 × 500) */

/** Özellikler: yorumlar tek çalışma alanına akar → Qualytiq AI taslağı yazar → ekip onaylar → analiz çıkar. */
export function FeaturesScene() {
  const reviews: { tone: Tone; stars: number; flag?: boolean }[] = [{ tone: "violet", stars: 5 }, { tone: "teal", stars: 4 }, { tone: "amber", stars: 3 }, { tone: "rose", stars: 1, flag: true }];
  const rows = [100, 160, 220, 280];
  return (
    <Svg w={1200} h={500}>
      {reviews.map((review, i) => <Review key={i} x={30} y={56 + i * 92} tone={review.tone} stars={review.stars} flag={review.flag} delay={i * 0.25} />)}
      {reviews.map((_, i) => {
        const a = 93 + i * 92;
        const b = rows[3 - i] + 24;
        return <path key={i} className={s.line + " " + s.draw} pathLength={1} d={`M262 ${a}C300 ${a} 360 ${b} 404 ${b}`} style={d(0.35 + i * 0.25)} />;
      })}
      {/* Çalışma alanı penceresi */}
      <g className={s.in} style={d(0.1)}>
        <rect className={s.card} x={330} y={36} width={540} height={428} rx={26} />
        <circle className={s.bar} cx={358} cy={60} r={6} /><circle className={s.bar} cx={378} cy={60} r={6} /><circle className={s.bar} cx={398} cy={60} r={6} />
        <rect className={s.vPale} x={440} y={52} width={220} height={16} rx={8} />
        <rect className={s.vPale} x={346} y={90} width={44} height={356} rx={14} />
        {[110, 150, 190, 230].map((y, i) => <rect key={y} className={i === 0 ? s.v2 : s.white} x={356} y={y} width={24} height={24} rx={8} />)}
        <path className={s.grid} d="M330 80H870" />
      </g>
      {rows.map((y, i) => (
        <g key={y} className={s.in} style={d(1.1 + i * 0.15)}>
          <rect className={i === 0 ? s.cardActive : s.card} x={404} y={y} width={204} height={48} rx={14} />
          <circle cx={426} cy={y + 24} r={8} fill={TONE[reviews[3 - i].tone]} />
          <Bars x={442} y={y + 15} widths={[120, 84]} gap={12} h={7} animate={false} />
          {i === 0 ? <circle className={s.rose} cx={590} cy={y + 16} r={6} /> : null}
        </g>
      ))}
      <g className={s.in} style={d(1.7)}><Bars x={404} y={360} widths={[204, 160, 186]} gap={22} h={10} animate={false} tone={s.vPale} /></g>
      {/* Qualytiq AI taslağı */}
      <g className={s.pop} style={d(1.6)}>
        <Bubble x={628} y={100} w={222} h={156} className={s.v} />
        <circle className={s.whiteSoft} cx={654} cy={126} r={9} />
        <rect className={s.whiteSoft} x={672} y={121} width={70} height={10} rx={5} />
      </g>
      <Bars x={648} y={152} widths={[176, 156, 112]} gap={24} h={10} delay={2.1} step={0.3} tone={s.white} />
      <Check cx={836} cy={252} r={22} delay={3.2} ring="#fff" />
      <g className={s.in} style={d(3.5)}>
        <rect className={s.teal} x={628} y={292} width={120} height={40} rx={13} />
        <path className={s.checkPath} d="M650 312l7 7 13-14" strokeWidth={4} />
        <rect className={s.tealInk} x={680} y={308} width={52} height={8} rx={4} />
        <rect className={s.card} x={758} y={292} width={92} height={40} rx={13} />
        <rect className={s.bar} x={778} y={308} width={52} height={8} rx={4} />
      </g>
      <Cursor x={700} y={318} delay={3.9} />
      {/* Analiz */}
      <g className={s.in} style={d(4.2)}>
        <rect className={s.card} x={904} y={96} width={270} height={300} rx={22} />
        <rect className={s.barStrong} x={926} y={122} width={96} height={10} rx={5} />
        <rect className={s.ink} x={926} y={146} width={70} height={18} rx={6} />
        <rect className={s.teal} x={1004} y={148} width={46} height={14} rx={7} />
        <path className={s.grid} d="M926 340H1152M926 290H1152M926 240H1152" />
      </g>
      {[60, 90, 74, 120, 104, 150].map((h, i) => <rect key={i} className={`${s.grow} ${i === 5 ? s.v : s.v2}`} x={934 + i * 36} y={340 - h} width={20} height={h} rx={6} opacity={i === 5 ? 1 : 0.55} style={d(4.6 + i * 0.1)} />)}
      <path className={`${s.line} ${s.lineTeal} ${s.draw}`} pathLength={1} d="M944 268L980 248 1016 256 1052 214 1088 222 1124 182" strokeWidth={4} style={d(5.3)} />
    </Svg>
  );
}

function PlatformGlyph({ kind, cx, cy }: { kind: number; cx: number; cy: number }) {
  switch (kind) {
    case 0: return <g><path d={`M${cx} ${cy - 20}a15 15 0 0 1 15 15c0 11-15 25-15 25s-15-14-15-25a15 15 0 0 1 15-15Z`} fill={TONE.violet} /><circle className={s.white} cx={cx} cy={cy - 5} r={5.5} /></g>;
    case 1: return <polygon points={starPoints(cx, cy, 20)} fill={TONE.teal} />;
    case 2: return <g><circle cx={cx - 10} cy={cy} r={9} fill="none" stroke={TONE.green} strokeWidth={5} /><circle cx={cx + 10} cy={cy} r={9} fill="none" stroke={TONE.green} strokeWidth={5} /><circle cx={cx - 10} cy={cy} r={3} fill={TONE.green} /><circle cx={cx + 10} cy={cy} r={3} fill={TONE.green} /></g>;
    case 3: return <g fill={TONE.ocean}><rect x={cx - 20} y={cy - 2} width={40} height={14} rx={4} /><rect x={cx - 20} y={cy - 14} width={14} height={10} rx={4} /><rect x={cx - 22} y={cy + 8} width={5} height={10} rx={2} /><rect x={cx + 17} y={cy + 8} width={5} height={10} rx={2} /></g>;
    case 4: return <path d={`M${cx - 18} ${cy - 2}L${cx} ${cy - 18}L${cx + 18} ${cy - 2}V${cy + 16}H${cx + 5}V${cy + 4}H${cx - 5}V${cy + 16}H${cx - 18}Z`} fill={TONE.rose} />;
    case 5: return <g><rect x={cx - 17} y={cy - 8} width={34} height={28} rx={7} fill={TONE.amber} /><path d={`M${cx - 8} ${cy - 8}v-4a8 8 0 0 1 16 0v4`} fill="none" stroke={TONE.amber} strokeWidth={4} /></g>;
    default: return <g><rect x={cx - 19} y={cy - 16} width={38} height={30} rx={7} fill={TONE.coral} /><path d={`M${cx - 10} ${cy + 20}q10 8 20 0`} fill="none" stroke={TONE.coral} strokeWidth={4} strokeLinecap="round" /></g>;
  }
}

/** Entegrasyonlar: yedi platform tek kuyruğa bağlanır; çizgi rengi yayın yolunu söyler. */
export function IntegrationScene() {
  const kinds: { line: string; badge: "direct" | "moderated" | "manual" | "request" }[] = [
    { line: s.lineTeal, badge: "direct" }, { line: s.lineTeal, badge: "direct" }, { line: s.lineSlate, badge: "manual" },
    { line: s.lineAmber, badge: "moderated" }, { line: s.lineAmber, badge: "moderated" }, { line: "", badge: "request" }, { line: "", badge: "request" },
  ];
  return (
    <Svg w={1200} h={500}>
      {kinds.map((kind, i) => {
        const cx = 150 + i * 150;
        const tx = 440 + i * 53;
        const path = `M${cx} 132C${cx} 220 ${tx} 210 ${tx} 300`;
        return (
          <g key={i}>
            {kind.badge === "request" ? <path className={`${s.dashed} ${s.in}`} d={path} style={d(0.9 + i * 0.1)} /> : <path className={`${s.line} ${kind.line} ${s.draw}`} pathLength={1} d={path} style={d(0.9 + i * 0.1)} />}
            {kind.badge !== "request" ? <Traveler path={path} tone={kind.line === s.lineTeal ? TONE.teal : kind.line === s.lineAmber ? TONE.amber : TONE.slate} delay={2.4 + i * 0.25} /> : null}
          </g>
        );
      })}
      {kinds.map((kind, i) => {
        const cx = 150 + i * 150;
        return (
          <g key={i}>
            <g className={s.pop} style={d(i * 0.12)}>
              <rect className={s.card} x={cx - 40} y={52} width={80} height={80} rx={22} />
              <PlatformGlyph kind={i} cx={cx} cy={92} />
            </g>
            <g className={s.pop} style={d(1.6 + i * 0.1)}>
              {kind.badge === "direct" ? <><circle className={s.teal} cx={cx} cy={172} r={14} /><path className={s.checkPath} d={`M${cx} ${178}v-12m-5 5l5-5 5 5`} strokeWidth={3} /></> : null}
              {kind.badge === "moderated" ? <><circle className={s.amber} cx={cx} cy={172} r={14} /><path className={s.inkStroke} d={`M${cx} 165v7l5 3`} strokeWidth={2.5} /></> : null}
              {kind.badge === "manual" ? <><circle className={s.card} cx={cx} cy={172} r={14} /><rect x={cx - 6} y={164} width={12} height={16} rx={3} fill="none" stroke="#7a8299" strokeWidth={2.5} /></> : null}
              {kind.badge === "request" ? <><circle className={s.card} cx={cx} cy={172} r={14} strokeDasharray="4 4" /><path className={s.inkStroke} d={`M${cx - 5} 172h10M${cx} 167v10`} strokeWidth={2.5} /></> : null}
            </g>
          </g>
        );
      })}
      <g className={s.in} style={d(1.3)}>
        <rect className={s.card} x={380} y={300} width={440} height={176} rx={24} />
        <rect className={s.barStrong} x={404} y={322} width={120} height={10} rx={5} />
        <rect className={s.vPale} x={736} y={318} width={60} height={18} rx={9} />
      </g>
      {[350, 392, 434].map((y, i) => (
        <g key={y} className={s.in} style={d(3 + i * 0.3)}>
          <rect className={s.vPale} x={404} y={y} width={392} height={32} rx={10} />
          <circle cx={424} cy={y + 16} r={7} fill={[TONE.violet, TONE.teal, TONE.ocean][i]} />
          <rect className={s.barStrong} x={440} y={y + 12} width={[150, 110, 170][i]} height={8} rx={4} />
          <rect className={s.white} x={724} y={y + 9} width={58} height={14} rx={7} />
        </g>
      ))}
    </Svg>
  );
}


/**
 * Yanıt standardı girişi (600 × 520, çizgili kâğıt yaprağın üstünde): solda bölüm dizini, üstte gelen yorum. Kurallar sırayla
 * denetlenir (onay işaretleri), riskli kural kırmızı yanar, kilit düşer; karar insan onayına gider.
 */
export function StandardScene() {
  const widths = [250, 210, 270, 230, 190, 250];
  return (
    <Svg w={600} h={520}>
      {Array.from({ length: 9 }, (_, i) => (
        <rect key={i} className={`${i === 4 ? s.v2 : s.vPale} ${s.pop}`} x={8} y={36 + i * 52} width={30} height={36} rx={9} style={d(i * 0.05)} />
      ))}
      <Review x={92} y={20} w={330} h={80} tone="rose" stars={1} delay={0.3} flag />
      <path className={`${s.dashed} ${s.in}`} d="M440 60C500 60 520 110 520 150" style={d(0.8)} />
      <g className={s.in} style={d(0.6)}>
        <rect className={s.card} x={92} y={128} width={480} height={290} rx={22} />
        <rect className={s.v2} x={114} y={148} width={30} height={30} rx={9} />
        <rect className={s.barStrong} x={156} y={152} width={170} height={10} rx={5} />
        <rect className={s.bar} x={156} y={168} width={110} height={7} rx={3.5} />
        <path className={s.grid} d="M112 194H552" />
      </g>
      {widths.map((w, i) => {
        const y = 222 + i * 32;
        const risk = i === 3;
        const at = 1.3 + i * 0.28;
        return (
          <g key={i}>
            {risk ? <rect className={`${s.rosePale} ${s.fill}`} x={104} y={y - 14} width={456} height={28} rx={10} style={d(at)} /> : null}
            <rect className={`${risk ? s.rose : s.vPale} ${s.pop}`} x={116} y={y - 9} width={36} height={18} rx={9} style={d(0.9 + i * 0.06)} />
            <rect className={`${risk ? s.rosePale : s.bar} ${s.write}`} x={164} y={y - 4} width={w} height={8} rx={4} style={d(0.95 + i * 0.06)} />
            <g className={s.pop} style={d(at)}>{risk ? <Cross cx={536} cy={y} r={11} /> : <Check cx={536} cy={y} r={11} />}</g>
          </g>
        );
      })}
      <g className={s.rise} style={d(3.2)}>
        <rect className={s.cardActive} x={92} y={436} width={480} height={68} rx={20} />
        <g>
          <circle className={s.rose} cx={130} cy={470} r={20} />
          <rect className={s.white} x={121} y={468} width={18} height={13} rx={3} />
          <path className={s.whiteStroke} d="M124 468v-4a6 6 0 0 1 12 0v4" strokeWidth={3} />
        </g>
        <rect className={s.barStrong} x={164} y={458} width={180} height={10} rx={5} />
        <rect className={s.bar} x={164} y={476} width={120} height={8} rx={4} />
        <circle className={s.skin} cx={490} cy={470} r={18} />
        <circle className={s.v} cx={490} cy={464} r={7} />
        <path className={s.v} d="M477 482a13 11 0 0 1 26 0Z" />
      </g>
      <Check cx={530} cy={470} r={16} delay={3.7} ring="#fff" />
    </Svg>
  );
}

function Person({ cx, top, body, tone = s.v }: { cx: number; top: number; body: number; tone?: string }) {
  return (
    <g>
      <rect className={tone} x={cx - body / 2} y={top + 80} width={body} height={150} rx={body / 2.2} />
      <circle className={s.skin} cx={cx} cy={top + 40} r={36} />
      <path className={s.ink} d={`M${cx - 36} ${top + 36}a36 36 0 0 1 72 0c-10-12-24-16-36-16s-26 4-36 16Z`} opacity={0.85} />
    </g>
  );
}

/** Hakkımızda: işletme ile misafir arasında özenle yazılan yanıt. */
export function AboutScene() {
  return (
    <Svg w={1200} h={500}>
      <g className={s.in} style={d(0)}>
        <Person cx={200} top={150} body={120} />
        <rect className={s.card} x={70} y={330} width={280} height={140} rx={22} />
        <rect className={s.vPale} x={92} y={352} width={236} height={14} rx={7} />
        <rect className={s.ink} x={96} y={290} width={92} height={56} rx={8} />
        <rect className={s.v2} x={102} y={296} width={80} height={42} rx={5} />
      </g>
      <g className={s.in} style={d(0.2)}>
        <Person cx={1010} top={140} body={120} tone={s.tealDeep} />
        <rect className={s.ink} x={926} y={266} width={46} height={80} rx={10} />
        <rect className={s.white} x={931} y={274} width={36} height={60} rx={6} />
      </g>
      <g className={s.pop} style={d(0.6)}>
        <Bubble x={640} y={72} w={290} h={118} tail="right" className={s.card} />
        <Stars x={668} y={104} n={4} size={8} />
        <Bars x={664} y={128} widths={[230, 180]} gap={20} h={10} animate={false} />
      </g>
      <g className={s.pop} style={d(1.4)}>
        <Bubble x={300} y={210} w={340} h={136} tail="left" className={s.v} />
        <circle className={s.whiteSoft} cx={330} cy={238} r={10} />
      </g>
      <Bars x={322} y={264} widths={[290, 250, 180]} gap={24} h={11} delay={1.9} step={0.35} tone={s.white} />
      <Check cx={626} cy={340} r={24} delay={3.2} ring="#f5f5f6" />
      <g className={s.pop} style={d(3.9)}>
        <Bubble x={720} y={262} w={150} h={58} tail="right" r={18} className={s.card} />
        <path className={s.rose} d="M770 284c0-7 9-10 13-3 4-7 13-4 13 3 0 8-13 15-13 15s-13-7-13-15Z" />
        <rect className={s.bar} x={806} y={287} width={44} height={8} rx={4} />
      </g>
    </Svg>
  );
}

/* ================================================================ Hero çerçeveleri (600 × 500) */

/** Qualytiq AI: sekiz adım sırayla geçilir; balon önce düşünür, sonra yazar, sonunda onay. */
export function AiScene() {
  return (
    <Svg w={600} h={500}>
      {Array.from({ length: 8 }, (_, i) => {
        const y = 52 + i * 48;
        return (
          <g key={i} className={s.in} style={d(i * 0.06)}>
            <rect className={s.card} x={36} y={y} width={210} height={36} rx={12} />
            <circle className={s.bar} cx={58} cy={y + 18} r={8} />
            <rect className={s.bar} x={76} y={y + 14} width={[120, 100, 130, 90, 116, 104, 124, 96][i]} height={8} rx={4} />
          </g>
        );
      })}
      {Array.from({ length: 8 }, (_, i) => <circle key={i} className={`${s.fill} ${i === 5 ? s.rose : s.teal}`} cx={58} cy={70 + i * 48} r={8} style={d(0.6 + i * 0.22)} />)}
      <g className={s.pop} style={d(0.3)}>
        <Bubble x={276} y={120} w={292} h={226} r={34} className={s.v} />
      </g>
      {[380, 422, 464].map((cx, i) => <circle key={cx} className={`${s.think} ${s.white}`} cx={cx} cy={232} r={12} style={d(0.5 + i * 0.15)} />)}
      <Bars x={308} y={178} widths={[228, 196, 132]} gap={38} h={15} delay={2.6} step={0.35} tone={s.white} />
      <g className={s.pop} style={d(1.9)}>
        <path className={s.rose} d="M264 82l26 10v18c0 16-11 27-26 33-15-6-26-17-26-33V92Z" />
        <rect className={s.white} x={261} y={96} width={6} height={20} rx={3} />
        <circle className={s.white} cx={264} cy={124} r={3.5} />
      </g>
      <Check cx={548} cy={340} r={32} delay={3.8} ring="#ffffff" />
    </Svg>
  );
}

/** Analiz: puan çizgisindeki düşüş büyüteçle bir konuya ve bir yoruma bağlanır. */
export function AnalyticsScene() {
  const line = "M80 160L150 146 220 166 290 134 360 236 430 176 510 150";
  return (
    <Svg w={600} h={500}>
      <g className={s.in} style={d(0)}>
        <rect className={s.card} x={36} y={36} width={528} height={300} rx={24} />
        <rect className={s.barStrong} x={64} y={62} width={110} height={10} rx={5} />
        <rect className={s.ink} x={64} y={84} width={64} height={20} rx={6} />
        <path className={s.grid} d="M64 290H536M64 230H536M64 170H536" />
      </g>
      <path className={`${s.line} ${s.lineV} ${s.draw}`} pathLength={1} d={line} style={d(0.4)} />
      {[[80, 160], [150, 146], [220, 166], [290, 134], [430, 176], [510, 150]].map(([cx, cy], i) => <circle key={i} className={`${s.pop} ${s.v2}`} cx={cx} cy={cy} r={5} style={d(0.6 + i * 0.12)} />)}
      <circle className={`${s.pop} ${s.rose}`} cx={360} cy={236} r={9} style={d(1.5)} />
      <g className={s.pop} style={d(1.9)}>
        <circle cx={360} cy={236} r={46} fill="rgb(255 255 255 / 0.35)" stroke="#1d1d40" strokeWidth={7} />
        <path className={s.inkStroke} d="M393 270l34 34" strokeWidth={12} />
      </g>
      {[{ x: 64, w: 128, fill: s.rosePale, dot: TONE.rose }, { x: 204, w: 112, fill: s.amberPale, dot: TONE.amber }, { x: 328, w: 100, fill: s.vPale, dot: TONE.violet }].map((chip, i) => (
        <g key={i} className={s.pop} style={d(2.5 + i * 0.18)}>
          <rect className={chip.fill} x={chip.x} y={362} width={chip.w} height={36} rx={18} />
          <circle cx={chip.x + 20} cy={380} r={7} fill={chip.dot} />
          <rect className={s.barStrong} x={chip.x + 36} y={376} width={chip.w - 54} height={8} rx={4} />
        </g>
      ))}
      <Review x={300} y={414} w={264} h={70} tone="rose" stars={2} delay={3.2} motion={s.in} />
    </Svg>
  );
}

/** Güvenlik: kilitli kalkan; riskli yanıt kapıda bekler, yayın insan onayıyla olur. */
export function SecurityScene() {
  return (
    <Svg w={600} h={500}>
      <g className={s.in} style={d(0)}>
        <path className={s.v} d="M220 54L356 104V216C356 306 296 368 220 400 144 368 84 306 84 216V104Z" />
        <path className={s.v2} d="M220 88L326 127V218C326 286 281 336 220 362 159 336 114 286 114 218V127Z" />
      </g>
      <g className={s.pop} style={d(0.5)}>
        <path className={s.whiteStroke} d="M192 210v-24a28 28 0 0 1 56 0v24" strokeWidth={13} />
        <rect className={s.white} x={176} y={206} width={88} height={70} rx={14} />
        <circle className={s.ink} cx={220} cy={236} r={9} />
        <rect className={s.ink} x={216} y={240} width={8} height={18} rx={4} />
      </g>
      <g className={s.in} style={d(1.2)}>
        <rect className={s.card} x={350} y={232} width={214} height={110} rx={18} />
        <circle cx={374} cy={256} r={8} fill={TONE.rose} />
        <Bars x={392} y={252} widths={[150]} h={8} animate={false} tone={s.barStrong} />
        <Bars x={370} y={278} widths={[176, 140, 160]} gap={16} h={7} animate={false} />
      </g>
      <g className={s.pop} style={d(1.7)}>
        <rect className={s.ink} x={338} y={196} width={8} height={170} rx={4} />
        <path className={s.rose} d="M346 198h48l-12 15 12 15h-48Z" />
        <rect className={s.rose} x={338} y={300} width={240} height={12} rx={6} />
        {[0, 1, 2, 3, 4, 5].map((i) => <path key={i} className={s.white} d={`M${360 + i * 38} 300h14l-5 12h-14Z`} />)}
      </g>
      <g className={s.pop} style={d(2.4)}>
        <rect className={`${s.teal} ${s.press}`} x={376} y={392} width={170} height={50} rx={16} style={d(3.6)} />
        <path className={s.checkPath} d="M400 417l8 8 15-16" strokeWidth={4.5} />
        <rect className={s.tealInk} x={436} y={412} width={84} height={10} rx={5} />
      </g>
      <Cursor x={486} y={418} delay={2.9} />
    </Svg>
  );
}

/** İletişim: zarftan mektup yükselir, sohbet balonları gelir, ekip yanıtlar. */
export function ContactScene() {
  return (
    <Svg w={600} h={500}>
      <g className={s.in} style={d(0)}><rect className={s.v2} x={130} y={226} width={300} height={200} rx={20} /></g>
      <g className={s.rise} style={d(0.3)}>
        <rect className={s.card} x={160} y={130} width={240} height={210} rx={16} />
        <rect className={s.barStrong} x={184} y={156} width={120} height={10} rx={5} />
        <Bars x={184} y={182} widths={[190, 170, 186, 120]} gap={18} h={7} animate={false} />
      </g>
      <path className={s.v} d="M130 262L280 352 430 262V406a20 20 0 0 1-20 20H150a20 20 0 0 1-20-20Z" />
      <path className={s.whiteStroke} d="M130 262L280 352 430 262" strokeWidth={3} opacity={0.35} />
      <g className={s.pop} style={d(1.3)}>
        <Bubble x={348} y={60} w={210} h={86} r={20} tail="left" className={s.card} />
        <Bars x={370} y={86} widths={[160, 120]} gap={18} h={8} animate={false} tone={s.barStrong} />
      </g>
      <g className={s.pop} style={d(2.3)}>
        <Bubble x={380} y={176} w={190} h={74} r={20} tail="right" className={s.v} />
        <Bars x={402} y={198} widths={[130, 96]} gap={18} h={8} animate={false} tone={s.white} />
      </g>
      <Check cx={560} cy={180} r={18} delay={3} ring="#ffffff" />
      <g className={s.pop} style={d(1.8)}>
        <rect className={s.card} x={34} y={84} width={96} height={96} rx={20} />
        <path className={s.rose} d="M34 104a20 20 0 0 1 20-20h56a20 20 0 0 1 20 20v8H34Z" />
        {[0, 1, 2, 3, 4, 5].map((i) => <rect key={i} className={i === 4 ? s.v2 : s.vPale} x={50 + (i % 3) * 22} y={126 + Math.floor(i / 3) * 22} width={16} height={16} rx={5} />)}
      </g>
      <g className={s.pop} style={d(2.8)}>
        <rect className={s.card} x={464} y={340} width={100} height={100} rx={22} />
        <path d="M488 400v-12a26 26 0 0 1 52 0v12" fill="none" stroke="#6b6ed8" strokeWidth={6} strokeLinecap="round" />
        <rect className={s.v2} x={482} y={394} width={14} height={24} rx={6} />
        <rect className={s.v2} x={532} y={394} width={14} height={24} rx={6} />
        <path d="M539 418c0 8-8 12-18 12" fill="none" stroke="#6b6ed8" strokeWidth={4} strokeLinecap="round" />
      </g>
    </Svg>
  );
}

/* ================================================================ Koyu kart görselleri (700 × 600) */

/** Özellikler › İnsan onayı: taslak hazır, ekip onaylar; riskli yorum kuyrukta bekler. */
export function ApprovalScene() {
  return (
    <Svg w={700} h={600}>
      <g className={s.in} style={d(0)}>
        <rect className={s.card} x={70} y={56} width={440} height={196} rx={24} />
        <circle className={s.v2} cx={108} cy={94} r={18} />
        <path className={s.whiteStroke} d="M100 94h16M108 86v16" strokeWidth={4} />
        <rect className={s.barStrong} x={138} y={86} width={130} height={10} rx={5} />
        <rect className={s.amberPale} x={410} y={80} width={76} height={26} rx={13} />
        <rect className={s.amber} x={426} y={89} width={44} height={8} rx={4} />
      </g>
      <Bars x={96} y={140} widths={[360, 330, 230]} gap={26} h={12} delay={0.5} step={0.4} tone={s.vLine} />
      <path className={`${s.dashed} ${s.in}`} d="M400 252C420 290 450 290 480 300" style={d(1.6)} />
      <g className={s.pop} style={d(1.9)}>
        <g className={s.press} style={d(3.5)}>
          <rect className={s.teal} x={380} y={296} width={250} height={78} rx={24} />
          <circle className={s.white} cx={426} cy={335} r={22} opacity={0.5} />
          <path className={s.checkPath} d="M414 336l9 9 17-19" strokeWidth={5.5} />
          <rect className={s.tealInk} x={464} y={322} width={130} height={11} rx={5.5} />
          <rect className={s.tealInk} x={464} y={342} width={84} height={9} rx={4.5} opacity={0.5} />
        </g>
      </g>
      <Cursor x={560} y={346} delay={2.6} />
      <g className={s.in} style={d(3.9)}>
        <rect className={s.card} x={70} y={414} width={420} height={136} rx={22} />
        <rect className={s.rose} x={70} y={436} width={8} height={92} rx={4} />
        <Stars x={104} y={446} n={1} size={7} />
        <Bars x={100} y={470} widths={[300, 250, 200]} gap={18} h={8} animate={false} />
        <rect className={s.rosePale} x={326} y={434} width={140} height={26} rx={13} />
        <rect className={s.rose} x={342} y={443} width={108} height={8} rx={4} />
      </g>
      <g className={s.in} style={d(4.2)}>
        <circle cx={560} cy={482} r={36} fill="#fff" stroke="#f2b84b" strokeWidth={6} />
        <path className={s.inkStroke} d="M560 482v-20" strokeWidth={5} />
        <g className={s.spin} style={{ transformOrigin: "560px 482px" }}><path className={s.inkStroke} d="M560 482l14 8" strokeWidth={5} /></g>
      </g>
    </Svg>
  );
}

function TeamIcon({ kind, cx, cy }: { kind: number; cx: number; cy: number }) {
  if (kind === 0) return <g fill={TONE.rose}><rect x={cx - 26} y={cy - 6} width={52} height={30} rx={10} /><rect x={cx - 34} y={cy - 10} width={68} height={8} rx={4} /><rect x={cx - 6} y={cy - 18} width={12} height={8} rx={3} /></g>;
  if (kind === 1) return <g fill={TONE.amber}><path d={`M${cx - 28} ${cy + 14}a28 28 0 0 1 56 0Z`} /><rect x={cx - 34} y={cy + 14} width={68} height={8} rx={4} /><circle cx={cx} cy={cy - 18} r={5} /></g>;
  return <g fill={TONE.teal}><rect x={cx - 32} y={cy} width={64} height={18} rx={5} /><rect x={cx - 32} y={cy - 14} width={22} height={14} rx={5} /><rect x={cx - 34} y={cy + 14} width={6} height={12} rx={2} /><rect x={cx + 28} y={cy + 14} width={6} height={12} rx={2} /></g>;
}

/** Analiz › Sahadan masaya: bir yorum konularına ayrılır, her konu ilgili ekibe gider; sonuç rapora yazılır. */
export function FieldScene() {
  const targets = [130, 350, 570];
  const tones = [TONE.rose, TONE.amber, TONE.teal];
  return (
    <Svg w={700} h={600}>
      <g className={s.in} style={d(0)}>
        <rect className={s.card} x={190} y={36} width={320} height={120} rx={22} />
        <Stars x={220} y={66} n={3} size={7} />
        <rect className={s.bar} x={214} y={90} width={270} height={10} rx={5} />
        <rect className={s.bar} x={214} y={112} width={230} height={10} rx={5} />
        <rect className={s.bar} x={214} y={134} width={150} height={10} rx={5} />
      </g>
      <rect className={`${s.write} ${s.rose}`} x={240} y={90} width={70} height={10} rx={5} opacity={0.85} style={d(0.6)} />
      <rect className={`${s.write} ${s.amber}`} x={330} y={112} width={80} height={10} rx={5} opacity={0.85} style={d(0.85)} />
      <rect className={`${s.write} ${s.tealDeep}`} x={240} y={134} width={90} height={10} rx={5} opacity={0.85} style={d(1.1)} />
      {targets.map((cx, i) => {
        const path = `M350 156C350 230 ${cx} 220 ${cx} 300`;
        return (
          <g key={cx}>
            <path className={`${s.line} ${s.draw}`} pathLength={1} d={path} stroke={tones[i]} style={d(1.4 + i * 0.15)} />
            <Traveler path={path} tone={tones[i]} delay={2.2 + i * 0.25} />
          </g>
        );
      })}
      {targets.map((cx, i) => (
        <g key={cx} className={s.pop} style={d(1.8 + i * 0.15)}>
          <rect className={s.card} x={cx - 86} y={300} width={172} height={140} rx={24} />
          <TeamIcon kind={i} cx={cx} cy={352} />
          <rect className={s.barStrong} x={cx - 44} y={400} width={88} height={10} rx={5} />
          <circle cx={cx + 66} cy={318} r={8} fill={tones[i]} />
        </g>
      ))}
      <g className={s.in} style={d(3.4)}>
        <rect className={s.card} x={200} y={470} width={300} height={110} rx={20} />
        <rect className={s.barStrong} x={222} y={490} width={90} height={9} rx={4.5} />
      </g>
      {[0, 1, 2].map((i) => <rect key={i} className={s.write} x={222} y={512 + i * 20} width={[220, 160, 120][i]} height={10} rx={5} fill={tones[i]} style={d(3.8 + i * 0.2)} />)}
    </Svg>
  );
}

/** Entegrasyonlar › Yayın yolları: onaylı tek yanıt platformuna göre üç yoldan yayınlanır. */
export function PublishScene() {
  const targets = [130, 350, 570];
  const tones = [TONE.teal, TONE.amber, TONE.slate];
  return (
    <Svg w={700} h={600}>
      <g className={s.in} style={d(0)}>
        <Bubble x={190} y={36} w={320} h={130} r={26} tail="none" className={s.v} />
        <circle className={s.whiteSoft} cx={222} cy={66} r={10} />
        <Bars x={216} y={92} widths={[250, 220, 150]} gap={20} h={9} animate={false} tone={s.white} />
      </g>
      <Check cx={500} cy={46} r={24} delay={0.6} ring="#ffffff" />
      {targets.map((cx, i) => {
        const path = `M350 166C350 260 ${cx} 250 ${cx} 350`;
        return (
          <g key={cx}>
            <path className={`${s.line} ${s.draw}`} pathLength={1} d={path} stroke={tones[i]} strokeWidth={4} style={d(1.1 + i * 0.15)} />
            <Traveler path={path} tone={tones[i]} delay={2 + i * 0.4} />
          </g>
        );
      })}
      {targets.map((cx, i) => (
        <g key={cx} className={s.pop} style={d(1.6 + i * 0.2)}>
          <rect className={s.card} x={cx - 92} y={350} width={184} height={170} rx={26} />
          <circle cx={cx} cy={410} r={34} fill={tones[i]} opacity={i === 2 ? 0.18 : 1} />
          {i === 0 ? <path className={s.checkPath} d={`M${cx - 14} ${416}h28v-20M${cx} 420v-26m-10 10l10-10 10 10`} strokeWidth={4} /> : null}
          {i === 1 ? <g><circle cx={cx} cy={410} r={18} fill="none" stroke="#1d1d40" strokeWidth={4} /><path className={s.inkStroke} d={`M${cx} 400v10l7 5`} strokeWidth={4} /></g> : null}
          {i === 2 ? <g><rect x={cx - 15} y={392} width={30} height={38} rx={6} fill="none" stroke="#7a8299" strokeWidth={4} /><rect x={cx - 8} y={386} width={16} height={10} rx={3} fill="#7a8299" /></g> : null}
          <rect className={s.barStrong} x={cx - 52} y={466} width={104} height={10} rx={5} />
          <rect className={s.bar} x={cx - 36} y={486} width={72} height={8} rx={4} />
        </g>
      ))}
    </Svg>
  );
}

/** Güvenlik › Son karar: otomatik yayın kapalı; riskli yorum kapıda, kararı insan verir. */
export function DecisionScene() {
  return (
    <Svg w={700} h={600}>
      <g className={s.in} style={d(0)}>
        <rect className={s.card} x={60} y={50} width={580} height={110} rx={24} />
        <rect className={s.vPale} x={86} y={78} width={54} height={54} rx={16} />
        <path className={s.v2} d="M116 86l-14 24h12l-4 18 16-26h-12Z" />
        <rect className={s.barStrong} x={160} y={88} width={190} height={12} rx={6} />
        <rect className={s.bar} x={160} y={110} width={140} height={9} rx={4.5} />
        <rect className={s.bar} x={510} y={86} width={92} height={42} rx={21} />
        <circle cx={532} cy={107} r={16} fill="#fff" stroke="#c3c4e4" strokeWidth={2} />
        <rect className={s.barStrong} x={418} y={102} width={70} height={10} rx={5} />
      </g>
      {[0, 1, 2].map((i) => {
        const y = 200 + i * 104;
        const risky = i === 1;
        return (
          <g key={i} className={s.slide} style={d(0.6 + i * 0.3)}>
            <rect className={s.card} x={60} y={y} width={380} height={84} rx={20} />
            <circle cx={88} cy={y + 26} r={9} fill={risky ? TONE.rose : TONE.violet} />
            <Stars x={110} y={y + 26} n={risky ? 1 : 4} size={6} />
            <Bars x={80} y={y + 46} widths={[300, 230]} gap={14} h={7} animate={false} />
          </g>
        );
      })}
      <g className={s.pop} style={d(1.7)}>
        <rect className={s.ink} x={452} y={290} width={8} height={120} rx={4} />
        <path className={s.rose} d="M460 292h40l-10 13 10 13h-40Z" />
        <rect className={s.rose} x={40} y={344} width={412} height={10} rx={5} opacity={0.9} />
      </g>
      <path className={`${s.dashed} ${s.in}`} d="M462 346C500 346 510 330 530 330" style={d(2.1)} />
      <g className={s.in} style={d(2.3)}><Person cx={590} top={250} body={104} /></g>
      <Check cx={620} cy={430} r={30} delay={3.1} ring="#ffffff" />
    </Svg>
  );
}

/** Fiyatlandırma › Deneme: 14 gün sırayla dolar, 10 AI yanıtı gelir, kart gerekmez. */
export function TrialScene() {
  return (
    <Svg w={700} h={600}>
      <g className={s.in} style={d(0)}>
        <rect className={s.card} x={60} y={70} width={350} height={290} rx={26} />
        <path className={s.v} d="M60 96a26 26 0 0 1 26-26h298a26 26 0 0 1 26 26v40H60Z" />
        <rect className={s.whiteSoft} x={88} y={96} width={120} height={14} rx={7} />
        <rect className={s.ink} x={128} y={56} width={12} height={34} rx={6} />
        <rect className={s.ink} x={330} y={56} width={12} height={34} rx={6} />
      </g>
      {Array.from({ length: 14 }, (_, i) => {
        const x = 88 + (i % 7) * 44;
        const y = 168 + Math.floor(i / 7) * 52;
        return (
          <g key={i}>
            <rect className={s.vPale} x={x} y={y} width={34} height={38} rx={10} />
            <rect className={`${s.fill} ${s.teal}`} x={x} y={y} width={34} height={38} rx={10} style={d(0.4 + i * 0.12)} />
          </g>
        );
      })}
      <g className={s.in} style={d(0.2)}><Bars x={88} y={290} widths={[200, 140]} gap={22} h={10} animate={false} /></g>
      {Array.from({ length: 10 }, (_, i) => {
        const x = 446 + (i % 5) * 46;
        const y = 92 + Math.floor(i / 5) * 62;
        return (
          <g key={i} className={s.pop} style={d(2.3 + i * 0.12)}>
            <rect className={s.v2} x={x} y={y} width={36} height={30} rx={10} />
            <path className={s.v2} d={`M${x + 8} ${y + 28}l-2 10 12-10Z`} />
            <rect className={s.white} x={x + 8} y={y + 11} width={20} height={6} rx={3} />
          </g>
        );
      })}
      <g className={s.in} style={d(3.6)}><Bars x={446} y={236} widths={[180, 120]} gap={20} h={10} animate={false} tone={s.vLine} /></g>
      <g className={s.in} style={d(3.9)}>
        <rect x={440} y={330} width={220} height={140} rx={20} fill="#e9e9f4" />
        <rect className={s.ink} x={440} y={358} width={220} height={22} />
        <rect className={s.amber} x={462} y={398} width={36} height={28} rx={6} />
        <rect className={s.barStrong} x={514} y={430} width={120} height={9} rx={4.5} />
      </g>
      <path className={`${s.line} ${s.lineRose} ${s.draw}`} pathLength={1} d="M430 486L670 316" strokeWidth={8} style={d(4.4)} />
      <Check cx={640} cy={496} r={28} delay={4.9} ring="#ffffff" />
      <g className={s.in} style={d(0.3)}><Bars x={60} y={400} widths={[260, 200]} gap={24} h={12} animate={false} tone={s.vLine} /></g>
    </Svg>
  );
}
