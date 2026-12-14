import { cn } from "@/lib/utils";
import styles from "./page-skeleton.module.css";

export type PageSkeletonVariant = "dashboard" | "standalone" | "auth" | "help" | "legal";

/** Panel iskeletinin düzeni sayfanın gerçek yerleşimini taklit eder: liste (Yorumlar), özet bandı + paneller, ayarlar. */
export type DashboardSkeletonLayout = "list" | "band" | "settings";

export type PageSkeletonProps = {
  label?: string;
  variant?: PageSkeletonVariant;
  layout?: DashboardSkeletonLayout;
  className?: string;
};

function SkeletonBlock({ className }: { className?: string }) {
  return <span className={cn(styles.block, className)} aria-hidden="true" />;
}

function DashboardHeadingSkeleton() {
  return (
    <div className={styles.dashboardHeading}>
      <div className={styles.dashboardHeadingCopy}>
        <SkeletonBlock />
        <SkeletonBlock />
      </div>
      <SkeletonBlock className={styles.dashboardHeadingAction} />
    </div>
  );
}

/** Özet bandı + iki panel: AI Merkezi, Analizler, Raporlar, Organizasyon ve Abonelik sayfaları. */
function BandSkeleton() {
  return (
    <div className={styles.dashboardInner}>
      <DashboardHeadingSkeleton />
      <div className={styles.bandSkeleton} aria-hidden="true"><SkeletonBlock /><SkeletonBlock /></div>
      <div className={styles.panelGrid} aria-hidden="true">
        {Array.from({ length: 2 }, (_, index) => (
          <div className={styles.panelSkeleton} key={index}>
            <SkeletonBlock />
            <SkeletonBlock />
            <SkeletonBlock />
            <SkeletonBlock />
          </div>
        ))}
      </div>
    </div>
  );
}

/** Ayarlar: solda bölüm menüsü, sağda form kartı. */
function SettingsSkeleton() {
  return (
    <div className={styles.dashboardInner}>
      <DashboardHeadingSkeleton />
      <div className={styles.settingsSkeleton} aria-hidden="true">
        <div className={styles.settingsMenu}>{Array.from({ length: 7 }, (_, index) => <SkeletonBlock key={index} />)}</div>
        <div className={styles.panelSkeleton}>{Array.from({ length: 6 }, (_, index) => <SkeletonBlock key={index} />)}</div>
      </div>
    </div>
  );
}

function DashboardSkeleton() {
  return (
    <div className={styles.dashboardInner}>
      <DashboardHeadingSkeleton />
      <div className={styles.metricGrid}>
        {Array.from({ length: 4 }, (_, index) => (
          <div className={styles.metricSkeleton} key={index} aria-hidden="true">
            <SkeletonBlock />
            <SkeletonBlock />
          </div>
        ))}
      </div>
      <div className={styles.workspace} aria-hidden="true">
        <div className={styles.workspaceToolbar}>
          <SkeletonBlock />
          <SkeletonBlock />
          <SkeletonBlock />
        </div>
        <div className={styles.workspaceRows}>
          {Array.from({ length: 4 }, (_, index) => (
            <div className={styles.workspaceRow} key={index}>
              <SkeletonBlock className={styles.workspaceAvatar} />
              <div className={styles.workspaceCell}>
                <SkeletonBlock />
                <SkeletonBlock />
              </div>
              <div className={styles.workspaceCopy}>
                <SkeletonBlock />
                <SkeletonBlock />
              </div>
              <SkeletonBlock className={styles.workspaceState} />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function SkeletonHeader({ auth = false }: { auth?: boolean }) {
  return (
    <header className={auth ? styles.authHeader : styles.standaloneHeader} aria-hidden="true">
      <SkeletonBlock />
      <div className={styles.headerActions}>
        <SkeletonBlock />
        <SkeletonBlock />
      </div>
    </header>
  );
}

function StandaloneSkeleton() {
  return (
    <>
      <SkeletonHeader />
      <main className={styles.standaloneMain} aria-hidden="true">
        <aside className={styles.standaloneNav}>
          {Array.from({ length: 6 }, (_, index) => <SkeletonBlock key={index} />)}
        </aside>
        <section className={styles.standalonePanel}>
          <div className={styles.standalonePanelHeader}>
            <SkeletonBlock />
            <SkeletonBlock />
          </div>
          <div className={styles.standaloneRows}>
            {Array.from({ length: 6 }, (_, index) => (
              <div className={styles.standaloneRow} key={index}>
                <SkeletonBlock />
                <SkeletonBlock />
                <SkeletonBlock />
              </div>
            ))}
          </div>
        </section>
      </main>
    </>
  );
}

/* Herkese açık sayfalar (Yardım, Yasal): PublicHeader ile aynı 68 px saydam başlık ve 1200 px eksen. */
function PublicSkeletonHeader() {
  return (
    <header className={styles.publicHeader} aria-hidden="true">
      <div className={styles.publicHeaderBrand}>
        <SkeletonBlock />
        <SkeletonBlock />
      </div>
      <div className={styles.headerActions}>
        <SkeletonBlock />
        <SkeletonBlock />
      </div>
    </header>
  );
}

/* Yardım ana sayfası: gradyan arama bandı ve 3 × 2 konu kartı. */
function HelpSkeleton() {
  return (
    <>
      <PublicSkeletonHeader />
      <main className={styles.publicMain} aria-hidden="true">
        <section className={styles.helpBand}>
          <SkeletonBlock />
          <SkeletonBlock />
          <SkeletonBlock className={styles.helpSearch} />
        </section>
        <div className={styles.helpTopics}>
          {Array.from({ length: 6 }, (_, index) => (
            <div className={styles.helpTopic} key={index}>
              <div className={styles.helpTopicHead}>
                <SkeletonBlock />
                <SkeletonBlock />
              </div>
              {Array.from({ length: 3 }, (_, row) => <SkeletonBlock key={row} />)}
            </div>
          ))}
        </div>
      </main>
    </>
  );
}

/* Yasal metinler: başlık, taslak notu ve belge kartları. */
function LegalSkeleton() {
  return (
    <>
      <PublicSkeletonHeader />
      <main className={styles.publicMain} aria-hidden="true">
        <div className={styles.legalIntro}>
          <SkeletonBlock />
          <SkeletonBlock />
          <SkeletonBlock />
        </div>
        <div className={styles.legalCards}>
          {Array.from({ length: 6 }, (_, index) => (
            <div className={styles.legalCard} key={index}>
              <SkeletonBlock />
              <SkeletonBlock />
              <SkeletonBlock />
            </div>
          ))}
        </div>
      </main>
    </>
  );
}

function AuthSkeleton() {
  return (
    <main className={styles.authMain} aria-hidden="true">
      <SkeletonBlock className={styles.authLogo} />
      <section className={styles.authForm}>
        <SkeletonBlock />
        <SkeletonBlock />
        <SkeletonBlock className={styles.authInput} />
        <SkeletonBlock className={styles.authInput} />
        <SkeletonBlock className={styles.authInput} />
        <SkeletonBlock className={styles.authSubmit} />
      </section>
    </main>
  );
}

export function PageSkeleton({ label = "Sayfa", variant = "dashboard", layout = "list", className }: PageSkeletonProps) {
  return (
    <section
      className={cn(styles.root, styles[variant], className)}
      role="status"
      aria-live="polite"
      aria-busy="true"
      aria-label={`${label} yükleniyor`}
    >
      <span className={styles.status}>{label} yükleniyor…</span>
      {variant === "dashboard" ? (layout === "band" ? <BandSkeleton /> : layout === "settings" ? <SettingsSkeleton /> : <DashboardSkeleton />) : null}
      {variant === "standalone" ? <StandaloneSkeleton /> : null}
      {variant === "auth" ? <AuthSkeleton /> : null}
      {variant === "help" ? <HelpSkeleton /> : null}
      {variant === "legal" ? <LegalSkeleton /> : null}
    </section>
  );
}
