"use client";

import Link from "next/link";
import { useState, useSyncExternalStore } from "react";
import { AnimatePresence, m } from "motion/react";
import { ArrowRight, X } from "./icons";
import { useSiteConfig } from "@/lib/site/site-config";
import type { PublicSiteConfig } from "@/lib/site/settings";
import styles from "./site-banner.module.css";

const DISMISS_KEY = "qualytiq.site-banner.dismissed";
const readDismissed = () => { try { return window.localStorage.getItem(DISMISS_KEY) ?? ""; } catch { return ""; } };
const subscribeNoop = () => () => {};

/**
 * Site duyurusu (/admin › Site › Site ayarları). Sayfanın altında ortalanmış ince kart; ziyaretçi kapatınca aynı duyuru bu
 * tarayıcıda yeniden gösterilmez (metin değişirse yeniden görünür). Yalnız kısa bir giriş hareketi vardır (azaltılmış
 * harekette solma). Ekran okuyucuya `status` olarak bir kez okunur; kapatma düğmesi klavyeyle erişilebilir.
 */
export function SiteBanner() {
  const { banner } = useSiteConfig();
  const stored = useSyncExternalStore(subscribeNoop, readDismissed, () => "");
  const [dismissed, setDismissed] = useState<string | null>(null);
  const hidden = !banner || banner.id === (dismissed ?? stored);
  const close = () => {
    if (!banner) return;
    setDismissed(banner.id);
    try { window.localStorage.setItem(DISMISS_KEY, banner.id); } catch { /* yalnız bu oturum */ }
  };
  return (
    <AnimatePresence>
      {!hidden && banner ? (
        <m.div
          key={banner.id}
          className={styles.banner}
          data-tone={banner.tone}
          role="status"
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 8 }}
          transition={{ duration: 0.24, ease: [0.23, 1, 0.32, 1] }}
        >
          <BannerBody banner={banner} onClose={close} />
        </m.div>
      ) : null}
    </AnimatePresence>
  );
}

type Banner = NonNullable<PublicSiteConfig["banner"]>;

function BannerBody({ banner, onClose }: { banner: Omit<Banner, "id">; onClose?: () => void }) {
  const external = banner.link.startsWith("https://");
  return (
    <>
      <p className={styles.text}>{banner.text}</p>
      {banner.link && banner.linkLabel ? (
        external
          ? <a className={styles.link} href={banner.link} target="_blank" rel="noopener noreferrer">{banner.linkLabel}<ArrowRight size={14} aria-hidden="true" /></a>
          : <Link className={styles.link} href={banner.link}>{banner.linkLabel}<ArrowRight size={14} aria-hidden="true" /></Link>
      ) : null}
      <button type="button" className={styles.close} onClick={onClose} aria-label="Duyuruyu kapat" disabled={!onClose}><X size={16} aria-hidden="true" /></button>
    </>
  );
}

/** /admin › Site ayarları önizlemesi: sitedeki duyurunun aynısı, sabit konum yerine akışta. */
export function SiteBannerPreview({ banner }: { banner: Omit<Banner, "id"> }) {
  return <div className={`${styles.banner} ${styles.inline}`} data-tone={banner.tone} aria-label="Duyuru önizlemesi"><BannerBody banner={banner} /></div>;
}
