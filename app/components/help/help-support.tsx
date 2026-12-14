"use client";

import Link from "next/link";
import { Clock3, EnvelopeSimple, MessageSquareText } from "../site/icons";
import { Button } from "@/components/ui/button";
import { useAuthStatus } from "@/lib/customer/client";
import { SUPPORT_SUGGESTIONS } from "@/lib/bots/support-meta";
import { Reveal, SectionHead } from "../site/primitives";
import { GradientCard } from "../site/gradient-card";
import { askHelpChat } from "./help-chat";
import site from "../site/site.module.css";
import trust from "../site/trust.module.css";
import styles from "../site/company.module.css";

const SUPPORT_TIMES = [["Starter", "48 saat"], ["Growth", "24 saat"], ["Pro", "12 saat"], ["Enterprise", "SLA"]];

/** "Bulamadınız mı?" — Qubi (renkli kart) ve destek ekibi (beyaz kart). Yardım ana sayfası ve konu sayfaları ortak kullanır. */
export function HelpSupport({ prompts = SUPPORT_SUGGESTIONS.slice(0, 3) }: { prompts?: string[] }) {
  // Destek talebi Hesabım içindedir; yalnız oturum açmış ziyaretçiye gösterilir.
  const signedIn = useAuthStatus() === "signed-in";
  return (
    <section className={site.section} aria-labelledby="support-title" style={{ paddingTop: 0 }}>
      <div className={site.container}>
        <SectionHead id="support-title" title="Bulamadınız mı?" lead="Önce Qubi’ye sorun; çözemediğinde ekibimiz devralır." />
        <div className={trust.pair}>
          <Reveal className={styles.cell}>
            <GradientCard tone="ai" watermark={<MessageSquareText />} eyebrow="Qubi" title="Rehberlere bakarak yanıtlar">
              <p>İlgili sayfayı da gösterir. Hesabınızdaki verilere erişmez.</p>
              <div className={styles.suggest}>
                {prompts.map((question) => <button type="button" key={question} onClick={() => askHelpChat(question)}>{question}</button>)}
              </div>
            </GradientCard>
          </Reveal>
          <Reveal delay={0.05} className={trust.whiteCard}>
            <h3 className={site.h3}>Destek ekibine yazın</h3>
            <p className={site.body} style={{ margin: 0 }}>İlk yanıt süresi paketinize göre:</p>
            <dl className={styles.times}>{SUPPORT_TIMES.map(([plan, time]) => <div key={plan}><dt>{plan}</dt><dd><Clock3 size={14} aria-hidden="true" />{time}</dd></div>)}</dl>
            <div className={styles.teamActions}>
              <Button asChild variant="outline"><a href="mailto:destek@qualytiq.com"><EnvelopeSimple size={16} aria-hidden="true" />destek@qualytiq.com</a></Button>
              {signedIn ? <Button asChild variant="ghost"><Link href="/account/support">Destek talebi oluştur</Link></Button> : null}
            </div>
          </Reveal>
        </div>
      </div>
    </section>
  );
}
