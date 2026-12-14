"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { AnimatePresence, m } from "motion/react";
import { Button } from "@/components/ui/button";
import { CONSENT_OPEN_EVENT, isReplayFrame, reportConsentShown, saveConsent, useConsent } from "@/lib/site/consent-client";
import { startSessionRecorder, stopSessionRecorder } from "@/lib/site/session-recorder";
import { useSiteConfig } from "@/lib/site/site-config";
import { useReducedMotion } from "@/lib/use-reduced-motion";
import { Cookie, Lock } from "./icons";
import { useT } from "./i18n";
import styles from "./consent-manager.module.css";

const EASE = [0.23, 1, 0.32, 1] as const;
const subscribeNoop = () => () => {};

/**
 * Çerez bandı ve oturum kaydı (tanıtım sitesi, yardım, yasal sayfalar, giriş/kayıt). Karar verilmeden yalnız zorunlu depolama
 * çalışır. Kategoriler varsayılan seçili gelir; tek ana eylem "Kabul ediyorum"dur, "Tercihleri düzenle" kategorileri açıp
 * kapatmaya izin verir (kayıt yalnız onaydan sonra başlar). Bant sol altta, sayfayı kilitlemeyen bir karttır (odak çalmaz);
 * altbilgideki "Çerez tercihleri" bağlantısı tercih görünümünü yeniden açar ve odağı karta taşır. Oynatma çerçevesinde
 * (/admin › Oturum kayıtları) hiç görünmez ve kayıt başlamaz.
 */
export function ConsentManager({ path }: { path: string }) {
  const t = useT();
  const consent = useConsent();
  const config = useSiteConfig();
  const reducedMotion = useReducedMotion();
  const [reopened, setReopened] = useState(false);
  const [details, setDetails] = useState(false);
  // Kategoriler varsayılan olarak seçili gelir; ziyaretçi "Kabul ediyorum" ile onaylar ya da tercihlerden kapatır.
  const [choice, setChoice] = useState({ analytics: true, replay: true });
  const replayFrame = useSyncExternalStore(subscribeNoop, isReplayFrame, () => false);
  const cardRef = useRef<HTMLElement>(null);
  const titleId = useId();

  const open = !replayFrame && consent !== undefined && (consent === null || reopened);

  // Kayıt yalnız onayla ve site ayarı açıkken; onay geri alınırsa bekleyen olaylar gönderilmeden durur.
  const record = !replayFrame && Boolean(consent && (consent.analytics || consent.replay)) && config.replay;
  const replay = Boolean(consent?.replay);
  useEffect(() => { if (record) startSessionRecorder(path, replay); }, [record, replay, path]);
  useEffect(() => { if (!record) stopSessionRecorder(true); }, [record]);

  useEffect(() => { if (open && consent === null) reportConsentShown(); }, [open, consent]);
  useEffect(() => {
    const onOpen = () => {
      setChoice({ analytics: Boolean(consent?.analytics), replay: Boolean(consent?.replay) });
      setDetails(true);
      setReopened(true);
      window.setTimeout(() => cardRef.current?.focus(), 60);
    };
    window.addEventListener(CONSENT_OPEN_EVENT, onOpen);
    return () => window.removeEventListener(CONSENT_OPEN_EVENT, onOpen);
  }, [consent]);
  // Bant açıkken sol alttaki Qubi düğmesi gizlenir, site duyurusu dar ekranda gizlenir (help.module.css, site-banner.module.css).
  useEffect(() => {
    document.documentElement.toggleAttribute("data-consent-open", open);
    return () => document.documentElement.removeAttribute("data-consent-open");
  }, [open]);

  const decide = (decision: "all" | "custom") => {
    saveConsent(decision, choice);
    setReopened(false);
    setDetails(false);
  };

  const categories = [
    { key: "necessary" as const, title: t("Zorunlu"), text: t("Oturum, güvenlik ve tema tercihi. Site bunlar olmadan çalışmaz."), locked: true },
    { key: "analytics" as const, title: t("Analiz"), text: t("Oturum süresi, gezilen sayfa sayısı, tıklama sayısı ve kaydırma derinliği. Anonimdir, kişiyle eşleşmez.") },
    ...(config.replay ? [{ key: "replay" as const, title: t("Oturum kaydı"), text: t("İmleç, tıklama ve kaydırma hareketleri; arayüzdeki sorunları görmemizi sağlar. Yazdıklarınız ve form değerleri kaydedilmez, kayıtlar 30 gün sonra silinir.") }] : []),
  ];

  return (
    <AnimatePresence>
      {open ? (
        <m.section
          key="consent"
          ref={cardRef}
          className={styles.card}
          role="dialog"
          aria-modal="false"
          aria-labelledby={titleId}
          tabIndex={-1}
          initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 16, scale: 0.98 }}
          animate={reducedMotion ? { opacity: 1 } : { opacity: 1, y: 0, scale: 1 }}
          exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 12, scale: 0.98 }}
          transition={{ duration: reducedMotion ? 0 : 0.32, ease: EASE }}
        >
          <div className={styles.head}>
            <span className={styles.icon} aria-hidden="true"><Cookie size={20} weight="duotone" /></span>
            <h2 id={titleId} className={styles.title}>{t("Çerez tercihleri")}</h2>
          </div>
          <p className={styles.text}>
            {t("Sitenin çalışması için zorunlu depolama, deneyimi iyileştirmek için anonim ölçüm ve oturum kaydı kullanırız. Yazdıklarınız kaydedilmez.")}{" "}
            <Link href="/legal/cerez-politikasi">{t("Çerez Politikası")}</Link>
          </p>

          <AnimatePresence initial={false}>
            {details ? (
              <m.ul
                key="details"
                className={styles.list}
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: "auto", opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{ duration: reducedMotion ? 0 : 0.28, ease: EASE }}
              >
                {categories.map((category) => {
                  const checked = category.key === "necessary" ? true : choice[category.key];
                  const id = `${titleId}-${category.key}`;
                  return (
                    <li key={category.key} className={styles.item}>
                      <label htmlFor={id} className={styles.itemText}>
                        <strong>{category.title}{category.locked ? <span className={styles.always}><Lock size={12} weight="bold" aria-hidden="true" />{t("Her zaman açık")}</span> : null}</strong>
                        <small>{category.text}</small>
                      </label>
                      <input
                        id={id}
                        type="checkbox"
                        role="switch"
                        className={styles.switch}
                        checked={checked}
                        disabled={category.locked}
                        aria-checked={checked}
                        onChange={(event) => { if (category.key !== "necessary") setChoice((value) => ({ ...value, [category.key]: event.target.checked })); }}
                      />
                    </li>
                  );
                })}
              </m.ul>
            ) : null}
          </AnimatePresence>

          <div className={styles.actions}>
            <Button type="button" className={styles.action} onClick={() => decide(details ? "custom" : "all")}>{t(details ? "Seçimi kaydet" : "Kabul ediyorum")}</Button>
            {details ? null : <button type="button" className={styles.more} aria-expanded={false} onClick={() => setDetails(true)}>{t("Tercihleri düzenle")}</button>}
          </div>
        </m.section>
      ) : null}
    </AnimatePresence>
  );
}
