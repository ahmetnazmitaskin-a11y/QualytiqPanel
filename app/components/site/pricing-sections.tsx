"use client";

import { useState } from "react";
import { ArrowRight, Building2, CheckCheck, CircleCheck, Clock3, CreditCard, Layers, Wallet } from "./icons";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { plans } from "@/lib/demo/operations-demo";
import { GradientCard } from "./gradient-card";
import { PLAN_PERKS, PriceValue } from "./home";
import { Reveal, SectionHead } from "./primitives";
import { NeverList } from "./widgets";
import site from "./site.module.css";
import ai from "./ai-sections.module.css";
import kit from "./kit.module.css";
import styles from "./pricing.module.css";

type Period = "monthly" | "yearly";
const money = (value: number) => value.toLocaleString("tr-TR", { minimumFractionDigits: value % 1 ? 2 : 0, maximumFractionDigits: 2 });

/*
 * Fiyatlandırma bölümleri (2026-12-05, sıfırdan; ana sayfa + Qualytiq AI teması). Veri lib/demo/operations-demo.ts › plans
 * (panelin fatura ekranıyla ortak). Dönem değişince yalnız rakamlar yerinde değişir; kart boyu ve sütun genişliği oynamaz
 * (iki alt satır aynı hücrede üst üste durur). En kapsamlı paket sitenin renkli kartıdır (GradientCard).
 */
export function PlanCards() {
  const [period, setPeriod] = useState<Period>("yearly");
  const paid = plans.filter((plan) => plan.id !== "trial");
  return (
    <section className={site.section} aria-labelledby="plans-title">
      <div className={site.container}>
        <div className={styles.plansHead}>
          <SectionHead id="plans-title" title="Dört paket, ihtiyacınıza göre" lead="Paketler AI yanıt hakkı, işletme, şube ve kullanıcı sayısı ile analiz derinliğinde ayrılır." />
          <SegmentedControl value={period} onValueChange={setPeriod} ariaLabel="Ödeme dönemi" options={[{ value: "monthly", label: "Aylık" }, { value: "yearly", label: <>Yıllık <span className={kit.glow}>· 2 ay hediye</span></> }]} />
        </div>
        <ul className={styles.plans}>
          {paid.map((plan, index) => {
            const custom = plan.monthly < 0;
            const perMonth = period === "monthly" ? plan.monthly : plan.yearly / 12;
            const body = (
              <>
                <p className={styles.audience}>{plan.audience}</p>
                <p className={styles.price}>
                  {custom ? <b>Teklif</b> : <><b><PriceValue value={perMonth} /></b><span>USD / ay</span></>}
                </p>
                <p className={styles.sub}>
                  {custom ? <span data-on="">Kuruma özel limit, SLA ve entegrasyon</span> : (
                    <>
                      <span data-on={period === "monthly" || undefined} aria-hidden={period !== "monthly" || undefined}>Yıllık ödemede {money(plan.yearly)} USD · 2 ay hediye</span>
                      <span data-on={period === "yearly" || undefined} aria-hidden={period !== "yearly" || undefined}>Yılda {money(plan.yearly)} USD olarak faturalanır</span>
                    </>
                  )}
                </p>
                <ul className={styles.features}>{plan.features.map((feature) => <li key={feature}><CircleCheck size={16} aria-hidden="true" />{feature}</li>)}</ul>
                <p className={styles.support}><Clock3 size={14} aria-hidden="true" />{plan.support}</p>
              </>
            );
            const cta = custom ? <a href="/iletisim?konu=enterprise">Teklif alın<ArrowRight size={16} aria-hidden="true" /></a> : <a href={`/signup?plan=${plan.id}&cycle=${period}`}>Ücretsiz başlayın<ArrowRight size={16} aria-hidden="true" /></a>;
            return (
              <Reveal as="li" key={plan.id} delay={index * 0.05} className={styles.cell}>
                {/* Her paket kendi gradyanında (app/palette.css --plan-*): Starter yeşil, Growth mavi, Pro mor, Enterprise gece mavisi. */}
                <GradientCard tone="violet" className={styles.plan} style={{ background: `var(--plan-${plan.id}, var(--plan-pro))` }} eyebrow={plan.highlight ? "En kapsamlı" : undefined}>
                  {plan.highlight ? null : <span className={styles.badgeSpace} aria-hidden="true" />}
                  <h3 className={styles.planName}>{plan.name}</h3>
                  {body}
                  <Button asChild variant="outline" className={`${styles.cta} ${styles.ctaLight}`}>{cta}</Button>
                </GradientCard>
              </Reveal>
            );
          })}
        </ul>
      </div>
    </section>
  );
}

/** Her pakette aynı olanlar (renkli kart) | ödeme ve fatura (üç beyaz kart). Metinler SSS ve ana sayfa fiyat bölümüyle aynıdır. */
export function PricingPromises() {
  return (
    <section className={site.section} aria-labelledby="promise-title" style={{ paddingTop: 0 }}>
      <div className={site.container}>
        <SectionHead id="promise-title" title="Her pakette aynı güvence" lead="Paket küçüldükçe güvenlik azalmaz; aşağıdakiler denemede de vardır." />
        <div className={styles.promise}>
          <Reveal className={styles.cell}>
            <GradientCard tone="ai" watermark={<CheckCheck />} eyebrow="Her pakette" title="Qualytiq AI güvenlik çizgisiyle gelir">
              <NeverList items={PLAN_PERKS} check />
              <p>Limit dolduğunda ek ücret kesilmez; uyarı gelir, isterseniz tek tıkla yükseltirsiniz.</p>
            </GradientCard>
          </Reveal>
          <ul className={styles.billing}>
            {[
              { icon: CreditCard, title: "Ödeme Paddle ile", body: "Kart bilgileriniz Qualytiq’e gelmez. Fatura ve vergi Paddle tarafından düzenlenir; fiyatlar USD’dir." },
              { icon: Wallet, title: "Yıllıkta 2 ay hediye", body: "Yıllık ödemede 12 ay yerine 10 aylık ücret ödersiniz." },
              { icon: Layers, title: "Paket değişikliği esnek", body: "Yükseltme hemen uygulanır, fark oransal tahsil edilir; düşürme dönem sonunda geçerli olur. Erken fesih cezası yoktur." },
            ].map(({ icon: Icon, title, body }, index) => (
              <Reveal as="li" key={title} delay={0.04 + index * 0.04} className={ai.path}>
                <span className={ai.pathIcon} data-tone="violet"><Icon size={18} aria-hidden="true" /></span>
                <h3>{title}</h3>
                <p>{body}</p>
              </Reveal>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

/** Enterprise çağrısı (renkli kart). */
export function EnterpriseBand() {
  const enterprise = plans.find((plan) => plan.id === "enterprise");
  return (
    <section className={site.section} aria-labelledby="enterprise-title" style={{ paddingTop: 0 }}>
      <div className={site.container}>
        <h2 id="enterprise-title" className="sr-only">Enterprise</h2>
        <GradientCard tone="midnight" watermark={<Building2 />} eyebrow="Enterprise" title="Zincirler için özel roller, SLA ve teklif" className={styles.enterprise}>
          <p>{enterprise?.audience}. {enterprise?.description}</p>
          <NeverList items={enterprise?.features ?? []} check />
          <Button asChild variant="outline" className={`${styles.cta} ${styles.ctaLight}`}><a href="/iletisim?konu=enterprise">Teklif alın<ArrowRight size={16} aria-hidden="true" /></a></Button>
        </GradientCard>
      </div>
    </section>
  );
}
