import { AdminHttpError, appUrl, newId, nowIso, type D1Like } from "@/lib/admin/server/runtime";
import { sendEmail } from "@/lib/email/server";
import { PERMISSION } from "@/lib/team-permissions";
import { requirePermission, resolveClient, userBranchScope, type CustomerIdentity } from "@/lib/customer/server";
import type { ReportContent } from "@/lib/report-print";
import { REPORT_QUOTAS, monthStart, nextRunAt, quotaResetLabel, sendsThisMonth, type PlanKey, type SchedulePlan } from "@/lib/report-schedule";
import { requestOrigin, runInBackground } from "@/lib/runtime-context";
import { computeWorkspace } from "./analytics";
import { generateReportSummary, listReviews, readOrgSettings, reviewDb } from "./server";

/*
 * Rapor arşivi ve otomatik planlar (Envanter §6.6, yalnız sunucu). Arşiv ve aylık rapor hakkı işletmeye aittir; ekipteki
 * herkes aynı arşivi görür. Elle oluşturulan rapor tarayıcıda hesaplanan veriyle dondurulur; otomatik plan zamanı gelince
 * (zamanlanmış görev veya Raporlar sayfasının açılışı) aynı veriyi sunucuda hesaplar. Yönetici özeti effort high ile üretilir.
 */

const bad = (message: string) => new AdminHttpError(400, message);
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PLAN_RANK: Record<string, number> = { trial: 0, starter: 1, growth: 2, pro: 3, enterprise: 4 };
const text = (value: unknown, max: number) => (typeof value === "string" ? value.trim().slice(0, max) : "");

type ReportRow = { id: string; name: string; type: string; period: string; author: string; pages: number; size: string; status: string; content: string | null; schedule_id: string | null; created_at: string };
type ScheduleRow = { id: string; org_id: string; name: string; cadence: string; day: number; month: number; time: string; scope: string; format: string; recipients: string; active: number; next_run_at: string | null; last_run_at: string | null };

export type ArchivedReportDto = { id: string; name: string; type: "Marka" | "Şube" | "Özel"; period: string; author: string; createdAt: string; pages: number; size: string; content?: ReportContent; status: "generating" | "ready" | "failed"; automatic: boolean };
export type ScheduleDto = SchedulePlan & { nextRunAt: string | null; lastRunAt: string | null };
export type ReportQuotaDto = { plan: string; limit: number | null; generated: number; scheduled: number; used: number; remaining: number | null; resetsAt: string; canGenerate: boolean };

/** Paketin aylık rapor hakkı; null = sınırsız (Enterprise). Bilinmeyen paket hak taşımaz. */
const quotaLimit = (plan: string) => (plan in REPORT_QUOTAS ? REPORT_QUOTAS[plan as PlanKey] : 0);

const toReport = (row: ReportRow): ArchivedReportDto => {
  let content: ReportContent | undefined;
  try { content = row.content ? JSON.parse(row.content) as ReportContent : undefined; } catch { content = undefined; }
  return { id: row.id, name: row.name, type: row.type as ArchivedReportDto["type"], period: row.period, author: row.author, createdAt: row.created_at, pages: row.pages, size: row.size, content, status: row.status as ArchivedReportDto["status"], automatic: Boolean(row.schedule_id) };
};
const toPlan = (row: ScheduleRow): ScheduleDto => {
  let recipients: string[] = [];
  try { recipients = JSON.parse(row.recipients); } catch { recipients = []; }
  return { id: row.id, name: row.name, cadence: row.cadence as SchedulePlan["cadence"], day: row.day, month: row.month, time: row.time, scope: row.scope, format: row.format as SchedulePlan["format"], recipients, active: Boolean(row.active), nextRunAt: row.next_run_at, lastRunAt: row.last_run_at };
};

async function context(clientId: unknown) {
  const d1 = await reviewDb();
  const identity = await resolveClient(d1, clientId);
  if (!identity) throw new AdminHttpError(401, "Oturum bulunamadı. Sayfayı yenileyin.");
  const org = await d1.prepare("SELECT plan FROM organizations WHERE id = ?").bind(identity.orgId).first<{ plan: string }>();
  return { d1, identity, plan: org?.plan ?? "trial" };
}

/** Rapor oluşturma, silme ve otomatik planlar "Rapor oluşturma" iznini ister. */
async function writerContext(clientId: unknown) {
  const ctx = await context(clientId);
  await requirePermission(ctx.d1, ctx.identity, PERMISSION.reports);
  return ctx;
}

async function quotaFor(d1: D1Like, orgId: string, plan: string, excludeSchedule?: string): Promise<ReportQuotaDto> {
  const limit = quotaLimit(plan);
  const generated = (await d1.prepare("SELECT COUNT(*) AS count FROM org_reports WHERE org_id = ? AND status != 'failed' AND created_at >= ?").bind(orgId, monthStart().toISOString()).first<{ count: number }>())?.count ?? 0;
  const schedules = (await d1.prepare("SELECT * FROM report_schedules WHERE org_id = ? AND active = 1").bind(orgId).all<ScheduleRow>()).results;
  const scheduled = schedules.filter((row) => row.id !== excludeSchedule).reduce((sum, row) => sum + sendsThisMonth(toPlan(row)), 0);
  const used = generated + scheduled;
  const remaining = limit === null ? null : Math.max(0, limit - used);
  return { plan, limit, generated, scheduled, used, remaining, resetsAt: quotaResetLabel(), canGenerate: remaining === null || remaining > 0 };
}


/** Şube kapsamlı kullanıcı, kapsamı kendisinden geniş bir planı değiştiremez veya silemez. */
async function assertScheduleWithin(d1: D1Like, identity: CustomerIdentity, id: string) {
  const scope = identity.userId ? await userBranchScope(d1, identity.userId) : null;
  if (!scope) return;
  const row = await d1.prepare("SELECT scope FROM report_schedules WHERE id = ? AND org_id = ?").bind(id, identity.orgId).first<{ scope: string }>();
  if (row && (row.scope === "Tüm şubeler" || row.scope.split(", ").some((name) => !scope.has(name)))) throw new AdminHttpError(403, "Bu plan yetki kapsamınızdaki şubelerin dışını içeriyor.");
}

function reportBranches(content: string | null): string[] {
  try {
    const parsed = JSON.parse(content || "{}") as Partial<ReportContent>;
    return Array.isArray(parsed.branches) ? parsed.branches.map((branch) => String(branch?.name ?? "")) : [];
  } catch {
    return [];
  }
}

export async function listReports(clientId: unknown) {
  const { d1, identity, plan } = await context(clientId);
  // Zamanlanmış görev yoksa (yerel geliştirme) sayfa açılışı da zamanı gelen planları arka planda çalıştırır.
  runInBackground(() => runDueSchedules(d1, identity.orgId));
  const [archive, plans] = await Promise.all([
    d1.prepare("SELECT * FROM org_reports WHERE org_id = ? AND status != 'deleted' ORDER BY created_at DESC LIMIT 200").bind(identity.orgId).all<ReportRow>(),
    d1.prepare("SELECT * FROM report_schedules WHERE org_id = ? ORDER BY created_at").bind(identity.orgId).all<ScheduleRow>(),
  ]);
  // Şube kapsamlı kullanıcı yalnız kendi şubelerini kapsayan raporları görür (başkasının tüm şubeli raporu sızmasın).
  const scope = identity.userId ? await userBranchScope(d1, identity.userId) : null;
  const visible = scope ? archive.results.filter((row) => reportBranches(row.content).every((name) => scope.has(name))) : archive.results;
  return { archive: visible.map(toReport), plans: plans.results.map(toPlan), quota: await quotaFor(d1, identity.orgId, plan) };
}

const aiIdentity = (identity: CustomerIdentity) => ({ orgId: identity.orgId, userId: identity.userId, email: identity.email });

/** Elle oluşturulan rapor: haktan düşer, arşive "hazırlanıyor" olarak girer, AI özeti eklenince "hazır" olur. */
export async function createReport(clientId: unknown, body: Record<string, unknown>) {
  const { d1, identity, plan } = await writerContext(clientId);
  if ((PLAN_RANK[plan] ?? 0) < PLAN_RANK.starter) throw new AdminHttpError(402, "PDF raporlar Starter ve üzeri paketlerde.");
  const quota = await quotaFor(d1, identity.orgId, plan);
  if (!quota.canGenerate) throw new AdminHttpError(402, `Bu ayki rapor hakkınız doldu (${quota.used}/${quota.limit}). Yeni hak ${quota.resetsAt} tarihinde tanımlanır.`);
  const content = body.content && typeof body.content === "object" ? body.content as ReportContent : null;
  if (!content) throw bad("Rapor içeriği eksik.");
  const raw = JSON.stringify(content);
  if (raw.length > 120_000) throw bad("Rapor içeriği çok büyük.");
  const type = ["Marka", "Şube", "Özel"].includes(String(body.type)) ? String(body.type) : "Özel";
  const id = newId("rpt");
  // Yazar istemciden alınmaz: rapor başka bir ekip üyesi adına gösterilemesin.
  const author = (identity.userId ? (await d1.prepare("SELECT name FROM platform_users WHERE id = ?").bind(identity.userId).first<{ name: string }>())?.name : null) || identity.email || "Panel";
  // Koşullu ekleme: eşzamanlı istekler aylık hakkı birlikte aşamaz (planlı gönderimler ayrılmış sayılır).
  const inserted = await d1.prepare(`INSERT INTO org_reports (id, org_id, name, type, period, author, pages, size, status, content, schedule_id, created_at)
    SELECT ?, ?, ?, ?, ?, ?, ?, ?, 'generating', ?, NULL, ?
    WHERE ? IS NULL OR (SELECT COUNT(*) FROM org_reports WHERE org_id = ? AND status != 'failed' AND created_at >= ?) + ? < ?`)
    .bind(id, identity.orgId, text(body.name, 140) || "Rapor", type, text(body.period, 80), author, Math.max(1, Math.min(200, Number(body.pages) || 1)), text(body.size, 20), raw, nowIso(),
      quota.limit, identity.orgId, monthStart().toISOString(), quota.scheduled, quota.limit).run() as { meta?: { changes?: number } };
  if (inserted?.meta?.changes === 0) throw new AdminHttpError(402, `Bu ayki rapor hakkınız doldu. Yeni hak ${quota.resetsAt} tarihinde tanımlanır.`);
  return finishReport(d1, aiIdentity(identity), identity.orgId, id, content);
}

async function finishReport(d1: D1Like, identity: { orgId: string; userId: string | null; email: string }, orgId: string, id: string, content: ReportContent) {
  try {
    const kpis = Object.fromEntries(content.kpis.map((kpi) => [kpi.label, kpi.value]));
    // Elle oluşturan kullanıcının şube kapsamı varsa AI özeti yalnız o şubelerin yorumlarına dayanır (otomatik raporda kullanıcı yok).
    const scope = identity.userId ? await userBranchScope(d1, identity.userId) : null;
    const ai = await generateReportSummary(d1, identity, orgId, { title: content.title, period: content.period, kpis, sections: content.sections }, scope);
    const final: ReportContent = { ...content, summary: ai.summary, highlights: ai.highlights, recommendations: ai.recommendations, model: ai.model };
    await d1.prepare("UPDATE org_reports SET status = 'ready', content = ? WHERE id = ?").bind(JSON.stringify(final), id).run();
  } catch (error) {
    const note = error instanceof Error ? error.message : "AI özeti üretilemedi.";
    await d1.prepare("UPDATE org_reports SET status = 'failed', content = ? WHERE id = ?").bind(JSON.stringify({ ...content, summary: `AI özeti üretilemedi: ${note}` }), id).run();
  }
  const row = await d1.prepare("SELECT * FROM org_reports WHERE id = ?").bind(id).first<ReportRow>();
  return row ? toReport(row) : null;
}

export async function deleteReport(clientId: unknown, id: string) {
  const { d1, identity } = await writerContext(clientId);
  const scope = identity.userId ? await userBranchScope(d1, identity.userId) : null;
  if (scope) {
    const row = await d1.prepare("SELECT content FROM org_reports WHERE id = ? AND org_id = ?").bind(id, identity.orgId).first<{ content: string | null }>();
    if (row && !reportBranches(row.content).every((name) => scope.has(name))) throw new AdminHttpError(403, "Bu rapor yetki kapsamınızdaki şubelerin dışını içeriyor.");
  }
  // Silinen rapor listeden kalkar ama aylık hakta sayılmaya devam eder (sil-yeniden üret döngüsü kotayı aşamaz); içerik boşaltılır.
  await d1.prepare("UPDATE org_reports SET status = 'deleted', content = '{}' WHERE id = ? AND org_id = ?").bind(id, identity.orgId).run();
  return { ok: true };
}

export async function saveSchedule(clientId: unknown, body: Record<string, unknown>) {
  const { d1, identity, plan } = await writerContext(clientId);
  if ((PLAN_RANK[plan] ?? 0) < PLAN_RANK.growth) throw new AdminHttpError(402, "Otomatik raporlar Growth ve üzeri paketlerde.");
  // Otomatik raporlar paketle açılır (Growth+); ayrı bir yayılım bayrağı beklenmez.
  const cadence = ["weekly", "monthly", "yearly"].includes(String(body.cadence)) ? String(body.cadence) as SchedulePlan["cadence"] : null;
  if (!cadence) throw bad("Sıklık geçersiz.");
  const time = /^([01]\d|2[0-3]):[0-5]\d$/.test(String(body.time)) ? String(body.time) : null;
  if (!time) throw bad("Saat geçersiz.");
  const name = text(body.name, 120);
  if (name.length < 2) throw bad("Plan adı en az 2 karakter olmalı.");
  const schedule: SchedulePlan = {
    id: typeof body.id === "string" && /^sch_[a-z0-9]{6,40}$/.test(body.id) ? body.id : newId("sch"), name, cadence, time,
    day: Math.max(0, Math.min(31, Number(body.day) || 0)), month: Math.max(0, Math.min(11, Number(body.month) || 0)),
    scope: text(body.scope, 120) || "Tüm şubeler", format: body.format === "PDF + Excel" ? "PDF + Excel" : "PDF",
    recipients: Array.isArray(body.recipients) ? body.recipients.map((item) => text(item, 120).toLocaleLowerCase("en-US")).filter((item) => EMAIL_PATTERN.test(item)).slice(0, 20) : [], active: body.active !== false,
  };
  // Şube kapsamlı kullanıcı yalnız kendi şubelerini kapsayan plan kurar ("Tüm şubeler" onun şubelerine daraltılır).
  const scope = identity.userId ? await userBranchScope(d1, identity.userId) : null;
  if (scope) {
    const asked = schedule.scope === "Tüm şubeler" ? [...scope] : schedule.scope.split(", ");
    if (asked.some((name) => !scope.has(name))) throw new AdminHttpError(403, "Yalnız yetkili olduğunuz şubeler için otomatik rapor kurabilirsiniz.");
    schedule.scope = asked.join(", ").slice(0, 120);
  }
  if (schedule.active) {
    const quota = await quotaFor(d1, identity.orgId, plan, schedule.id);
    const needed = sendsThisMonth(schedule);
    if (quota.remaining !== null && needed > quota.remaining) throw new AdminHttpError(402, `Bu plan bu ay ${needed} rapor üretir; kalan hakkınız ${quota.remaining}. Yeni hak ${quota.resetsAt} tarihinde tanımlanır; planı durdurulmuş olarak kaydedebilir veya paketinizi yükseltebilirsiniz.`);
  }
  const next = nextRunAt(schedule)?.toISOString() ?? null;
  await assertScheduleWithin(d1, identity, schedule.id);
  const exists = await d1.prepare("SELECT id FROM report_schedules WHERE id = ? AND org_id = ?").bind(schedule.id, identity.orgId).first<{ id: string }>();
  if (exists) {
    await d1.prepare("UPDATE report_schedules SET name = ?, cadence = ?, day = ?, month = ?, time = ?, scope = ?, format = ?, recipients = ?, active = ?, next_run_at = ? WHERE id = ?")
      .bind(schedule.name, schedule.cadence, schedule.day, schedule.month, schedule.time, schedule.scope, schedule.format, JSON.stringify(schedule.recipients), schedule.active ? 1 : 0, next, schedule.id).run();
  } else {
    await d1.prepare("INSERT INTO report_schedules (id, org_id, name, cadence, day, month, time, scope, format, recipients, active, next_run_at, last_run_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?)")
      .bind(schedule.id, identity.orgId, schedule.name, schedule.cadence, schedule.day, schedule.month, schedule.time, schedule.scope, schedule.format, JSON.stringify(schedule.recipients), schedule.active ? 1 : 0, next, nowIso()).run();
  }
  return { ok: true, id: schedule.id, nextRunAt: next };
}

export async function deleteSchedule(clientId: unknown, id: string) {
  const { d1, identity } = await writerContext(clientId);
  await assertScheduleWithin(d1, identity, id);
  await d1.prepare("DELETE FROM report_schedules WHERE id = ? AND org_id = ?").bind(id, identity.orgId).run();
  return { ok: true };
}

/* ------------------------------------------------------- Otomatik üretim */

const CADENCE_DAYS: Record<string, { days: number; label: string }> = { weekly: { days: 7, label: "Son 7 gün" }, monthly: { days: 30, label: "Son 30 gün" }, yearly: { days: 365, label: "Son 12 ay" } };

/** Planın raporunu sunucuda hesaplar (tarayıcıdaki "Rapor oluştur" ile aynı içerik sözleşmesi). */
async function buildScheduledContent(d1: D1Like, orgId: string, schedule: ScheduleDto): Promise<ReportContent | null> {
  const org = await d1.prepare("SELECT name FROM organizations WHERE id = ?").bind(orgId).first<{ name: string }>();
  const logo = (await readOrgSettings(d1, orgId) as { business?: { logo?: string } }).business?.logo || undefined;
  const period = CADENCE_DAYS[schedule.cadence] ?? CADENCE_DAYS.monthly;
  const since = Date.now() - period.days * 86_400_000;
  const reviews = (await listReviews(d1, orgId)).filter((review) => new Date(review.reviewAt).getTime() >= since && (schedule.scope === "Tüm şubeler" || schedule.scope.split(", ").includes(review.branch)));
  if (!reviews.length) return null;
  const connections = (await d1.prepare("SELECT provider, status, last_sync_at, error, sync_count FROM integration_connections WHERE org_id = ?").bind(orgId).all<{ provider: string; status: string; last_sync_at: string | null; error: string | null; sync_count: number }>()).results
    .map((row) => ({ provider: row.provider, status: row.status, lastSyncAt: row.last_sync_at, error: row.error, syncCount: row.sync_count }));
  const computed = computeWorkspace(reviews, connections);
  const platforms = computed.platformStats;
  const volume = platforms.reduce((sum, item) => sum + item.volume, 0);
  const kpis = [
    { label: "Ortalama puan", value: volume ? (platforms.reduce((sum, item) => sum + item.score * item.volume, 0) / volume).toLocaleString("tr-TR", { maximumFractionDigits: 2 }) : "—" },
    { label: "Yeni yorum", value: reviews.length.toLocaleString("tr-TR") },
    { label: "Yanıt oranı", value: platforms.length ? `%${Math.round(platforms.reduce((sum, item) => sum + item.response, 0) / platforms.length)}` : "—" },
    { label: "Ort. yanıt süresi", value: platforms.length ? `${Math.round(platforms.reduce((sum, item) => sum + item.responseMinutes, 0) / platforms.length)} dk` : "—" },
  ];
  return {
    title: schedule.name, business: org?.name ?? "İşletme", logo, period: period.label, scope: schedule.scope, generatedAt: nowIso(), summary: "", highlights: [], recommendations: [], kpis,
    sections: ["Yönetici özeti", "KPI", "Platformlar", "Şubeler", "Konular"],
    platforms: platforms.map(({ name, score, volume: count, response, positive, negative }) => ({ name, score, volume: count, response, positive, negative })),
    branches: computed.branchStats.map(({ name, score, volume: count, responseMinutes, risk, issue }) => ({ name, score, volume: count, responseMinutes, risk, issue })),
    topics: { praise: computed.topicsBySentiment.positive.slice(0, 5).map((topic) => topic.label), complaints: computed.topicsBySentiment.negative.slice(0, 5).map((topic) => topic.label) },
  };
}

/** Zamanı gelen planları çalıştırır (bir turda en fazla 3); hak yoksa veya veri yoksa o çalışma atlanır ve sonraki tarih yazılır. */
export async function runDueSchedules(d1: D1Like, orgId?: string) {
  const now = nowIso();
  const due = (await (orgId
    ? d1.prepare("SELECT * FROM report_schedules WHERE org_id = ? AND active = 1 AND next_run_at IS NOT NULL AND next_run_at <= ? ORDER BY next_run_at LIMIT 3").bind(orgId, now)
    : d1.prepare("SELECT * FROM report_schedules WHERE active = 1 AND next_run_at IS NOT NULL AND next_run_at <= ? ORDER BY next_run_at LIMIT 3").bind(now)).all<ScheduleRow>()).results;
  for (const row of due) {
    const schedule = toPlan(row);
    // Önce sonraki tarihi yaz: paralel tetiklemede aynı çalışma iki kez üretilmez.
    const claimed = await d1.prepare("UPDATE report_schedules SET next_run_at = ?, last_run_at = ? WHERE id = ? AND next_run_at = ? RETURNING id")
      .bind(nextRunAt(schedule, new Date(Date.now() + 60_000))?.toISOString() ?? null, now, row.id, row.next_run_at).first<{ id: string }>();
    if (!claimed) continue;
    const org = await d1.prepare("SELECT plan FROM organizations WHERE id = ?").bind(row.org_id).first<{ plan: string }>();
    const limit = quotaLimit(org?.plan ?? "trial");
    const generated = (await d1.prepare("SELECT COUNT(*) AS count FROM org_reports WHERE org_id = ? AND status != 'failed' AND created_at >= ?").bind(row.org_id, monthStart().toISOString()).first<{ count: number }>())?.count ?? 0;
    if (limit !== null && generated >= limit) continue;
    const content = await buildScheduledContent(d1, row.org_id, schedule);
    if (!content) continue;
    const id = newId("rpt");
    await d1.prepare("INSERT INTO org_reports (id, org_id, name, type, period, author, pages, size, status, content, schedule_id, created_at) VALUES (?, ?, ?, 'Marka', ?, 'Otomatik plan', 4, '0,8 MB', 'generating', ?, ?, ?)")
      .bind(id, row.org_id, schedule.name, content.period, JSON.stringify(content), schedule.id, nowIso()).run();
    const report = await finishReport(d1, { orgId: row.org_id, userId: null, email: "Otomatik rapor" }, row.org_id, id, content);
    await emailReport(d1, row.org_id, schedule, id, report?.content ?? content);
  }
}

/** Otomatik raporu alıcılara e-postalar: yönetici özeti, KPI'lar ve arşivdeki raporun bağlantısı (PDF arşivden indirilir). */
async function emailReport(d1: D1Like, orgId: string, schedule: ScheduleDto, reportId: string, content: ReportContent) {
  const recipients = schedule.recipients.filter((item) => EMAIL_PATTERN.test(item));
  if (!recipients.length) return;
  const link = `${await appUrl(requestOrigin())}/dashboard/reports/archive?report=${reportId}`;
  const lines = [
    `${content.business} · ${content.title}`, `${content.period} · ${content.scope}`, "",
    ...content.kpis.map((kpi) => `${kpi.label}: ${kpi.value}`), "",
    content.summary ? `Yönetici özeti\n${content.summary}` : "",
    content.recommendations?.length ? `\nÖneriler\n${content.recommendations.map((item, index) => `${index + 1}. ${item}`).join("\n")}` : "",
    "", `Raporun tamamı ve PDF: ${link}`,
  ];
  await sendEmail(d1, { to: recipients, orgId, template: `report:${schedule.id}`, subject: `${content.title} · ${content.period}`, text: lines.filter((line, index, all) => line || all[index - 1]).join("\n") });
}

/** Zamanlanmış görev: bütün işletmelerin zamanı gelen planları. */
export async function tickReportSchedules() {
  await runDueSchedules(await reviewDb());
}
