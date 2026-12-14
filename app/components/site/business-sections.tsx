/* eslint-disable @next/next/no-html-link-for-pages -- tanıtım sitesi sayfaları düz bağlantıyla açılır (site-shell ile aynı). */
import Image from "next/image";
import { ArrowRight, LayoutGrid, Sparkles } from "./icons";
import { GradientCard, Glass } from "./gradient-card";
import { BusinessIcon } from "./business-icons";
import { softTone } from "./business-card";
import { PlatformMark, Stars } from "./home-kit";
import { PLATFORM_LABEL, businessPhoto, type Business, type PlatformId, type Tone } from "@/lib/site/businesses";
import styles from "./business.module.css";

/*
 * Çözümler › işletme sayfalarının ortak parçaları (2026-12-05): hero görseli, Tüm işletmeler kartı ve ayrıntı bölümleri. İşletme kartı
 * business-card.tsx'te (istemci dizini veri dosyasını paketlemesin diye ayrı). Örnek yorum ve yanıtlar "Temsilî örnek" etiketlidir.
 */

/**
 * İşletme sayfası hero görseli: işletmeye özel fotoğraf (CC0, temsilî) + üzerine binen temsilî yorum kartı ve Qualytiq AI
 * taslağı + grup tonunda işletme rozeti. Sabit düzen, döngüsüz; içerik değişse de kutu oynamaz.
 */
export function BusinessHeroVisual({ item, tone, platform, auto }: { item: Business; tone: Tone; platform: PlatformId; auto: "kisa" | "kapali" }) {
  const autoOk = auto === "kisa" && item.sample.stars >= 4;
  return (
    <figure className={styles.hero} aria-label={`${item.name} için temsilî yorum ve Qualytiq AI yanıt taslağı`}>
      <span className={styles.heroPhoto}>
        <Image src={businessPhoto(item.slug)} alt="" width={720} height={450} sizes="(max-width: 900px) 100vw, 460px" priority unoptimized />
        <span className={styles.heroBadge} data-tone={softTone(tone)}><BusinessIcon name={item.icon} size={28} weight="duotone" aria-hidden="true" /></span>
      </span>
      <div className={styles.review}>
        <div className={styles.reviewHead}>
          <PlatformMark name={PLATFORM_LABEL[platform]} size={14} />
          <b>{item.sample.author}</b>
          <Stars value={item.sample.stars} size={12} />
        </div>
        <p>“{item.sample.text}”</p>
      </div>
      <div className={styles.reply}>
        <div className={styles.replyHead}>
          <span><Sparkles size={14} aria-hidden="true" />Qualytiq AI taslağı</span>
          <em data-state={autoOk ? "ready" : "review"}>{autoOk ? "Otomatik yayına uygun" : "Onayınıza gelir"}</em>
        </div>
        <p>{item.sample.reply}</p>
      </div>
      <figcaption className={styles.heroNote}>Temsilî örnek ve görsel</figcaption>
    </figure>
  );
}

/**
 * "Tüm işletmeler" kartı: öne çıkan kartlarla aynı renkli kart (GradientCard), camda ikon mozaiği. Kartın tamamı bağlantı.
 * Çözümler'in öne çıkanlar sırasında ve işletme sayfalarının "Benzer işletmeler" sırasında aynı bileşen kullanılır. `compact`
 * ("Benzer işletmeler"): açıklama yok, tek sıra ikon; kart satır yüksekliğini belirlemez, yanındaki işletme kartlarıyla aynı boydadır.
 */
export function AllBusinessesCard({ count, groups, icons, compact = false }: { count: number; groups: number; icons: { key: string; tone: Tone }[]; compact?: boolean }) {
  return (
    <a className={`${styles.featuredLink} ${compact ? styles.compactLink : ""}`} href="/sektorler/tum-isletmeler">
      <GradientCard tone="violet" watermark={<LayoutGrid />} eyebrow="Tüm işletmeler" title={`${count} işletme türü`} className={compact ? styles.allCompact : styles.featuredCard}>
        {compact ? null : <p>{groups} kategoride kafeden hukuk bürosuna, her tür kendi kural setiyle.</p>}
        <Glass className={styles.mosaic}>
          {(compact ? icons.slice(0, 6) : icons).map(({ key }) => <span key={key} aria-hidden="true"><BusinessIcon name={key} size={18} weight="duotone" /></span>)}
        </Glass>
        <span className={styles.featuredMore}>Tümünü görün<ArrowRight size={15} aria-hidden="true" /></span>
      </GradientCard>
    </a>
  );
}
