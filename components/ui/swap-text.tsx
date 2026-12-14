"use client";

/*
 * SwapText — metin değişince kelime kelime geçiş (2026-12-14, merlin.computer başlık efektinden uyarlandı).
 * Eski kelimeler sırayla bulanıklaşıp yukarı kayarak çıkar (220 ms, 14 ms aralık); yenileri bulanık ve biraz
 * aşağıdan netleşerek gelir (380 ms, 90 ms + 22 ms aralık; Yorumlar için hızlandırıldı). Kapsayıcı yeniden kurulmaz; yalnız yazı değişir.
 * Uzun metinde gecikme 16. kelimede sabitlenir (yüzlerce kelime sırayla beklemez). reduced-motion'da anlık değişir.
 */

import { Fragment, useLayoutEffect, useRef, type ReactNode } from "react";
import { useReducedMotion } from "@/lib/use-reduced-motion";
import { cn } from "@/lib/utils";
import styles from "./swap-text.module.css";

const OUT = "cubic-bezier(.4, 0, 1, 1)";
const IN = "cubic-bezier(.23, 1, .32, 1)";
const STAGGER_CAP = 16;

/** Metni kelimelere böler; boşluk kelimeye eklenir, satır sonu ayrı işaretlenir. */
function tokens(text: string) {
  const out: { word: string; br: boolean }[] = [];
  for (const part of text.split(/(\s+)/)) {
    if (!part) continue;
    if (/^\s+$/.test(part)) {
      const breaks = (part.match(/\n/g) ?? []).length;
      if (breaks) for (let index = 0; index < breaks; index += 1) out.push({ word: "", br: true });
      else if (out.length && !out.at(-1)!.br) out.at(-1)!.word += part;
      continue;
    }
    out.push({ word: part, br: false });
  }
  return out;
}

function renderWords(text: string): ReactNode {
  return tokens(text).map((token, index) => token.br ? <br key={index} /> : <i key={index}>{token.word}</i>);
}

export function SwapText({ text, className }: { text: string; className?: string }) {
  const root = useRef<HTMLSpanElement>(null);
  const previous = useRef(text);
  const reducedMotion = useReducedMotion();

  useLayoutEffect(() => {
    const box = root.current;
    const old = previous.current;
    previous.current = text;
    if (!box || old === text || reducedMotion || typeof box.animate !== "function") return;

    // Eski metnin bir kopyası üstte kalır ve kelime kelime çıkar; sonra silinir.
    const ghost = document.createElement("span");
    ghost.className = styles.ghost;
    ghost.setAttribute("aria-hidden", "true");
    for (const token of tokens(old)) {
      if (token.br) { ghost.append(document.createElement("br")); continue; }
      const word = document.createElement("i");
      word.textContent = token.word;
      ghost.append(word);
    }
    box.append(ghost);
    const oldWords = [...ghost.querySelectorAll("i")];
    oldWords.forEach((word, index) => word.animate(
      [{ opacity: 1, filter: "blur(0)", transform: "none" }, { opacity: 0, filter: "blur(10px)", transform: "translateY(-10px)" }],
      { duration: 220, delay: Math.min(index, STAGGER_CAP) * 14, easing: OUT, fill: "forwards" },
    ));
    const timer = window.setTimeout(() => ghost.remove(), 220 + Math.min(oldWords.length, STAGGER_CAP) * 14 + 40);

    box.querySelectorAll<HTMLElement>(`:scope > .${styles.line} > i`).forEach((word, index) => word.animate(
      [{ opacity: 0, filter: "blur(10px)", transform: "translateY(12px)" }, { opacity: 1, filter: "blur(0)", transform: "none" }],
      { duration: 380, delay: 90 + Math.min(index, STAGGER_CAP) * 22, easing: IN, fill: "backwards" },
    ));
    return () => { window.clearTimeout(timer); ghost.remove(); };
  }, [text, reducedMotion]);

  return (
    <span ref={root} className={cn(styles.root, className)}>
      <span className={styles.line}><Fragment key={text}>{renderWords(text)}</Fragment></span>
    </span>
  );
}
