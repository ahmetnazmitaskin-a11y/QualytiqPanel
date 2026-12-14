"use client";

import { animate, m, useInView } from "motion/react";
import { Fragment, useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from "react";
import { useReducedMotion } from "@/lib/use-reduced-motion";
import { PlatformLogo } from "./brands";
import kit from "./kit.module.css";

/*
 * Ana sayfanın ortak yapı taşları: hero başlığının CSS açılışı, görünür olunca gelen kart, ölçeklenen sahne (sabit
 * tasarım ölçüsünde çizilen illüstrasyonlar her genişlikte aynı kompozisyonla küçülür), imleci izleyen ışık ve sayaç.
 * Hareketi azalt tercihinde hepsi son hâliyle, anlık görünür.
 */

export const EASE = [0.22, 1, 0.36, 1] as const;
export const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
/** `value` aralığını [a, b] → [0, 1] ölçeğine çeker. */
export const span = (value: number, a: number, b: number) => clamp01((value - a) / (b - a));

/** Görünür olunca 8 px aşağıdan kısa bir solma ile gelir (bir kez, 250 ms); hızlı kaydırmada içerik boş kalmaz. */
export function CardIn({ children, className, delay = 0, as = "div", style }: { children: ReactNode; className?: string; delay?: number; as?: "div" | "li"; style?: CSSProperties }) {
  const reducedMotion = useReducedMotion();
  const Component = as === "li" ? m.li : m.div;
  return (
    <Component
      className={`${kit.cardIn} ${className ?? ""}`}
      style={style}
      initial={{ opacity: 0, y: 8 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.1 }}
      transition={{ duration: reducedMotion ? 0 : 0.25, ease: EASE, delay: reducedMotion ? 0 : Math.min(delay, 0.04) }}
    >
      {children}
    </Component>
  );
}

/** Kelime kelime açılan başlık metni. Tam metin ekran okuyucu ve arama için ayrıca durur. */
export function RevealWords({ text, delay = 0, className, accent, intro }: { text: string; delay?: number; className?: string; accent?: string; intro?: boolean }) {
  /* `intro`: ilk ekrandaki başlık. Açılış CSS animasyonudur; JavaScript yüklenmeden de oynar, yazı hidrasyonu beklemez. */
  if (intro) {
    const words = text.split(" ");
    return (
      <>
        <span className="sr-only">{text}</span>
        <span className={`${kit.words} ${className ?? ""}`} aria-hidden="true">
          {words.map((word, index) => (
            <Fragment key={`${word}-${index}`}>
              <span className={kit.wordMask}><span className={`${kit.wordIntro} ${accent && accent.split(" ").includes(word) ? kit.accent : ""}`} style={{ "--d": `${delay + index * 0.055}s` } as CSSProperties}>{word}</span></span>
              {index < words.length - 1 ? " " : null}
            </Fragment>
          ))}
        </span>
      </>
    );
  }
  // Bölüm başlıkları animasyonsuzdur: sunucu HTML'inde görünür; kelime kelime açılış yalnız hero'da kalır.
  return <>{accentSplit(text, accent)}</>;
}

/** Başlığın `accent` ile biten kısmını ikincil mürekkeple işaretler (iki tonlu başlık yalnız hero ve kapanışta). */
function accentSplit(text: ReactNode, accent?: string): ReactNode {
  if (typeof text !== "string" || !accent || !text.endsWith(accent)) return text;
  return <>{text.slice(0, text.length - accent.length)}<span className={kit.accent}>{accent}</span></>;
}

/** Sitenin TEK bölüm başlığı (ana sayfa ve alt sayfalar; primitives › SectionHead bunu kullanır): statik başlık ve açıklama, giriş animasyonu yok. */
export function SectionTitle({ id, title, lead, eyebrow, center, ink, accent, className }: { id?: string; title: ReactNode; lead?: ReactNode; eyebrow?: string; center?: boolean; ink?: boolean; accent?: string; className?: string }) {
  return (
    <div className={`${kit.head} ${center ? kit.headCenter : ""} ${ink ? kit.headInk : ""} ${className ?? ""}`}>
      {eyebrow ? <p className={kit.eyebrow}>{eyebrow}</p> : null}
      <h2 id={id}>{accentSplit(title, accent)}</h2>
      {lead ? <p className={kit.lead}>{lead}</p> : null}
    </div>
  );
}

export function Stars({ value, size = 12, className }: { value: number; size?: number; className?: string }) {
  return <span className={`${kit.stars} ${className ?? ""}`} style={{ "--v": value, "--s": `${size}px` } as CSSProperties} aria-hidden="true" />;
}

export function PlatformMark({ name, size = 16, className }: { name: string; size?: number; className?: string }) {
  return <i className={`${kit.platformMark} ${className ?? ""}`} style={{ "--size": `${size + 12}px` } as CSSProperties}><PlatformLogo name={name} size={size} /></i>;
}

export function Avatar({ initials, tone = "violet", size = 36 }: { initials: string; tone?: string; size?: number }) {
  return <span className={kit.avatar} data-tone={tone} style={{ "--size": `${size}px` } as CSSProperties}>{initials}</span>;
}

/**
 * Sabit tasarım ölçüsünde (width × height) çizilen sahneyi kabına sığdırır. `fit="width"`: kap genişliğine göre ölçeklenir,
 * yükseklik orantılıdır. `fit="contain"`: kabın hem genişliğine hem yüksekliğine sığar ve ortalanır.
 */
export function ScaledStage({ width, height, fit = "width", className, children, maxScale = 1.25 }: { width: number; height: number; fit?: "width" | "contain"; className?: string; children: ReactNode; maxScale?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const measure = () => {
      const w = element.clientWidth;
      const h = element.clientHeight;
      setScale(Math.min(maxScale, fit === "contain" ? Math.min(w / width, h / height) : w / width));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [width, height, fit, maxScale]);
  const style = fit === "width" ? { aspectRatio: `${width} / ${height}` } : undefined;
  return (
    <div ref={ref} className={`${kit.scaled} ${fit === "contain" ? kit.scaledContain : ""} ${className ?? ""}`} style={style}>
      <div className={kit.scaledInner} style={{ width, height, transform: `translate(-50%, -50%) scale(${scale || 1})`, visibility: scale ? "visible" : "hidden" }}>
        {children}
      </div>
    </div>
  );
}

/** Görünür olunca 0'dan hedefe sayar. */
export function CountUp({ value, format = (n) => String(Math.round(n)), duration = 1.6, delay = 0 }: { value: number; format?: (value: number) => string; duration?: number; delay?: number }) {
  const reducedMotion = useReducedMotion();
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true, amount: 0.6 });
  const [display, setDisplay] = useState(0);
  useEffect(() => {
    if (!inView || reducedMotion) return;
    const controls = animate(0, value, { duration, delay, ease: EASE, onUpdate: setDisplay });
    return () => controls.stop();
  }, [inView, reducedMotion, value, duration, delay]);
  return <span ref={ref}>{format(reducedMotion ? value : display)}</span>;
}

/** Medya sorgusunu izler; sunucuda ve ilk çizimde `false` döner. */
export function useMedia(query: string) {
  return useSyncExternalStore(
    (notify) => { const list = window.matchMedia(query); list.addEventListener("change", notify); return () => list.removeEventListener("change", notify); },
    () => window.matchMedia(query).matches,
    () => false,
  );
}

/** Basılınca hafifçe çöken yüzey için ortak sınıf adları. */
export const kitClasses = kit;
