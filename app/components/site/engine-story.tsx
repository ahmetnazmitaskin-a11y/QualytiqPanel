"use client";

import { m } from "motion/react";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { ENGINE_SAMPLE, ENGINE_STATUS as STATUS, ENGINE_STEPS } from "@/lib/site/content";
import { Check } from "./icons";
import styles from "./engine-story.module.css";

/*
 * Motor panelinin sade anlatım görseli (EngineStack visual="story"): teknik şema yerine ürünün kendisi; bir yorum kartı ve
 * altında Qualytiq AI'ın yanıt kartı etkin adıma göre dolar. Örnek "Temsilî örnek" etiketlidir.
 */

export const ENGINE_DRAFT = ENGINE_SAMPLE.steps.yazar?.[0]?.[1] ?? "";
const MARKS = ["50 dakikada geldi", "yemekler soğuktu", "kimse açmadı"];

function MarkedReview({ on }: { on: boolean }) {
  const parts = ENGINE_SAMPLE.review.split(new RegExp(`(${MARKS.join("|")})`));
  return <p className={styles.reviewText}>“{parts.map((part, index) => (MARKS.includes(part) ? <mark key={index} data-on={on || undefined}>{part}</mark> : part))}”</p>;
}

/**
 * İçeriğe göre boy alan kap: iç yükseklik ölçülür (ResizeObserver), dış kap o yüksekliğe yavaşça geçer (CSS height geçişi).
 * Büyürken içerik kırpılır, sıçrama olmaz; hareketi azalt tercihinde geçiş anlıktır (CSS).
 */
function AutoHeight({ children }: { children: ReactNode }) {
  const inner = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState<number>();
  useLayoutEffect(() => {
    const node = inner.current;
    if (!node) return;
    const measure = () => setHeight(node.offsetHeight);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return <div className={styles.autoHeight} style={{ height }}><div ref={inner} className={styles.autoInner}>{children}</div></div>;
}

/** "Sekiz adım" anlatımının sağ sütunu: yorum kartı + Qualytiq AI yanıt kartı; etkin adıma göre sade biçimde dolar. */
export function EngineStory({ active }: { active: number }) {
  const current = Math.min(Math.max(active, 0), ENGINE_STEPS.length - 1);
  const drafted = active >= 3;
  const ready = active >= ENGINE_STEPS.length - 1;
  return (
    <div className={styles.story}>
      <article className={styles.reviewCard}>
        <header>
          <span className={styles.avatar} aria-hidden="true">E</span>
          <span className={styles.who}><b>Elif K.</b><small>Temsilî örnek · paket servis</small></span>
          <span className={styles.stars} aria-label={`${ENGINE_SAMPLE.stars} yıldız`}>{[1, 2, 3, 4, 5].map((value) => <i key={value} data-on={value <= ENGINE_SAMPLE.stars || undefined} />)}</span>
        </header>
        <MarkedReview on={active >= 0} />
      </article>

      <div className={styles.replyCard} data-ready={ready || undefined}>
        <header>
          <b>Qualytiq AI</b>
          <span className={styles.status} data-ready={ready || undefined}>{ready ? <Check size={12} weight="bold" aria-hidden="true" /> : <i aria-hidden="true" />}{STATUS[active] ?? STATUS[0]}</span>
        </header>
        <div className={styles.progress} aria-hidden="true">{ENGINE_STEPS.map((item, index) => <span key={item.id} data-on={index <= active || undefined} />)}</div>
        {/* Kart içeriğe göre boy alır (boş yer tutmaz); içerik uzayınca yavaşça büyür. Kart üstten sabitlidir (engine.module.css
            .story), büyüme yalnız aşağı doğrudur: başlık, yorum kartı ve sayfa yerinden oynamaz. */}
        <AutoHeight>
          {drafted
            ? <m.p key="draft" className={styles.draft} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.4, delay: 0.15 }}>{ENGINE_DRAFT}</m.p>
            : <div className={styles.skeleton} aria-hidden="true"><span /><span /><span /></div>}
          <m.ul key={ENGINE_STEPS[current].id} className={styles.checks} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.3, delay: 0.1 }}>
            {(ENGINE_SAMPLE.steps[ENGINE_STEPS[current].id] ?? []).filter(([label]) => label !== "Taslak").map(([label, value]) => <li key={label}><Check size={12} weight="bold" aria-hidden="true" /><span>{label}</span><b>{(value ?? "").replace(" ✓", "")}</b></li>)}
          </m.ul>
          {ready ? <m.div className={styles.actions} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.35, delay: 0.2 }} aria-hidden="true"><span>Düzenle</span><span data-primary="">Onayla ve yayınla</span></m.div> : null}
        </AutoHeight>
      </div>
    </div>
  );
}
