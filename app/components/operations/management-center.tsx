"use client";

import { UserAvatar } from "@/components/ui/user-avatar";
import { downloadCsv } from "@/lib/csv";
import {
  ArrowRightIcon as AnimatedArrowRightIcon,
  ChevronDownIcon as AnimatedChevronDownIcon,
  DownloadIcon as AnimatedDownloadIcon,
} from "@animateicons/react/lucide";
import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import { AlertTriangle, Building2, Cog, KeyRound, MessageSquareText, ShieldCheck, UserRound } from "lucide-react";
import { useReducedMotion } from "@/lib/use-reduced-motion";
import { Button } from "@/components/ui/button";
import { InteractiveAnimatedIcon } from "@/components/ui/interactive-animated-icon";
import { SearchField } from "@/components/ui/search-field";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { auditEvents, type AuditCategory } from "@/lib/demo/operations-demo";
import { cn } from "@/lib/utils";
import { usePlanAccess } from "@/lib/plan-access";
import { Chip, EASE_OUT, EmptyState, IconTile, Page, Panel, Reveal, Toolbar, type ChipTone } from "../workspace-kit";
import { SectionHeader } from "./shared";
import styles from "./operations.module.css";
import BillingCenter from "./billing-center";
import CompanySettings from "./company-settings";

/* Yönetim: Abonelik (billing-center), Şirket ayarları (company-settings) ve Denetim kayıtları. */


export type ManagementArea = "billing" | "settings" | "audit";

/** Kişi olmayan aktörler (sistem, otomatik yayın, yanıt hattı…) baş harfli avatar yerine dişli ikonla gösterilir (denetim #25). E-posta ya da iki kelimelik özel ad taşımayan bilinen sistem adları. */
const SYSTEM_ACTORS = new Set(["Sistem", "Otomatik yayın", "Yanıt hattı", "Qualytiq", "Qualytiq AI", "Zamanlayıcı", "Webhook", "API"]);
const isSystemActor = (actor: string) => SYSTEM_ACTORS.has(actor) || /^(Sistem|Otomatik|Yanıt hattı|Zamanlanmış)/i.test(actor);

export default function ManagementCenter({ area, section, initialSettingsTab }: { area: ManagementArea; section?: string; initialSettingsTab?: string }) {
  if (area === "settings") return <CompanySettings initialTab={initialSettingsTab} />;
  if (area === "audit") return <AuditLog category={(section ?? "activity") as AuditCategory} />;
  return <BillingCenter section={section} />;
}

/* ------------------------------------------------------------ Denetim kayıtları */

const auditResultTone: Record<string, ChipTone> = { "Başarılı": "success", "Hatalı": "danger", "Uyarı": "warning" };
const auditCategoryIcon = { responses: MessageSquareText, users: UserRound, integrations: Building2, security: KeyRound } as const;
/* Kategori karosu palet tonundadır (okyanus/deniz yeşili/kehribar/gül); sonuç rengi semantik çipte kalır. */
const auditCategoryTone = { responses: "mx-tile-ocean", users: "mx-tile-teal", integrations: "mx-tile-amber", security: "mx-tile-rose" } as const;
/* Sayfalama 40 kayıt/sayfa; giriş hareketi yalnız ilk 10 satırda kademelenir, kalanı birlikte gelir. */
const AUDIT_PAGE_SIZE = 40;
const STAGGER_ROWS = 10;

/** Denetim kayıtları tek sayfadır; tür (yanıt, kullanıcı, entegrasyon, güvenlik) sekmeyle süzülür. Eski alt adresler ilgili sekmeyle açılır. */
function AuditLog({ category: initialCategory }: { category: AuditCategory }) {
  const reducedMotion = useReducedMotion();
  // Ayrıntılı denetim (Enterprise) yoksa yalnız yanıt işlemleri görünür; sekme değiştirerek diğer kayıtlara geçilemez.
  const detailed = usePlanAccess().can("audit.detailed");
  const [categoryPick, setCategory] = useState<AuditCategory>(initialCategory);
  const category: AuditCategory = detailed ? categoryPick : "responses";
  const [query, setQuery] = useState("");
  const [result, setResult] = useState("all");
  const [open, setOpen] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const normalized = query.trim().toLocaleLowerCase("tr-TR");
  const base = auditEvents.filter((event) => category === "activity" || event.category === category);
  const rows = base.filter((event) => (result === "all" || event.result === result) && (!normalized || `${event.actor} ${event.action} ${event.target}`.toLocaleLowerCase("tr-TR").includes(normalized)));
  const pageCount = Math.max(1, Math.ceil(rows.length / AUDIT_PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const pageRows = rows.slice((currentPage - 1) * AUDIT_PAGE_SIZE, currentPage * AUDIT_PAGE_SIZE);

  // Kayıt yokken bant ve sıfır sayaçlar yerine tek açıklamalı boş durum gösterilir.
  if (!auditEvents.length) {
    return (
      <Page>
        <SectionHeader menu="audit" view="activity" />
        <EmptyState icon={<ShieldCheck size={22} />} title="Henüz denetim kaydı yok" description="Yanıt, kullanıcı, entegrasyon ve güvenlik işlemleri gerçekleştikçe burada değiştirilemez kayıt olarak listelenir; kayıtlar 90 gün görünür." />
      </Page>
    );
  }

  return (
    <Page>
      <SectionHeader menu="audit" view="activity" actions={<Button variant="outline" disabled={!rows.length} onClick={() => downloadCsv(`denetim-${category}`, rows.map(({ time, actor, action, target, result, before, after, ip }) => ({ zaman: time, kullanici: actor, islem: action, hedef: target, sonuc: result, once: before, sonra: after, ip })))}><InteractiveAnimatedIcon icon={AnimatedDownloadIcon} size={16} />CSV indir</Button>} />
      <Reveal index={1}>
        <Panel id="audit-events" title="Olaylar" action={!detailed ? undefined : <SegmentedControl value={category} onValueChange={(value) => { setCategory(value as AuditCategory); setPage(1); setOpen(null); }} ariaLabel="Kayıt türü" options={[{ value: "activity", label: "Tümü" }, { value: "responses", label: "Yanıt" }, { value: "users", label: "Kullanıcı" }, { value: "integrations", label: "Entegrasyon" }, { value: "security", label: "Güvenlik" }]} />}>
          <Toolbar>
            <SearchField value={query} onChange={(event) => { setQuery(event.target.value); setPage(1); }} placeholder="Kişi, işlem veya hedef ara" label="Kayıtlarda ara" />
            <SegmentedControl value={result} onValueChange={(value) => { setResult(value); setPage(1); }} ariaLabel="Sonuç" options={[{ value: "all", label: "Tümü" }, { value: "Başarılı", label: "Başarılı" }, { value: "Uyarı", label: "Uyarı" }, { value: "Hatalı", label: "Hatalı" }]} className={styles.compactSegment} />
          </Toolbar>
          {rows.length ? (
            <ul className={styles.auditList}>
              {pageRows.map((event, index) => {
                const Icon = auditCategoryIcon[event.category];
                const expanded = open === event.id;
                return (
                  <motion.li key={event.id} initial={reducedMotion ? false : { opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: reducedMotion ? 0 : 0.24, ease: EASE_OUT, delay: reducedMotion ? 0 : Math.min(index, STAGGER_ROWS) * 0.03 }}>
                    <button type="button" className={cn(styles.auditRow, expanded && styles.auditRowOpen)} onClick={() => setOpen(expanded ? null : event.id)} aria-expanded={expanded}>
                      <IconTile tone="slate" size="sm" className={styles[auditCategoryTone[event.category]]}><Icon size={15} /></IconTile>
                      <span className={styles.rowLabel}><strong>{event.action}</strong><small>{event.target}</small></span>
                      <span className={styles.auditActor}>{event.actor === "Bilinmeyen" ? <IconTile tone="slate" size="sm"><AlertTriangle size={14} /></IconTile> : isSystemActor(event.actor) ? <IconTile tone="slate" size="sm"><Cog size={14} /></IconTile> : <UserAvatar name={event.actor} className={styles.rowAvatarSmall} />}<small>{event.actor}</small></span>
                      <Chip tone={auditResultTone[event.result]} dot>{event.result}</Chip>
                      <time className={styles.muted}>{event.time}</time>
                      <motion.span className={styles.chevron} animate={{ rotate: expanded ? 180 : 0 }} transition={{ duration: reducedMotion ? 0 : 0.2 }}><AnimatedChevronDownIcon size={16} isAnimated={false} aria-hidden="true" /></motion.span>
                    </button>
                    <AnimatePresence initial={false}>
                      {expanded ? (
                        <motion.div className={styles.collapse} initial={reducedMotion ? false : { height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={reducedMotion ? { opacity: 0 } : { height: 0, opacity: 0 }} transition={{ duration: 0.22, ease: EASE_OUT }}>
                          <div className={styles.diff}>
                            <div><span>Önce</span><code>{event.before ?? "—"}</code></div>
                            <AnimatedArrowRightIcon size={16} isAnimated={false} aria-hidden="true" />
                            <div><span>Sonra</span><code>{event.after ?? "—"}</code></div>
                          </div>
                        </motion.div>
                      ) : null}
                    </AnimatePresence>
                  </motion.li>
                );
              })}
            </ul>
          ) : null}
          {rows.length && pageCount > 1 ? (
            <nav className={styles.auditPager} aria-label="Denetim kayıtları sayfalama">
              <span>{`${(currentPage - 1) * AUDIT_PAGE_SIZE + 1}–${(currentPage - 1) * AUDIT_PAGE_SIZE + pageRows.length} / ${rows.length.toLocaleString("tr-TR")}`}</span>
              <span className={styles.buttonRow}>
                <Button variant="outline" onClick={() => { setPage(currentPage - 1); setOpen(null); }} disabled={currentPage <= 1}>Önceki</Button>
                <span aria-live="polite">{currentPage} / {pageCount}</span>
                <Button variant="outline" onClick={() => { setPage(currentPage + 1); setOpen(null); }} disabled={currentPage >= pageCount}>Sonraki</Button>
              </span>
            </nav>
          ) : null}
          {rows.length ? null : <EmptyState icon={<ShieldCheck size={22} />} title="Kayıt bulunamadı" description="Filtreleri değiştirerek diğer olayları görün." />}
        </Panel>
      </Reveal>
    </Page>
  );
}

