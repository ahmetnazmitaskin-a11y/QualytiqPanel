"use client";

import { Check } from "lucide-react";
import { useState } from "react";
import { ToggleChip } from "@/components/ui/controls";
import { usePlanAccess } from "@/lib/plan-access";
import { savePlan, useReportStore, type SchedulePlan } from "@/lib/report-store";
import { useTeamMembers } from "@/lib/team-store";
import { PlanLockNote } from "../plan-lock";
import { cn } from "@/lib/utils";
import { Meter, Panel } from "../workspace-kit";
import { ChoiceCards } from "./choice-cards";
import styles from "./operations.module.css";

/* Sunucu yenilenme tarihini uzun ay adıyla verir ("1 Ocak 2027"); ayar sayfalarındaki biçime ("1 Oca 2027") çevrilir. */
const LONG_MONTHS = ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"];
const SHORT_MONTHS = ["Oca", "Şub", "Mar", "Nis", "May", "Haz", "Tem", "Ağu", "Eyl", "Eki", "Kas", "Ara"];
const shortMonthDate = (label: string) => label.replace(new RegExp(`(^|\\s)(${LONG_MONTHS.join("|")})(?=\\s|$)`, "u"), (_, space: string, month: string) => `${space}${SHORT_MONTHS[LONG_MONTHS.indexOf(month)]}`);

/*
 * Şirket ayarları › Otomatik raporlar (2026-12-09): kullanıcı tarih, saat veya sıklık ayarlamaz; yalnız raporun nasıl
 * oluşacağını seçer. Otomatik seçeneklerde sistem tek bir yönetilen plan tutar: her ayın 1'i 09:00'da geçen ayın raporu
 * bütün şubeler için PDF olarak üretilir, arşive yazılır; e-posta seçeneğinde seçilen ekip üyelerine gönderilir.
 * Seçim ayrı kaydedilir (sayfanın Kaydet çubuğunu beklemez). Growth ve üzeri paketlerde açıktır.
 */

type Mode = "manual" | "auto" | "email";
const MANAGED_ID = "sch_automatic";

export function ReportSchedulesSection() {
  const { can } = usePlanAccess();
  const allowed = can("reports.scheduled");
  const { plans, quota } = useReportStore();
  const activeMembers = useTeamMembers().filter((member) => member.status === "Aktif" && member.email);
  const managed = plans.find((plan) => plan.id === MANAGED_ID);
  const mode: Mode = managed?.active ? (managed.recipients.length ? "email" : "auto") : "manual";
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const defaultRecipients = () => activeMembers.filter((member) => member.you).map((member) => member.email);

  const apply = async (nextMode: Mode, recipients = managed?.recipients.length ? managed.recipients : defaultRecipients()) => {
    if (!allowed || busy) return;
    setBusy(true);
    const base: SchedulePlan = { id: MANAGED_ID, name: "Aylık rapor", cadence: "monthly", day: 1, month: 0, time: "09:00", scope: "Tüm şubeler", format: "PDF", recipients: [], active: false };
    const plan: SchedulePlan = { ...base, active: nextMode !== "manual", recipients: nextMode === "email" ? recipients : [] };
    // Eski, elle tarihlenmiş planlar yeni düzende yoktur: seçim değişince durdurulur ki çift rapor üretilmesin.
    const legacy = plans.filter((item) => item.id !== MANAGED_ID && item.active);
    const results = await Promise.all([savePlan(plan), ...legacy.map((item) => savePlan({ ...item, active: false }))]);
    setBusy(false);
    const failed = results.find((result) => !result.ok);
    if (failed && !failed.ok) { setStatus({ tone: "error", text: failed.reason }); return; }
    setStatus({ tone: "ok", text: nextMode === "manual" ? "Raporları kendiniz oluşturacaksınız." : nextMode === "auto" ? "Raporlar her ay otomatik oluşturulacak." : "Raporlar her ay oluşturulup e-postayla gönderilecek." });
  };
  const toggleRecipient = (email: string) => {
    const current = managed?.recipients ?? [];
    const next = current.includes(email) ? current.filter((item) => item !== email) : [...current, email];
    if (!next.length) { setStatus({ tone: "error", text: "En az bir alıcı kalmalı; e-posta istemiyorsanız “Otomatik oluşturulsun”u seçin." }); return; }
    void apply("email", next);
  };

  const quotaPercent = quota.limit ? Math.min(100, Math.round((quota.used / quota.limit) * 100)) : 0;

  return (
    <>
      <Panel id="settings-report-mode" title="Rapor oluşturma" description="Raporların nasıl hazırlanacağını seçin. Otomatik raporlar her ayın ilk günü geçen ayı, bütün şubeleri kapsayan PDF olarak hazırlanır ve Raporlar › Arşiv'e eklenir."
        action={allowed ? null : <PlanLockNote feature="reports.scheduled" />}>
        <ChoiceCards value={mode} onValueChange={(value) => void apply(value as Mode)} ariaLabel="Rapor oluşturma biçimi" disabled={busy}
          options={[
            { value: "manual", label: "Kendim oluştururum", description: "Raporları Raporlar sayfasından istediğiniz an hazırlarsınız." },
            { value: "auto", label: "Otomatik oluşturulsun", description: "Her ay hazırlanır, arşive eklenir; e-posta gönderilmez.", disabled: !allowed },
            { value: "email", label: "Oluşturulup e-postayla gelsin", description: "Her ay hazırlanır, arşive eklenir ve seçtiğiniz kişilere e-postalanır.", disabled: !allowed },
          ]} />
        {mode === "email" ? (
          <div className={styles.field} role="group" aria-label="E-posta alıcıları">
            <span className={styles.fieldLabel}>E-posta alıcıları</span>
            <span className={styles.chipGroupInline}>{activeMembers.map((member) => <ToggleChip showCheck key={member.email} active={managed?.recipients.includes(member.email) ?? false} onClick={() => toggleRecipient(member.email)} disabled={busy}>{member.name}</ToggleChip>)}</span>
          </div>
        ) : null}
        {status ? <p className={status.tone === "ok" ? styles.successLine : styles.saveError} role={status.tone === "ok" ? "status" : "alert"}>{status.tone === "ok" ? <Check size={16} aria-hidden="true" /> : null}{status.text}</p> : null}
      </Panel>

      <Panel id="settings-report-quota" title="Rapor hakkı" description="Otomatik ve elle oluşturulan raporlar aylık hakkınızdan düşer.">
        {/* Tek satır özet: kullanım, görünür ilerleme çubuğu ve yenilenme tarihi (meta). */}
        <div className={styles.quotaStat}>
          <p className={styles.quotaValue}>Bu ay <strong>{quota.used.toLocaleString("tr-TR")}{quota.limit === null ? "" : ` / ${quota.limit.toLocaleString("tr-TR")}`}</strong> rapor{quota.limit === null ? " · sınırsız" : ""}</p>
          {quota.limit ? <Meter className={cn(styles.quotaMeter, quotaPercent >= 90 && styles.quotaMeterFull)} value={quotaPercent} label={`Rapor hakkının yüzde ${quotaPercent} kadarı kullanıldı`} tone={quotaPercent >= 90 ? "danger" : "violet"} /> : null}
          <p className={styles.settingsMeta}>Yenilenme {shortMonthDate(quota.resetsAt)} · Bu ay planlanan otomatik rapor: {quota.scheduled.toLocaleString("tr-TR")}</p>
        </div>
      </Panel>
    </>
  );
}
