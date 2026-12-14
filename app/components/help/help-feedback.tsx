"use client";

import { useEffect, useState } from "react";
import { Check, Mail, ThumbsDown, ThumbsUp } from "../site/icons";
import { Button } from "@/components/ui/button";
import styles from "./help.module.css";

const KEY = "qualytiq:help-feedback:v1";

/**
 * "Bu rehber yardımcı oldu mu?" — yanıt bu tarayıcıda hatırlanır ve sunucuya iletilir (/api/public/help-feedback; ağ başına
 * günde bir oy). Gönderim arka plandadır: sunucuya ulaşılamasa da teşekkür görünür. "Hayır" destek ekibine yazma yolunu açar.
 */
export function HelpFeedback({ slug }: { slug: string }) {
  const [answer, setAnswer] = useState<"yes" | "no" | null>(null);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      try {
        const stored = JSON.parse(window.localStorage.getItem(KEY) ?? "{}") as Record<string, "yes" | "no">;
        setAnswer(stored[slug] ?? null);
      } catch { /* depolama kapalı */ }
    });
    return () => window.cancelAnimationFrame(frame);
  }, [slug]);

  const choose = (value: "yes" | "no") => {
    setAnswer(value);
    void fetch("/api/public/help-feedback", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ slug, helpful: value === "yes" }), keepalive: true }).catch(() => undefined);
    try {
      const stored = JSON.parse(window.localStorage.getItem(KEY) ?? "{}") as Record<string, string>;
      window.localStorage.setItem(KEY, JSON.stringify({ ...stored, [slug]: value }));
    } catch { /* depolama kapalı */ }
  };

  return (
    <div className={styles.feedback} role="group" aria-label="Rehber geri bildirimi">
      {answer ? (
        <>
          <span className={styles.feedbackDone} role="status"><Check size={16} aria-hidden="true" />{answer === "yes" ? "Teşekkürler, yardımcı olabildiğimize sevindik." : "Teşekkürler. Neyin eksik kaldığını destek ekibine yazarsanız bu rehberi birlikte iyileştiririz."}</span>
          {answer === "no" ? <Button asChild variant="outline"><a href={`mailto:destek@qualytiq.com?subject=${encodeURIComponent(`Rehber geri bildirimi: ${slug}`)}`}><Mail size={16} aria-hidden="true" />Destek ekibine yaz</a></Button> : null}
        </>
      ) : (
        <>
          <span>Bu rehber yardımcı oldu mu?</span>
          <Button type="button" variant="outline" onClick={() => choose("yes")}><ThumbsUp size={16} aria-hidden="true" />Evet</Button>
          <Button type="button" variant="outline" onClick={() => choose("no")}><ThumbsDown size={16} aria-hidden="true" />Hayır</Button>
        </>
      )}
    </div>
  );
}
