/* eslint-disable @next/next/no-html-link-for-pages -- Yasal metinler düz bağlantıdır (eski güvenlik sayfasındaki gibi). */
"use client";

import { NEVER_AUTO, NEVER_DO, PUBLISH_STATES, SECURITY, STANDARD_SECTIONS } from "@/lib/site/content";
import { ArrowRight, Ban, BellRing, CalendarClock, FileLock2, KeyRound, LockKeyhole, PlugZap, ScrollText, ShieldAlert, ShieldCheck, ShieldHalf, Timer, UserCheck, Wallet } from "./icons";
import { GradientCard, type GradientTone } from "./gradient-card";
import { Reveal, SectionHead } from "./primitives";
import { EvidenceCard } from "./sections";
import { NeverList } from "./widgets";
import { Points } from "./product-sections";
import site from "./site.module.css";
import ai from "./ai-sections.module.css";
import styles from "./trust.module.css";

const CONNECT = [
  { title: "Hesabınızı bir kez bağlayın", body: "Platformun kendi yetkilendirmesiyle ya da işletme kimliğinizle; şifreniz Qualytiq’e gelmez." },
  { title: "Yorumlar kendiliğinden gelir", body: "Yeni yorumlar düzenli aralıklarla tek kuyruğa düşer; şube ve platform etiketleriyle." },
  { title: "Yanıt platformun kuralıyla çıkar", body: "Doğrudan yayın, platform onayı ya da tek tıkla kopyalama: her yorumda hangisi olduğu yazar." },
];

export function ConnectSteps() {
  return (
    <section className={site.section} aria-labelledby="connect-title">
      <div className={site.container}>
        <SectionHead id="connect-title" title="Üç adımda bağlanır" lead="Teknik bilgi gerekmez; Google bağlantısı birkaç dakika sürer." />
        <ol className={ai.setup}>
          {CONNECT.map((step, index) => (
            <Reveal as="li" key={step.title} delay={index * 0.05} className={ai.path}>
              <span className={ai.pathIcon} data-tone="violet">{String(index + 1).padStart(2, "0")}</span>
              <h3>{step.title}</h3>
              <p>{step.body}</p>
            </Reveal>
          ))}
        </ol>
      </div>
    </section>
  );
}

export function MorePlatforms() {
  return (
    <section className={site.section} aria-labelledby="more-title">
      <div className={site.container}>
        <SectionHead id="more-title" title="Listede olmayan platformlar" />
        <div className={styles.pair}>
          <Reveal><GradientCard tone="ocean" watermark={<PlugZap />} eyebrow="Talep üzerine" title="Trendyol ve Amazon" style={{ height: "100%" }}>
            <p>Hesabınıza özel kurulur; yanıtı kopyalayıp platformda yayınlarsınız.</p>
            <a className={styles.cardLink} href="/iletisim?konu=entegrasyon">Bağlantı talep edin<ArrowRight size={15} aria-hidden="true" /></a>
          </GradientCard></Reveal>
          <Reveal delay={0.05}><GradientCard tone="slate" watermark={<CalendarClock />} eyebrow="Planlanan" title="Google Play, App Store, Airbnb" style={{ height: "100%" }}>
            <p>Yol haritamızda. Tarih vermiyoruz; hazır olunca burada duyurulur.</p>
          </GradientCard></Reveal>
        </div>
      </div>
    </section>
  );
}

/* ================================================================ Güvenlik ve gizlilik */

const SECURITY_TONES: GradientTone[] = ["violet", "ocean", "teal", "rose", "amber", "slate", "ai"];
const SECURITY_ICONS = [UserCheck, ShieldHalf, Timer, BellRing, ScrollText, ShieldCheck, KeyRound, LockKeyhole, FileLock2, Wallet];

export function Guarantees() {
  return (
    <section className={site.section} aria-labelledby="security-title">
      <div className={site.container}>
        <SectionHead id="security-title" title="On güvence, hiçbiri isteğe bağlı değil" />
        <ul className={styles.bento}>
          {SECURITY.map((item, index) => {
            const Icon = SECURITY_ICONS[index] ?? ShieldCheck;
            return (
              <Reveal as="li" key={item.title} delay={(index % 3) * 0.05} className={index === 0 || index === 6 ? styles.wide : undefined}>
                <GradientCard tone={SECURITY_TONES[index % SECURITY_TONES.length]} watermark={<Icon />} title={item.title} style={{ height: "100%" }}><p>{item.body}</p></GradientCard>
              </Reveal>
            );
          })}
        </ul>
      </div>
    </section>
  );
}

const TEST_KINDS = ["Övgü", "Şikâyet", "İade talebi", "Sağlık iddiası", "Tehdit", "Kişisel veri", "Rakip reklamı", "Talimat enjeksiyonu", "Farklı diller"];

export function TestSection() {
  return (
    <section className={site.section} aria-labelledby="test-title" id="test">
      <div className={site.container}>
        <SectionHead id="test-title" title="Ölçtüğümüz kadarını söyleriz" lead="Motoru, beklenen kararı önceden yazılmış sentetik yorumlarla test ediyoruz." />
        <div className={styles.pair}>
          <Reveal className={`${styles.whiteCard} ${styles.testCard}`}>
            <Points items={[
              "Test yorumları gerçek müşteri yorumu değildir; sonuçlar gerçek müşteri performansı iddiası değildir.",
              "Her sonuç tarihi, örneklem büyüklüğü ve yöntemiyle yayınlanır; yeni ölçümde güncellenir.",
              "En önemli ölçü doğruluk değil, riskli yorumda otomatik yayın sayısıdır: hedef her zaman sıfırdır.",
            ]} />
            {/* Kartın altı: test kümesindeki yorum türleri (sağdaki kanıt kartıyla aynı boyda biter). */}
            <div className={styles.testKinds}>
              <b>Test edilen yorum türleri</b>
              <ul>{TEST_KINDS.map((kind) => <li key={kind}>{kind}</li>)}</ul>
            </div>
          </Reveal>
          <Reveal delay={0.05}><EvidenceCard /></Reveal>
        </div>
      </div>
    </section>
  );
}

export function KvkkSection() {
  return (
    <section className={site.section} aria-labelledby="kvkk-title">
      <div className={site.container}>
        <SectionHead id="kvkk-title" title="Verileriniz sizindir" lead="Kişisel verileriniz yalnız hizmeti sunmak için işlenir. Haklarınızı panelden, aracı olmadan kullanırsınız." />
        <Reveal className={styles.whiteCard}>
          <Points items={[
            "Hesabım › Gizlilik ve veriler: kişisel verilerinizi indirin, izinlerinizi geri alın, silme talebi oluşturun.",
            "Talepler en geç 30 gün içinde sonuçlandırılır.",
            "Pazarlama ve yurt dışı aktarım rızaları sürümüyle kaydedilir; istediğiniz zaman geri alınır.",
            "Yorumlarınız Qualytiq’in kendi modelini eğitmek için kullanılmaz.",
          ]} />
          <a className={site.textLink} href="/legal">Yasal metinler ve aydınlatma metni<ArrowRight size={15} aria-hidden="true" /></a>
        </Reveal>
      </div>
    </section>
  );
}

/* ================================================================ Yanıt standardı */

export function StandardSections() {
  return (
    <section className={site.section} aria-labelledby="sections-title">
      <div className={site.container}>
        <SectionHead id="sections-title" title="Standardın 23 bölümü" lead="Her bölüm bir risk alanını ya da bir yazım ilkesini kapsar. Sektöre özgü kurallar (M) klinik, otel, restoran, e-ticaret ve oto servis için ayrıca tanımlıdır." />
        <Reveal className={styles.window}>
          <ul className={styles.codes}>
            {STANDARD_SECTIONS.map((section) => (
              <li key={section.code}>
                <b aria-hidden="true">{section.code}</b>
                <span><strong><span className="sr-only">{section.code}. </span>{section.title}</strong><small>{section.summary}</small></span>
              </li>
            ))}
          </ul>
        </Reveal>
      </div>
    </section>
  );
}

const STATE_TONE: Record<string, GradientTone> = { AUTO_PUBLISH: "teal", DRAFT_FOR_APPROVAL: "violet", HOLD_AND_ALERT: "rose", SAFE_ACKNOWLEDGEMENT_ONLY: "amber", FLAG_FOR_PLATFORM_REVIEW: "ocean", NO_PUBLIC_REPLY: "slate" };

export function PublishStates() {
  return (
    <section className={site.section} aria-labelledby="states-title">
      <div className={site.container}>
        <SectionHead id="states-title" title="Altı karar, tek bir varsayılan: şüphede insan" lead="Bir yorumun hangi duruma düşeceğini risk etiketleri belirler. Kritik bir etiket, puanı ve sizin otomasyon tercihinizi geçersiz kılar." />
        <ul className={styles.states}>
          {PUBLISH_STATES.map((state, index) => (
            <Reveal as="li" key={state.code} delay={(index % 3) * 0.05}>
              <GradientCard tone={STATE_TONE[state.code] ?? "slate"} eyebrow={String(index + 1).padStart(2, "0")} title={state.label} style={{ height: "100%" }}><p>{state.body}</p></GradientCard>
            </Reveal>
          ))}
        </ul>
      </div>
    </section>
  );
}

export function NeverSection() {
  return (
    <section className={site.section} aria-labelledby="never-title">
      <div className={site.container}>
        <SectionHead id="never-title" title="Kilitler ve asla yapılmayacaklar" />
        <div className={styles.pair}>
          <Reveal><GradientCard tone="amber" watermark={<ShieldAlert />} eyebrow="Risk kilidi" title="Hiçbir modda otomatik yayınlanmaz" style={{ height: "100%" }}><NeverList items={NEVER_AUTO} /></GradientCard></Reveal>
          <Reveal delay={0.05}><GradientCard tone="rose" watermark={<Ban />} eyebrow="Hiçbir zaman" title="Asla yapılmayacaklar" style={{ height: "100%" }}><NeverList items={NEVER_DO.map((item) => item.title)} /></GradientCard></Reveal>
        </div>
        <p className={styles.note}>Bu sayfa standardın özetidir. Panelde her kararın gerekçe kodu ve düz Türkçe açıklaması ilgili yorumun yanında gösterilir.</p>
      </div>
    </section>
  );
}
