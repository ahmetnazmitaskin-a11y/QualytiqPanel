"use client";

import { motion } from "motion/react";
import { useReducedMotion } from "@/lib/use-reduced-motion";
import type { CSSProperties, KeyboardEvent as ReactKeyboardEvent, MouseEvent as ReactMouseEvent, ReactNode } from "react";
import { AlertCircle, CheckCircle2, ChevronLeft, ChevronRight, CloudOff, Info, RotateCw, X } from "lucide-react";
import { AnimatedNumber } from "@/components/ui/animated-number";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import styles from "./workspace-kit.module.css";

/* Yorumlar ve AI Merkezi için Ana sayfa / Analizler dilinden türetilmiş ortak yüzeyler. */

export type FeatureTone = "violet" | "teal" | "green" | "amber" | "coral" | "rose" | "slate";
export type ChipTone = "neutral" | "brand" | "success" | "warning" | "danger" | "info";

export const EASE_OUT = [0.23, 1, 0.32, 1] as const;

export function Reveal({ index = 0, className, children, as = "div" }: { index?: number; className?: string; children: ReactNode; as?: "div" | "section" | "li" | "article" }) {
  const reducedMotion = useReducedMotion();
  const Component = motion[as];
  return (
    <Component
      className={className}
      initial={reducedMotion ? false : { opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={reducedMotion ? { duration: 0 } : { duration: 0.32, ease: EASE_OUT, delay: Math.min(index, 8) * 0.045 }}
    >
      {children}
    </Component>
  );
}

export function Panel({ title, description, action, children, className, bodyClassName, id, tone }: {
  title?: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
  id?: string;
  tone?: FeatureTone;
}) {
  const headingId = id ? `${id}-title` : undefined;
  return (
    <section className={cn(styles.panel, tone && styles[`panel-${tone}`], className)} aria-labelledby={title ? headingId : undefined} data-panel="">
      {title || action ? (
        <header className={styles.panelHead}>
          <div>
            {title ? <h2 id={headingId}>{title}</h2> : null}
            {description ? <p>{description}</p> : null}
          </div>
          {action ? <div className={styles.panelAction}>{action}</div> : null}
        </header>
      ) : null}
      <div className={cn(styles.panelBody, bodyClassName)} data-panel-body="">{children}</div>
    </section>
  );
}

/* Renk bilgi taşır: ikon kutuları marka (violet) veya nötr (slate) kullanır; durum anlamı gerekiyorsa semantic ile açılır. */
export function IconTile({ tone = "violet", size = "md", semantic = false, children, className }: { tone?: FeatureTone; size?: "sm" | "md" | "lg"; semantic?: boolean; children: ReactNode; className?: string }) {
  const resolved = semantic || tone === "slate" ? tone : "violet";
  return <span className={cn(styles.iconTile, styles[`tile-${resolved}`], styles[`tile-${size}`], className)} aria-hidden="true">{children}</span>;
}

export function Chip({ tone = "neutral", dot = false, children, className }: { tone?: ChipTone; dot?: boolean; children: ReactNode; className?: string }) {
  return <span className={cn(styles.chip, styles[`chip-${tone}`], className)}>{dot ? <i aria-hidden="true" /> : null}{children}</span>;
}

export function Meter({ value, tone = "violet", label, className, delay = 0 }: { value: number; tone?: FeatureTone | "success" | "warning" | "danger" | "onDark"; label?: string; className?: string; delay?: number }) {
  const reducedMotion = useReducedMotion();
  const clamped = Math.max(0, Math.min(100, value));
  return (
    <span className={cn(styles.meter, styles[`meter-${tone}`], className)} role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      <motion.i
        initial={reducedMotion ? false : { scaleX: 0 }}
        animate={{ scaleX: clamped / 100 }}
        transition={reducedMotion ? { duration: 0 } : { duration: 0.7, ease: EASE_OUT, delay }}
      />
    </span>
  );
}

/** `fromZero`: sayım serilerinde taban sıfırdır; düz seri çizginin dibine yapışmaz, büyüklük dürüst görünür. */
export function Sparkline({ points, tone = "violet", className, label, fromZero = false }: { points: readonly number[]; tone?: FeatureTone | "onDark"; className?: string; label?: string; fromZero?: boolean }) {
  const reducedMotion = useReducedMotion();
  const width = 120;
  const height = 36;
  const max = Math.max(...points, fromZero ? 1 : -Infinity);
  const min = fromZero ? 0 : Math.min(...points);
  const range = max - min || 1;
  const step = width / Math.max(1, points.length - 1);
  const coords = points.map((point, index) => [index * step, height - 4 - ((point - min) / range) * (height - 8)] as const);
  const path = coords.map(([x, y], index) => `${index === 0 ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)}`).join(" ");
  const area = `${path} L${width} ${height} L0 ${height} Z`;
  /* Çizim soldan sağa kırpma ile açılır. pathLength kullanılmaz: preserveAspectRatio="none" ve
     non-scaling-stroke birlikteyken tarayıcı çizgi uzunluğunu ekran ölçüsünde hesaplar ve çizgi yarıda kalır. */
  return (
    <motion.svg
      className={cn(styles.sparkline, styles[`spark-${tone}`], className)}
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      initial={reducedMotion ? false : { clipPath: "inset(0 100% 0 0)" }}
      animate={{ clipPath: "inset(0 0% 0 0)" }}
      transition={reducedMotion ? { duration: 0 } : { duration: 0.9, ease: EASE_OUT }}
    >
      <path d={area} className={styles.sparkArea} />
      <path d={path} className={styles.sparkLine} />
    </motion.svg>
  );
}

export function Ring({ value, size = 72, tone = "violet", children, label }: { value: number; size?: number; tone?: FeatureTone | "success" | "warning" | "danger" | "onDark"; children?: ReactNode; label?: string }) {
  const reducedMotion = useReducedMotion();
  const stroke = 7;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(100, value));
  return (
    <span className={cn(styles.ring, styles[`meter-${tone}`])} style={{ width: size, height: size } as CSSProperties} role="img" aria-label={label ?? `%${clamped}`}>
      <svg viewBox={`0 0 ${size} ${size}`} width={size} height={size} aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={radius} className={styles.ringTrack} strokeWidth={stroke} />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          className={styles.ringValue}
          strokeWidth={stroke}
          strokeDasharray={circumference}
          initial={reducedMotion ? false : { strokeDashoffset: circumference }}
          animate={{ strokeDashoffset: circumference * (1 - clamped / 100) }}
          transition={{ duration: 0.8, ease: EASE_OUT }}
        />
      </svg>
      <span className={styles.ringLabel}>{children}</span>
    </span>
  );
}

export type StatItem = {
  label: string;
  value: number;
  decimals?: number;
  prefix?: string;
  suffix?: string;
  detail?: ReactNode;
  visual?: ReactNode;
  tone?: FeatureTone;
  /** Analizler kart başlığındaki değişim rozeti. */
  delta?: { label: string; good?: boolean };
};

/* Analizler trend kartı düzeni: değer, altında etiket; sağ üstte değişim rozeti. */
export function StatStrip({ items, label, className }: { items: readonly StatItem[]; label: string; className?: string }) {
  return (
    <section className={cn(styles.statStrip, className)} aria-label={label} style={{ "--stat-count": items.length } as CSSProperties}>
      {items.map((item, index) => (
        <Reveal index={index} className={styles.stat} key={item.label}>
          <div className={styles.statHead}>
            <div>
              <strong className={styles.statValue}><AnimatedNumber value={item.value} decimals={item.decimals} prefix={item.suffix === "%" ? "%" : item.prefix} suffix={item.suffix === "%" ? undefined : item.suffix} /></strong>
              <span className={styles.statLabel}>{item.label}</span>
            </div>
            {item.delta ? <span className={cn(styles.statDelta, item.delta.good === false ? styles.statDeltaBad : styles.statDeltaGood)}>{item.delta.label}</span> : null}
          </div>
          {item.visual ? <div className={styles.statVisual}>{item.visual}</div> : null}
          {item.detail ? <span className={styles.statDetail}>{item.detail}</span> : null}
        </Reveal>
      ))}
    </section>
  );
}

export type TableColumn = { key: string; label: ReactNode; width?: string; align?: "start" | "end" | "center"; hideOnMobile?: boolean };

/* Analizler şube tablosu dili: 12/700 sütun başlığı, 13/600 satır etiketi, divider'lı satırlar. */
/** Satır içindeki bağlantı/düğme/alan olayı satırı da açmasın. */
function fromInnerControl(event: ReactMouseEvent<HTMLElement> | ReactKeyboardEvent<HTMLElement>) {
  const target = event.target as HTMLElement;
  const control = target.closest("a, button, input, select, textarea, label, [role='button'], [role='checkbox'], [role='switch']");
  return Boolean(control && control !== event.currentTarget && event.currentTarget.contains(control));
}

export function DataTable({ columns, rows, label, className, onRowClick, activeRow, empty }: {
  columns: readonly TableColumn[];
  rows: readonly { id: string; cells: Record<string, ReactNode> }[];
  label: string;
  className?: string;
  onRowClick?: (id: string) => void;
  activeRow?: string;
  /** Satır yokken başlık satırı yerine gösterilen tek cümle (boş tablo başlığı tek başına kalmaz). */
  empty?: ReactNode;
}) {
  const reducedMotion = useReducedMotion();
  const template = columns.map((column) => column.width ?? "minmax(0, 1fr)").join(" ");
  /* Tıklanabilir satırlar seçim taşır; aria-selected yalnız grid rolünde geçerlidir, bu yüzden etkileşimli tablo grid olur. */
  const interactive = Boolean(onRowClick);
  if (!rows.length && empty) return <p className={styles.tableEmpty} role="status">{empty}</p>;
  return (
    <div className={cn(styles.table, className)} role={interactive ? "grid" : "table"} aria-label={label} aria-readonly={interactive ? true : undefined} style={{ "--table-columns": template } as CSSProperties}>
      <div className={styles.tableHead} role="row">
        {columns.map((column) => <span role="columnheader" key={column.key} className={cn(column.align && styles[`align-${column.align}`], column.hideOnMobile && styles.hideMobile)}>{column.label}</span>)}
      </div>
      {rows.map((row, index) => {
        const cells = columns.map((column) => <span role={interactive ? "gridcell" : "cell"} key={column.key} className={cn(styles.tableCell, column.align && styles[`align-${column.align}`], column.hideOnMobile && styles.hideMobile)}>{row.cells[column.key]}</span>);
        return (
          <motion.div
            role="row"
            key={row.id}
            data-row-id={onRowClick ? row.id : undefined}
            className={cn(styles.tableRow, onRowClick && styles.tableRowInteractive, activeRow === row.id && styles.tableRowActive)}
            initial={reducedMotion ? false : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.26, ease: EASE_OUT, delay: reducedMotion ? 0 : Math.min(index, 10) * 0.03 }}
            onClick={onRowClick ? (event) => { if (!fromInnerControl(event)) onRowClick(row.id); } : undefined}
            onKeyDown={onRowClick ? (event) => { if ((event.key === "Enter" || event.key === " ") && !fromInnerControl(event)) { event.preventDefault(); onRowClick(row.id); } } : undefined}
            tabIndex={onRowClick ? 0 : undefined}
            aria-selected={onRowClick ? activeRow === row.id : undefined}
          >
            {cells}
          </motion.div>
        );
      })}
    </div>
  );
}

/** Sayfalama: yalnız birden fazla sayfa varken gösterilir; önceki/sonraki ve sayfa numaraları. */
export function Pagination({ page, pageCount, onPageChange, label = "Sayfalama", summary }: { page: number; pageCount: number; onPageChange: (page: number) => void; label?: string; summary?: ReactNode }) {
  if (pageCount <= 1) return null;
  return (
    <footer className={styles.pagination}>
      {summary ? <span>{summary}</span> : null}
      <nav aria-label={label}>
        <button type="button" onClick={() => onPageChange(page - 1)} disabled={page <= 1} aria-label="Önceki sayfa"><ChevronLeft size={16} aria-hidden="true" /></button>
        {Array.from({ length: pageCount }, (_, index) => index + 1).map((number) => <button key={number} type="button" aria-current={number === page ? "page" : undefined} onClick={() => onPageChange(number)}>{number}</button>)}
        <button type="button" onClick={() => onPageChange(page + 1)} disabled={page >= pageCount} aria-label="Sonraki sayfa"><ChevronRight size={16} aria-hidden="true" /></button>
      </nav>
    </footer>
  );
}

export function CellTitle({ title, meta, leading }: { title: ReactNode; meta?: ReactNode; leading?: ReactNode }) {
  return (
    <span className={styles.cellTitle}>
      {leading}
      <span><strong title={typeof title === "string" ? title : undefined}>{title}</strong>{meta ? <small title={typeof meta === "string" ? meta : undefined}>{meta}</small> : null}</span>
    </span>
  );
}

export function KeyValueList({ items, className }: { items: readonly { label: ReactNode; value: ReactNode }[]; className?: string }) {
  return (
    <dl className={cn(styles.keyValues, className)}>
      {items.map((item, index) => <div key={index}><dt>{item.label}</dt><dd>{item.value}</dd></div>)}
    </dl>
  );
}

export function Switch({ checked, onCheckedChange, label, disabled }: { checked: boolean; onCheckedChange: (value: boolean) => void; label: string; disabled?: boolean }) {
  const reducedMotion = useReducedMotion();
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} disabled={disabled} onClick={() => onCheckedChange(!checked)} className={cn(styles.switch, checked && styles.switchOn)}>
      <motion.i layout transition={{ duration: reducedMotion ? 0 : 0.2, ease: EASE_OUT }} />
    </button>
  );
}

export function SettingRow({ title, description, control }: { title: ReactNode; description?: ReactNode; control: ReactNode }) {
  return (
    <div className={styles.settingRow}>
      <span><strong>{title}</strong>{description ? <small>{description}</small> : null}</span>
      <div className={styles.settingControl}>{control}</div>
    </div>
  );
}

export function Toolbar({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn(styles.toolbar, className)}>{children}</div>;
}

export function Page({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn(styles.page, className)}>{children}</div>;
}

export function Grid({ children, columns = "2", className }: { children: ReactNode; columns?: "2" | "3" | "aside" | "wide"; className?: string }) {
  return <div className={cn(styles.grid, styles[`grid-${columns}`], className)} data-grid={columns}>{children}</div>;
}

/* Yüzde Türkçe yazımla önde gösterilir (%8); diğer birimler sonda kalır. */
export function Delta({ value, good, suffix = "" }: { value: number; good?: boolean; suffix?: string }) {
  // Değişim yoksa (veya karşılaştırılacak önceki dönem yoksa) "→ 0" gürültüsü gösterilmez.
  if (value === 0) return null;
  const positive = good ?? value >= 0;
  return <span className={cn(styles.delta, positive ? styles.deltaGood : styles.deltaBad)}>{value > 0 ? "↑" : value < 0 ? "↓" : "→"} {suffix === "%" ? "%" : ""}{Math.abs(value).toLocaleString("tr-TR")}{suffix === "%" ? "" : suffix}</span>;
}

export function EmptyState({ icon, title, description, action }: { icon: ReactNode; title: string; description: string; action?: ReactNode }) {
  return (
    <div className={styles.empty} role="status">
      <IconTile tone="slate" size="lg">{icon}</IconTile>
      <strong>{title}</strong>
      <p>{description}</p>
      {action}
    </div>
  );
}

/** Veri hiç yüklenemediğinde boş durum yerine gösterilen hata durumu (ağ hatası "platform bağla" gibi görünmez). */
export function DataErrorState({ title = "Veri alınamadı", description, retrying = false, onRetry }: { title?: string; description: string; retrying?: boolean; onRetry: () => void }) {
  return (
    <div className={cn(styles.empty, styles.errorState)} role="alert">
      <span className={styles.errorIcon} aria-hidden="true"><CloudOff size={22} /></span>
      <strong>{title}</strong>
      <p>{description}</p>
      <Button type="button" onClick={onRetry} disabled={retrying}><RotateCw size={16} aria-hidden="true" className={retrying ? styles.spin : undefined} />{retrying ? "Yeniden deneniyor…" : "Yeniden dene"}</Button>
    </div>
  );
}

/** Son başarılı veri ekrandayken yenileme başarısız olursa sayfa üstünde gösterilen ince, kapatılabilir uyarı şeridi. */
export function DataErrorBanner({ message, retrying = false, onRetry, onDismiss }: { message: string; retrying?: boolean; onRetry: () => void; onDismiss: () => void }) {
  return (
    <div className={styles.errorBanner} role="alert">
      <CloudOff size={16} aria-hidden="true" />
      <p>{message}</p>
      <Button type="button" variant="ghost" onClick={onRetry} disabled={retrying}>{retrying ? "Deneniyor…" : "Yeniden dene"}</Button>
      <Button type="button" variant="ghost" size="icon" onClick={onDismiss} aria-label="Uyarıyı kapat"><X size={16} aria-hidden="true" /></Button>
    </div>
  );
}

export type ToastTone = "success" | "info" | "error";

/** Kabuğun ortak geri bildirim kartı (sağ alt). Tonu renk + ikon + metinle birlikte taşır.
 *  Ekran okuyucu duyurusu kabuğun her zaman bağlı canlı bölgelerinden yapılır; kart kendisi rol taşımaz. */
export function ToastCard({ title, message, tone = "info", onDismiss }: { title: string; message?: string; tone?: ToastTone; onDismiss: () => void }) {
  const Icon = tone === "success" ? CheckCircle2 : tone === "error" ? AlertCircle : Info;
  return (
    <div className={styles.toast} data-tone={tone}>
      <Icon size={18} aria-hidden="true" />
      <div><strong>{title}</strong>{message ? <p>{message}</p> : null}</div>
      <Button type="button" variant="ghost" size="icon" onClick={onDismiss} aria-label="Bildirimi kapat"><X size={16} aria-hidden="true" /></Button>
    </div>
  );
}

export function DemoNote({ children }: { children: ReactNode }) {
  return <p className={styles.demoNote}>{children}</p>;
}

export const kitStyles = styles;
