import type { ArtKind } from "@/lib/site/content";
import { PlatformMark, Stars } from "./home-kit";
import { Check, FileText, Lock, Sparkles, TrendingUp, X } from "./icons";
import styles from "./story-preview.module.css";
import { useT } from "./i18n";

/*
 * "Daha fazlasını keşfedin" kartlarının önizlemesi: üretilmiş soyut görsel yerine konunun gerçek panel parçasından
 * sadeleştirilmiş küçük bir kesit (panel tokenları, düz yüzey). Dekoratiftir; ekran okuyucudan gizlidir, metinler temsilîdir.
 */

const GATES = [["Analist", "done"], ["Yasal Denetçi", "done"], ["Kırmızı çizgiler", "done"], ["Yazar", "active"]] as const;
const PLATFORMS = ["Google", "Booking.com", "Tripadvisor", "Trustpilot", "Hotels.com"];
const TREND = [42, 48, 46, 55, 58, 64, 70, 78];
/** Yanıt standardından temsilî üç kural: biri yazılır, ikisi asla yazılmaz. */
const RULES = [["Hitap ve imza", "ok"], ["İade veya indirim vaadi", "never"], ["Kişisel veri", "never"]] as const;

export function StoryPreview({ kind }: { kind: ArtKind }) {
  const t = useT();
  return (
    <div className={styles.preview} aria-hidden="true">
      {kind === "ribbon" ? (
        <div className={styles.panel}>
          <span className={styles.head}><Sparkles size={13} weight="fill" />{t("Yanıt motoru · 8 kapı")}</span>
          <ul className={styles.gates}>
            {GATES.map(([label, state]) => <li key={label} data-state={state}><i>{state === "done" ? <Check size={11} weight="bold" /> : null}</i>{t(label)}</li>)}
          </ul>
        </div>
      ) : kind === "rules" ? (
        <div className={styles.panel}>
          <span className={styles.head}><FileText size={13} />{t("Yanıt standardı · 230 kural")}</span>
          <ul className={styles.rules}>
            {RULES.map(([label, rule]) => <li key={label} data-rule={rule}><i>{rule === "ok" ? <Check size={11} weight="bold" /> : <X size={11} weight="bold" />}</i>{t(label)}</li>)}
          </ul>
        </div>
      ) : kind === "terrain" ? (
        <div className={styles.panel}>
          <span className={styles.head}>{t("Yorum")}</span>
          <p className={styles.field}>{t("“Kahvaltı harikaydı ama oda servisi 40 dakika sürdü.”")}</p>
          <span className={styles.button}>{t("Motoru çalıştır")}</span>
        </div>
      ) : kind === "dots" ? (
        <div className={styles.panel}>
          <span className={styles.row}><PlatformMark name="Google" size={12} /><b>{t("Kaan D.")}</b><Stars value={1} size={10} /></span>
          <p className={styles.text}>{t("“Yemekten sonra midem bulandı…”")}</p>
          <span className={styles.chip} data-tone="rose"><Lock size={11} weight="bold" />{t("Kilitli · Gıda güvenliği")}</span>
        </div>
      ) : kind === "rings" ? (
        <div className={styles.panel}>
          <span className={styles.metric}><b>4,6</b><em><TrendingUp size={12} weight="bold" />+0,4</em></span>
          <span className={styles.bars}>{TREND.map((value, index) => <i key={index} style={{ height: `${value}%` }} />)}</span>
        </div>
      ) : kind === "wave" ? (
        <div className={styles.panel}>
          <ul className={styles.list}>
            {PLATFORMS.slice(0, 4).map((name) => <li key={name}><PlatformMark name={name} size={12} /><b>{name}</b><span className={styles.chip} data-tone="teal">{t("Bağlı")}</span></li>)}
          </ul>
        </div>
      ) : (
        <div className={styles.page}>
          <span className={styles.head}><FileText size={13} />{t("Haftalık rapor")}</span>
          <span className={styles.lines}><i /><i /><i /></span>
          <span className={styles.bars} data-small="">{TREND.slice(2).map((value, index) => <i key={index} style={{ height: `${value}%` }} />)}</span>
        </div>
      )}
    </div>
  );
}
