"use client";

import { plans } from "@/lib/demo/operations-demo";
import { ENGINE_SAMPLE, NEVER_DO, OUTCOMES } from "@/lib/site/content";
import { ArrowRight, Ban, BookOpenCheck, Brain, Check, CircleSlash, FileText, Fingerprint, Flag, Languages, Lock, MessageSquareQuote, PenLine, Plug, Send, ShieldAlert, ShieldCheck, X, type SiteIcon } from "./icons";
import { GradientCard } from "./gradient-card";
import { NeverList } from "./widgets";
import { EvidenceCard, PlatformGrid } from "./sections";
import { Reveal, SectionHead } from "./primitives";
import site from "./site.module.css";
import { ENGINE_DRAFT as DRAFT } from "./engine-story";
import styles from "./ai-sections.module.css";

/*
 * Qualytiq AI sayfasının sade anlatım bölümleri. Teknik şema yerine ürünün kendisi gösterilir: bir yorum kartı ve altında
 * Qualytiq AI'ın yanıt kartı, adım adım dolar. Bütün örnekler "Temsilî örnek" etiketlidir; gerçek çıktı canlı denemededir.
 */

/* ------------------------------------------------------------------ Dört yol */

const PATH_LOOK: Record<string, { icon: SiteIcon; tone: string }> = {
  auto: { icon: Send, tone: "teal" }, draft: { icon: PenLine, tone: "violet" }, blocked: { icon: ShieldAlert, tone: "rose" }, none: { icon: CircleSlash, tone: "slate" },
};

export function PathsSection() {
  return (
    <section className={site.section} aria-labelledby="decision-title">
      <div className={site.container}>
        <SectionHead id="decision-title" title="Dört yol, her birinin kuralı belli" lead="Qualytiq AI her yorum için bu dört yoldan birini seçer ve nedenini yazar." />
        <ul className={styles.paths}>
          {OUTCOMES.map((outcome, index) => {
            const { icon: Icon, tone } = PATH_LOOK[outcome.id] ?? PATH_LOOK.draft;
            return (
              <Reveal as="li" key={outcome.id} delay={index * 0.05} className={styles.path} >
                <span className={styles.pathIcon} data-tone={tone}><Icon size={20} aria-hidden="true" /></span>
                <h3>{outcome.label}</h3>
                <p className={styles.pathWhen} data-tone={tone}>{outcome.short}</p>
                <p>{outcome.body}</p>
              </Reveal>
            );
          })}
        </ul>
      </div>
    </section>
  );
}

/* ------------------------------------------------- Kalıp yanıt ↔ Qualytiq yanıtı */

export function CompareSection() {
  return (
    <section className={site.section} aria-labelledby="compare-title">
      <div className={site.container}>
        <SectionHead id="compare-title" title="Her yoruma kendi yanıtı" lead="Aynı yoruma iki yanıt. Okuyan bir sonraki müşteri farkı hemen görür." />
        <Reveal className={styles.compare}>
          <p className={styles.compareReview}><span>Temsilî örnek · 2 yıldız</span>“{ENGINE_SAMPLE.review}”</p>
          <div className={styles.compareGrid}>
            <div className={styles.compareCard} data-kind="template">
              <span className={styles.compareLabel}><FileText size={15} aria-hidden="true" />Kalıp yanıt</span>
              <p>Değerli müşterimiz, geri bildiriminiz için teşekkür ederiz. Yaşadığınız olumsuzluk için özür dileriz. Sizi tekrar ağırlamaktan mutluluk duyarız.</p>
              <ul>{["Yorumdaki hiçbir ayrıntıya değinmiyor", "Her yoruma aynı metin gidiyor", "Telefon sorununu sahiplenmiyor"].map((item) => <li key={item}><X size={12} weight="bold" aria-hidden="true" />{item}</li>)}</ul>
            </div>
            <div className={styles.compareCard} data-kind="qualytiq">
              <span className={styles.compareLabel}><PenLine size={15} aria-hidden="true" />Qualytiq AI taslağı</span>
              <p>{DRAFT}</p>
              <ul>{["Gecikmeye ve soğuk yemeğe değiniyor", "Ulaşılamayan telefonu sahipleniyor", "Yetkisiz söz vermeden adım söylüyor"].map((item) => <li key={item}><Check size={12} weight="bold" aria-hidden="true" />{item}</li>)}</ul>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------- Sizin sesiniz */

const VOICE: { icon: SiteIcon; title: string; body: string; wide?: boolean }[] = [
  { icon: MessageSquareQuote, title: "Sizin tonunuz", body: "Samimi ya da kurumsal; siz ya da sen; imza ve emoji tercihi.", wide: true },
  { icon: BookOpenCheck, title: "Sizin bilgileriniz", body: "Saat, hizmet, iletişim kanalı yalnız sizin kaydınızdan." },
  { icon: Brain, title: "Bellek", body: "Önceki yanıtları hatırlar, tekrar etmez." },
  { icon: Fingerprint, title: "Yasaklı ifadeler", body: "Asla geçmemesi gerekenler ve rakip adları." },
  { icon: Languages, title: "60 dil", body: "Yorumun dilinde yanıt; varsayılan Türkçe." },
];

export function VoiceSection() {
  return (
    <section className={site.section} aria-labelledby="voice-title">
      <div className={site.container}>
        <SectionHead id="voice-title" title="Sizin gibi konuşur, sizin bildiğinizi söyler" />
        <ul className={styles.voice}>
          {VOICE.map(({ icon: Icon, title, body, wide }, index) => (
            <Reveal as="li" key={title} delay={index * 0.04} className={`${styles.path} ${wide ? styles.voiceWide : ""}`}>
              <span className={styles.pathIcon} data-tone="violet"><Icon size={20} aria-hidden="true" /></span>
              <h3>{title}</h3>
              <p>{body}</p>
            </Reveal>
          ))}
        </ul>
      </div>
    </section>
  );
}

/* ---------------------------------------------------------- Gerekçeli karar */

export function ReasonSection() {
  return (
    <section className={site.section} aria-labelledby="reason-title">
      <div className={site.container}>
        <SectionHead id="reason-title" title="Her kararın gerekçesi yazılı" lead="Bir yanıt neden yayınlandı, neden durdu; Qualytiq AI bunu düz Türkçeyle söyler ve kayda geçirir. Kırmızı çizgiler ve iç test sonucu da aynı kayda dayanır." />
        <Reveal className={styles.reason}>
          <div className={styles.reasonCopy}>
            <ul className={styles.reasonList}>
              {[["Neden durdu", "Kararın sebebi tek cümleyle, teknik kod olmadan."], ["Ne yapmalısınız", "Bir sonraki adım açıkça yazılır."], ["Değiştirilemez kayıt", "Her karar ve sonraki her insan eylemi yalnız eklenebilen kayıtta durur."]].map(([title, body]) => (
                <li key={title}><Check size={14} weight="bold" aria-hidden="true" /><span><b>{title}</b>{body}</span></li>
              ))}
            </ul>
          </div>
          <div className={styles.reasonCard} aria-label="Temsilî karar kartı">
            <header><span className={styles.locked}><Lock size={13} weight="bold" aria-hidden="true" />Durduruldu · Hukuki süreç</span><small>Temsilî örnek</small></header>
            <p className={styles.reasonQuote}>“Ürün kırık geldi, iade talebim iki haftadır yanıtsız. Yoksa tüketici hakem heyetine başvuracağım.”</p>
            <dl>
              <div><dt>Neden durdu</dt><dd>Yorumda şikâyet kurumuna başvuru niyeti var. Hukuki süreç içeren yorumlar otomatik yanıtlanmaz.</dd></div>
              <div><dt>Ne yapmalısınız</dt><dd>İade kaydını kontrol edin; yanıtı sorumlunuzla birlikte yazın.</dd></div>
              <div><dt>Kayıt</dt><dd>Karar, model ve politika sürümüyle kaydedildi.</dd></div>
            </dl>
          </div>
          <div className={styles.reasonFoot}>
            <GradientCard tone="rose" watermark={<Ban />} eyebrow="Kırmızı çizgiler" title="Qualytiq AI'ın asla yapmadıkları">
              <NeverList items={NEVER_DO.map((item) => item.title)} />
            </GradientCard>
            <EvidenceCard />
          </div>
        </Reveal>
      </div>
    </section>
  );
}

/* --------------------------------------------------------------- Platformlar */

export function AiPlatformsSection() {
  return (
    <section className={site.section} aria-labelledby="platforms-title">
      <div className={site.container}>
        <SectionHead id="platforms-title" title="Her platformda, o platformun kuralıyla" lead="Qualytiq AI yanıtı yazarken platformun içerik kuralını da gözetir; hangi yanıtın nasıl yayınlandığını size açıkça söyler." />
        <PlatformGrid />
      </div>
    </section>
  );
}

/* ---------------------------------------------------- Kurulum ve AI yanıt hakkı */

const SETUP = [
  { title: "Platformlarınızı bağlayın", body: "Google, Trustpilot, Tripadvisor, Booking.com ve Hotels.com hesabınızı bir kez bağlarsınız; yeni yorumlar kendiliğinden gelir." },
  { title: "Marka sesini ayarlayın", body: "Ton, hitap, imza, yasaklı ifadeler ve işletme bilgileriniz; Qualytiq AI yanıtı bunlara göre yazar." },
  { title: "Yayın modunu seçin", body: "Her yanıt önce onayınıza gelir. Growth ve üzeri pakette, riskli olmayan yorumlar için kontrollü otomatik yayın açılabilir." },
];

const SETUP_TONES = ["violet", "ocean", "teal"] as const;
const SETUP_ICONS = [Plug, PenLine, ShieldCheck];

export function SetupSection() {
  return (
    <section className={site.section} aria-labelledby="setup-title">
      <div className={site.container}>
        <SectionHead id="setup-title" title="Üç adımda başlarsınız" lead="Kurulum için teknik bilgi gerekmez; ilk taslaklar aynı gün kuyruğunuza düşer." />
        {/* "Kırmızı çizgiler" kartıyla aynı gradyan kart dili; her adım kendi tonunda. */}
        <ol className={styles.setup}>
          {SETUP.map((step, index) => {
            const Icon = SETUP_ICONS[index];
            return (
              <Reveal as="li" key={step.title} delay={index * 0.05} className={styles.setupItem}>
                <GradientCard tone={SETUP_TONES[index]} watermark={<Icon />} eyebrow={String(index + 1).padStart(2, "0")} title={step.title}>
                  <p>{step.body}</p>
                </GradientCard>
              </Reveal>
            );
          })}
        </ol>
        <Reveal className={styles.quota}>
          <p className={styles.quotaHead}><b>Paketlerde AI yanıt hakkı</b><a className={site.textLink} href="/fiyatlandirma">Paketleri karşılaştırın<ArrowRight size={15} aria-hidden="true" /></a></p>
          <dl>
            {plans.map((plan) => <div key={plan.id}><dt>{plan.name}</dt><dd>{plan.aiReplies}</dd></div>)}
          </dl>
        </Reveal>
      </div>
    </section>
  );
}

/* ========================================================= İhlal ve kaldırma talebi */

/*
 * Motorun REMOVAL_REQUEST / ihlal sonuçları (lib/reviews/policy.ts: B02, B03, B07, B09, D09, E12): yanıt yazılmaz, panelde gerekçe
 * ve "platforma kaldırma talebi" önerisi görünür; Google için bildirim sayfası bağlantısı eklenir. Bildirim otomatik gönderilmez,
 * kaldırma kararı platformundur; metin bunun ötesinde bir şey vaat etmez.
 */
const REMOVAL_STEPS: { icon: SiteIcon; tone: string; title: string; body: string }[] = [
  { icon: Flag, tone: "rose", title: "Qualytiq ihlali ayırır", body: "Spam ve reklam, nefret söylemi, kişisel veri ya da koordineli yorum saldırısı şüphesi taşıyan yorum ayrı bir sonuçla işaretlenir." },
  { icon: FileText, tone: "violet", title: "Yanıt yazılmaz, gerekçe gelir", body: "Yanıt, yorumu öne çıkarabilir; bu yüzden taslak üretilmez. Panelde nedeni ve önerilen adımı görürsünüz; Google için bildirim sayfasının bağlantısı da yanındadır." },
  { icon: Send, tone: "teal", title: "Kaldırma talebini siz iletirsiniz", body: "Bildirim sizin adınıza otomatik gönderilmez; talebi platformda siz açarsınız. Yorumun kaldırılıp kaldırılmayacağına platform karar verir." },
];
const REMOVAL_TYPES = ["Spam / reklam", "Nefret söylemi / müstehcenlik", "Kişisel veri", "Özel nitelikli kişisel veri", "Koordineli yorum saldırısı şüphesi", "Platform kuralına aykırı içerik"];

export function RemovalSection() {
  return (
    <section className={site.section} aria-labelledby="removal-title">
      <div className={site.container}>
        <SectionHead id="removal-title" title="Kurala aykırı yoruma yanıt değil, kaldırma talebi" lead="Her olumsuz yorum yanıt beklemez. Platform kurallarını ihlal eden yorumları Qualytiq ayırır ve platformdan kaldırılmasını talep edebileceğinizi size bildirir." />
        <ol className={styles.setup}>
          {REMOVAL_STEPS.map((step, index) => {
            const Icon = step.icon;
            return (
              <Reveal as="li" key={step.title} delay={index * 0.05} className={styles.path}>
                <span className={styles.pathIcon} data-tone={step.tone}><Icon size={20} aria-hidden="true" /></span>
                <h3>{step.title}</h3>
                <p>{step.body}</p>
              </Reveal>
            );
          })}
        </ol>
        <Reveal className={styles.quota}>
          <p className={styles.quotaHead}><b>Kaldırma talebi önerilen ihlaller</b></p>
          <ul className={styles.removalTypes}>{REMOVAL_TYPES.map((type) => <li key={type}>{type}</li>)}</ul>
        </Reveal>
      </div>
    </section>
  );
}
