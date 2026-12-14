import { ORG_STATUSES, PLAN_KEYS, can } from "@/lib/admin/permissions";
import type { AdminContext } from "./auth";
import { all, audit, bad, first, isoDate, like, mustFind, normalizeTags, oneOf, run, str, where, type Input, type Route } from "./http";
import { AdminHttpError, newId, nowIso, type D1Like } from "./runtime";
import { fillTemplate, sendEmail } from "@/lib/email/server";
import { runInBackground } from "@/lib/runtime-context";

/*
 * Ekip ve iletişim: görevler (müşteri takibi), e-posta şablonları, kampanyalar ve global arama.
 * E-postalar Resend ile gönderilir (lib/email/server.ts); e-posta kampanyası yalnız pazarlama izni veren kullanıcılara gider (ETK/İYS),
 * uygulama içi kampanya hedef kitlenin panelinde 14 gün duyuru olarak görünür (lib/customer/platform.ts).
 */

/* ------------------------------------------------------------------- Görevler */

async function listTasks(ctx: AdminContext, { query }: Input) {
  const filter = where();
  const status = query.get("status") ?? "open";
  if (status !== "all") filter.add("t.status = ?", oneOf(status, ["open", "done"] as const, "Durum"));
  const scope = query.get("scope");
  if (scope === "mine") filter.add("t.assignee_id = ?", ctx.admin.id);
  if (scope === "unassigned") filter.add("t.assignee_id IS NULL");
  if (scope === "overdue") filter.add("t.status = 'open' AND t.due_at < ?", nowIso());
  const org = query.get("org");
  if (org) filter.add("t.org_id = ?", org);
  const [items, counts, admins] = await Promise.all([
    all(ctx, `SELECT t.*, o.name AS org_name, a.name AS assignee_name FROM admin_tasks t LEFT JOIN organizations o ON o.id = t.org_id LEFT JOIN admin_users a ON a.id = t.assignee_id ${filter.sql()}
      ORDER BY t.status, CASE t.priority WHEN 'high' THEN 0 WHEN 'normal' THEN 1 ELSE 2 END, t.due_at IS NULL, t.due_at LIMIT 200`, ...filter.binds),
    first<{ open: number; mine: number; overdue: number; done7: number }>(ctx, `SELECT SUM(CASE WHEN status = 'open' THEN 1 ELSE 0 END) AS open,
      SUM(CASE WHEN status = 'open' AND assignee_id = ? THEN 1 ELSE 0 END) AS mine,
      SUM(CASE WHEN status = 'open' AND due_at < ? THEN 1 ELSE 0 END) AS overdue,
      SUM(CASE WHEN status = 'done' AND done_at >= ? THEN 1 ELSE 0 END) AS done7 FROM admin_tasks`, ctx.admin.id, nowIso(), new Date(Date.now() - 7 * 86_400_000).toISOString()),
    all(ctx, "SELECT id, name FROM admin_users WHERE status = 'active' ORDER BY name"),
  ]);
  return { items, counts, admins };
}

async function createTask(ctx: AdminContext, { body }: Input) {
  const title = str(body, "title", { required: true, max: 200, label: "Görev" })!;
  const orgId = str(body, "orgId", { max: 60 }) ?? null;
  if (orgId && !(await first(ctx, "SELECT id FROM organizations WHERE id = ?", orgId))) throw bad("İşletme bulunamadı.");
  const assigneeId = str(body, "assigneeId", { max: 60 }) ?? ctx.admin.id;
  if (!(await first(ctx, "SELECT id FROM admin_users WHERE id = ? AND status = 'active'", assigneeId))) throw bad("Atanan yönetici bulunamadı.");
  const id = newId("task");
  await run(ctx, "INSERT INTO admin_tasks (id, title, org_id, assignee_id, priority, status, due_at, created_by, created_at) VALUES (?, ?, ?, ?, ?, 'open', ?, ?, ?)",
    id, title, orgId, assigneeId, oneOf(body.priority ?? "normal", ["low", "normal", "high"] as const, "Öncelik"), isoDate(body.dueAt, "Son tarih"), ctx.admin.email, nowIso());
  await audit(ctx, "tasks.create", orgId ? "organization" : "task", orgId ?? id, `Görev oluşturuldu: ${title}`);
  return { id };
}

async function updateTask(ctx: AdminContext, { params, body }: Input) {
  const task = await mustFind<{ id: string; title: string; org_id: string | null; status: string }>(ctx, "SELECT id, title, org_id, status FROM admin_tasks WHERE id = ?", params.id, "Görev");
  const changes: Record<string, unknown> = {};
  if ("status" in body) {
    changes.status = oneOf(body.status, ["open", "done"] as const, "Durum");
    // Aynı duruma tekrar yazmak tamamlanma zamanını kaydırmasın.
    if (changes.status !== task.status) changes.done_at = changes.status === "done" ? nowIso() : null;
  }
  if ("title" in body) changes.title = str(body, "title", { required: true, max: 200, label: "Görev" });
  if ("priority" in body) changes.priority = oneOf(body.priority, ["low", "normal", "high"] as const, "Öncelik");
  if ("dueAt" in body) changes.due_at = isoDate(body.dueAt, "Son tarih");
  if ("assigneeId" in body) {
    const assignee = String(body.assigneeId ?? "");
    if (!(await first(ctx, "SELECT id FROM admin_users WHERE id = ? AND status = 'active'", assignee))) throw bad("Atanan yönetici bulunamadı.");
    changes.assignee_id = assignee;
  }
  const keys = Object.keys(changes);
  if (!keys.length) throw bad("Değişiklik yok.");
  await run(ctx, `UPDATE admin_tasks SET ${keys.map((key) => `${key} = ?`).join(", ")} WHERE id = ?`, ...keys.map((key) => changes[key]), task.id);
  if (changes.status && changes.status !== task.status) await audit(ctx, changes.status === "done" ? "tasks.done" : "tasks.reopen", task.org_id ? "organization" : "task", task.org_id ?? task.id, `Görev ${changes.status === "done" ? "tamamlandı" : "yeniden açıldı"}: ${task.title}`);
  return { ok: true };
}

async function deleteTask(ctx: AdminContext, { params }: Input) {
  const task = await mustFind<{ id: string; title: string; created_by: string }>(ctx, "SELECT id, title, created_by FROM admin_tasks WHERE id = ?", params.id, "Görev");
  if (task.created_by !== ctx.admin.email && !can(ctx.admin.role, "orgs.write")) throw new AdminHttpError(403, "Yalnız kendi oluşturduğunuz görevi silebilirsiniz.");
  await run(ctx, "DELETE FROM admin_tasks WHERE id = ?", task.id);
  await audit(ctx, "tasks.delete", "task", task.id, `Görev silindi: ${task.title}`);
  return { ok: true };
}

/* ---------------------------------------------------------- E-posta şablonları */

async function listTemplates(ctx: AdminContext) {
  return { items: await all(ctx, "SELECT * FROM email_templates ORDER BY name") };
}

async function updateTemplate(ctx: AdminContext, { params, body }: Input) {
  const template = await mustFind<{ key: string; name: string; variables: string }>(ctx, "SELECT key, name, variables FROM email_templates WHERE key = ?", params.key, "Şablon");
  const subject = str(body, "subject", { required: true, max: 160, label: "Konu" })!;
  const text = str(body, "body", { required: true, max: 6000, label: "Metin" })!;
  const allowed = new Set(template.variables.split(",").filter(Boolean));
  const unknown = Array.from(`${subject} ${text}`.matchAll(/\{\{\s*([a-z_]+)\s*\}\}/g), (match) => match[1]).filter((name) => !allowed.has(name));
  if (unknown.length) throw bad(`Tanımsız değişken: ${Array.from(new Set(unknown)).map((name) => `{{${name}}}`).join(", ")}`);
  await run(ctx, "UPDATE email_templates SET subject = ?, body = ?, updated_at = ?, updated_by = ? WHERE key = ?", subject, text, nowIso(), ctx.admin.email, template.key);
  await audit(ctx, "comms.template_update", "template", template.key, `E-posta şablonu güncellendi: ${template.name}`);
  return { ok: true };
}

async function testTemplate(ctx: AdminContext, { params }: Input) {
  const template = await mustFind<{ key: string; name: string; subject: string; body: string; variables: string }>(ctx, "SELECT key, name, subject, body, variables FROM email_templates WHERE key = ?", params.key, "Şablon");
  // Değişkenler örnek değerle doldurulur ({{ad}} → [ad]).
  const sample = Object.fromEntries(template.variables.split(",").filter(Boolean).map((name) => [name, `[${name}]`]));
  const result = await sendEmail(ctx.d1, { to: ctx.admin.email, subject: `[Test] ${fillTemplate(template.subject, sample)}`, text: fillTemplate(template.body, sample), template: `test:${template.key}` });
  await audit(ctx, "comms.template_test", "template", template.key, `Test e-postası ${ctx.admin.email}: ${result.sent ? "gönderildi" : `gönderilemedi (${result.error})`} · ${template.name}`);
  if (!result.sent) throw new AdminHttpError(502, `Test e-postası gönderilemedi: ${result.error ?? "bilinmeyen hata"}`);
  return { ok: true, message: `Test e-postası ${ctx.admin.email} adresine gönderildi.` };
}

/* ------------------------------------------------------------------ Kampanyalar */

type Audience = { plans: string[]; statuses: string[]; tags: string[]; roles: string[] };

function parseAudience(raw: unknown): Audience {
  const source = raw && typeof raw === "object" ? raw as Record<string, unknown> : {};
  const list = (value: unknown, allowed?: readonly string[]) => (Array.isArray(value) ? value.filter((item): item is string => typeof item === "string" && (!allowed || allowed.includes(item))) : []);
  const roles = list(source.roles, ["Owner", "Admin", "Manager", "Viewer"]);
  return { plans: list(source.plans, PLAN_KEYS), statuses: list(source.statuses, ORG_STATUSES.filter((status) => status !== "deleted")), tags: normalizeTags(source.tags).split(",").filter(Boolean), roles: roles.length ? roles : ["Owner"] };
}

async function countAudience(ctx: AdminContext, audience: Audience) {
  return countAudienceRaw(ctx.d1, audience);
}

async function countAudienceRaw(d1: D1Like, audience: Audience) {
  const filter = audienceFilter(audience);
  const row = await d1.prepare(`SELECT COUNT(DISTINCT u.email) AS users, COUNT(DISTINCT o.id) AS orgs FROM platform_users u JOIN organizations o ON o.id = u.org_id ${filter.sql()}`).bind(...filter.binds).first<{ users: number; orgs: number }>();
  return { users: row?.users ?? 0, orgs: row?.orgs ?? 0 };
}

/** E-posta kampanyasını gönderir: yalnız pazarlama izni olan alıcılar (ETK/İYS); durum sending → sent. Uygulama içi kampanya yalnız "sent" olur. */
export async function deliverCampaign(d1: D1Like, id: string) {
  const campaign = await d1.prepare("UPDATE campaigns SET status = 'sending', updated_at = ? WHERE id = ? AND status IN ('queued', 'scheduled') RETURNING id, channel, subject, body, audience")
    .bind(nowIso(), id).first<{ id: string; channel: string; subject: string; body: string; audience: string }>();
  if (!campaign) return 0;
  const audience = parseAudience(JSON.parse(campaign.audience));
  let delivered = 0;
  if (campaign.channel === "email") {
    const filter = audienceFilter(audience);
    const users = (await d1.prepare(`SELECT u.email, MIN(u.name) AS name, MAX(u.preferences) AS preferences, MIN(o.id) AS org_id FROM platform_users u JOIN organizations o ON o.id = u.org_id ${filter.sql()} GROUP BY u.email`).bind(...filter.binds)
      .all<{ email: string; name: string; preferences: string; org_id: string }>()).results;
    for (const user of users) {
      let marketing = false;
      try { marketing = Boolean((JSON.parse(user.preferences || "{}") as { consents?: { marketing?: boolean } }).consents?.marketing); } catch { marketing = false; }
      if (!marketing) continue;
      // Tek alıcıdaki hata kampanyayı "sending" durumunda asılı bırakmasın; kalan alıcılara devam edilir.
      try {
        const result = await sendEmail(d1, {
          to: user.email, orgId: user.org_id, template: `campaign:${campaign.id}`, subject: campaign.subject,
          text: `${fillTemplate(campaign.body, { first_name: (user.name || "").split(/\s+/)[0] })}\n\nBu e-postayı pazarlama izniniz olduğu için aldınız. İzninizi Hesabım › Gizlilik ve veriler bölümünden geri alabilirsiniz.`,
        });
        if (result.sent) delivered += 1;
      } catch { /* sendEmail hatayı email_log'a yazar */ }
    }
  } else {
    delivered = (await countAudienceRaw(d1, audience)).users;
  }
  await d1.prepare("UPDATE campaigns SET status = 'sent', recipients = ?, updated_at = ? WHERE id = ?").bind(delivered, nowIso(), campaign.id).run();
  return delivered;
}

/** Zamanı gelen planlı kampanyalar (Worker cron / /api/cron). */
export async function tickCampaigns(d1: D1Like) {
  const due = (await d1.prepare("SELECT id FROM campaigns WHERE status IN ('scheduled', 'queued') AND scheduled_at <= ? LIMIT 5").bind(nowIso()).all<{ id: string }>()).results;
  for (const item of due) await deliverCampaign(d1, item.id);
  return due.length;
}

/** Uygulama içi kampanyanın bir işletme/kullanıcıya uyup uymadığı (müşteri paneli duyuruları). */
export function audienceMatches(raw: string, org: { plan: string; status: string; tags: string }, role: string) {
  let audience: Audience;
  try { audience = parseAudience(JSON.parse(raw)); } catch { return false; }
  const tags = org.tags.split(",").map((tag) => tag.trim()).filter(Boolean);
  return (!audience.plans.length || audience.plans.includes(org.plan)) && (!audience.statuses.length || audience.statuses.includes(org.status))
    && audience.tags.every((tag) => tags.includes(tag)) && (!audience.roles.length || audience.roles.includes(role));
}

function audienceFilter(audience: Audience) {
  const filter = where();
  filter.add("o.status != 'deleted'");
  filter.add("u.status = 'active'");
  if (audience.plans.length) filter.add(`o.plan IN (${audience.plans.map(() => "?").join(",")})`, ...audience.plans);
  if (audience.statuses.length) filter.add(`o.status IN (${audience.statuses.map(() => "?").join(",")})`, ...audience.statuses);
  if (audience.roles.length) filter.add(`u.role IN (${audience.roles.map(() => "?").join(",")})`, ...audience.roles);
  for (const tag of audience.tags) filter.add("(',' || o.tags || ',') LIKE ? ESCAPE '\\'", like(`,${tag},`));
  return filter;
}

async function listCampaigns(ctx: AdminContext) {
  return { items: await all(ctx, "SELECT * FROM campaigns ORDER BY created_at DESC LIMIT 100") };
}

async function estimateCampaign(ctx: AdminContext, { body }: Input) {
  return countAudience(ctx, parseAudience(body.audience));
}

async function saveCampaign(ctx: AdminContext, { params, body }: Input) {
  const title = str(body, "title", { required: true, max: 120, label: "Başlık" })!;
  const channel = oneOf(body.channel ?? "email", ["email", "in_app"] as const, "Kanal");
  const subject = str(body, "subject", { required: channel === "email", max: 160, label: "Konu" }) ?? title;
  const text = str(body, "body", { required: true, max: 6000, label: "Metin" })!;
  const audience = parseAudience(body.audience);
  const { users } = await countAudience(ctx, audience);
  const now = nowIso();
  if (params.id) {
    const campaign = await mustFind<{ id: string; status: string }>(ctx, "SELECT id, status FROM campaigns WHERE id = ?", params.id, "Kampanya");
    if (!["draft", "scheduled"].includes(campaign.status)) throw bad("Gönderilmiş veya iptal edilmiş kampanya düzenlenemez.");
    await run(ctx, "UPDATE campaigns SET title = ?, channel = ?, subject = ?, body = ?, audience = ?, recipients = ?, updated_at = ? WHERE id = ?", title, channel, subject, text, JSON.stringify(audience), users, now, campaign.id);
    await audit(ctx, "comms.campaign_update", "campaign", campaign.id, `Kampanya güncellendi: ${title}`);
    return { id: campaign.id };
  }
  const id = newId("cmp");
  await run(ctx, "INSERT INTO campaigns (id, title, channel, subject, body, audience, recipients, status, scheduled_at, created_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, 'draft', NULL, ?, ?, ?)", id, title, channel, subject, text, JSON.stringify(audience), users, ctx.admin.email, now, now);
  await audit(ctx, "comms.campaign_create", "campaign", id, `Kampanya taslağı: ${title} (${users} alıcı)`);
  return { id };
}

async function campaignAction(ctx: AdminContext, { params, body }: Input) {
  const campaign = await mustFind<{ id: string; title: string; status: string; audience: string }>(ctx, "SELECT id, title, status, audience FROM campaigns WHERE id = ?", params.id, "Kampanya");
  const type = oneOf(body.type, ["schedule", "send", "cancel"] as const, "İşlem");
  const now = nowIso();
  if (type === "cancel") {
    if (!["draft", "scheduled"].includes(campaign.status)) throw bad("Bu kampanya iptal edilemez.");
    // Koşullu: zamanlayıcı bu arada gönderimi sahiplendiyse (sending) iptal yanlışlıkla "iptal edildi" göstermez.
    const cancelled = await ctx.d1.prepare("UPDATE campaigns SET status = 'cancelled', updated_at = ? WHERE id = ? AND status IN ('draft', 'scheduled')").bind(now, campaign.id).run() as { meta?: { changes?: number } };
    if (cancelled?.meta?.changes === 0) throw bad("Kampanya gönderilmeye başladı; artık iptal edilemez.");
  } else {
    if (!["draft", "scheduled"].includes(campaign.status)) throw bad("Kampanya zaten gönderilmiş veya iptal edilmiş.");
    const { users } = await countAudience(ctx, parseAudience(JSON.parse(campaign.audience)));
    if (!users) throw bad("Hedef kitlede alıcı yok.");
    if (type === "schedule") {
      const at = isoDate(body.scheduledAt, "Gönderim zamanı", { required: true })!;
      if (new Date(at) <= new Date()) throw bad("Gönderim zamanı gelecekte olmalı.");
      await run(ctx, "UPDATE campaigns SET status = 'scheduled', scheduled_at = ?, recipients = ?, updated_at = ? WHERE id = ?", at, users, now, campaign.id);
    } else {
      await run(ctx, "UPDATE campaigns SET status = 'queued', scheduled_at = ?, recipients = ?, updated_at = ? WHERE id = ?", now, users, now, campaign.id);
      runInBackground(() => deliverCampaign(ctx.d1, campaign.id));
    }
  }
  const labels = { schedule: "planlandı", send: "gönderiliyor", cancel: "iptal edildi" };
  await audit(ctx, `comms.campaign_${type}`, "campaign", campaign.id, `Kampanya ${labels[type]}: ${campaign.title}`);
  return { ok: true, message: type === "send" ? "Kampanya gönderiliyor. E-posta kampanyası yalnız pazarlama izni veren kullanıcılara gider; ulaşan kişi sayısı listede görünür." : `Kampanya ${labels[type]}.` };
}

/* --------------------------------------------------------------- Global arama */

async function search(ctx: AdminContext, { query }: Input) {
  const q = query.get("q")?.trim() ?? "";
  if (q.length < 2) return { orgs: [], users: [], invoices: [], tickets: [] };
  const pattern = like(q);
  const [orgs, users, invoices, tickets] = await Promise.all([
    can(ctx.admin.role, "orgs.read") ? all(ctx, "SELECT id, name, plan, status, city FROM organizations WHERE (name LIKE ? ESCAPE '\\' OR owner_email LIKE ? ESCAPE '\\' OR id = ?) ORDER BY status = 'deleted', name LIMIT 6", pattern, pattern, q) : [],
    can(ctx.admin.role, "users.read") ? all(ctx, "SELECT u.id, u.name, u.email, u.org_id, o.name AS org_name FROM platform_users u JOIN organizations o ON o.id = u.org_id WHERE u.name LIKE ? ESCAPE '\\' OR u.email LIKE ? ESCAPE '\\' LIMIT 6", pattern, pattern) : [],
    can(ctx.admin.role, "billing.read") ? all(ctx, "SELECT i.id, i.number, i.status, i.amount_cents, i.org_id, o.name AS org_name FROM invoices i JOIN organizations o ON o.id = i.org_id WHERE i.number LIKE ? ESCAPE '\\' LIMIT 5", pattern) : [],
    can(ctx.admin.role, "tickets.read") ? all(ctx, "SELECT t.id, t.number, t.subject, t.status FROM support_tickets t WHERE t.subject LIKE ? ESCAPE '\\' OR CAST(t.number AS TEXT) = ? LIMIT 5", pattern, q.replace("#", "")) : [],
  ]);
  return { orgs, users, invoices, tickets };
}

/* ------------------------------------------------------------ Site talepleri */

/** Sitedeki iletişim formundan gelen talepler (lib/site/leads.ts). */
async function listLeads(ctx: AdminContext, { query }: Input) {
  const filter = where();
  const status = query.get("status") ?? "open";
  if (status === "open") filter.add("status != 'closed'");
  else if (status !== "all") filter.add("status = ?", oneOf(status, ["new", "contacted", "closed"] as const, "Durum"));
  const [items, counts] = await Promise.all([
    all(ctx, `SELECT id, name, email, company, phone, topic, branches, message, status, created_at FROM site_leads ${filter.sql()} ORDER BY CASE status WHEN 'new' THEN 0 WHEN 'contacted' THEN 1 ELSE 2 END, created_at DESC LIMIT 200`, ...filter.binds),
    first<{ new: number; contacted: number; closed: number }>(ctx, "SELECT SUM(CASE WHEN status = 'new' THEN 1 ELSE 0 END) AS new, SUM(CASE WHEN status = 'contacted' THEN 1 ELSE 0 END) AS contacted, SUM(CASE WHEN status = 'closed' THEN 1 ELSE 0 END) AS closed FROM site_leads"),
  ]);
  return { items, counts: { new: counts?.new ?? 0, contacted: counts?.contacted ?? 0, closed: counts?.closed ?? 0 } };
}

async function updateLead(ctx: AdminContext, { params, body }: Input) {
  const lead = await mustFind<{ id: string; email: string }>(ctx, "SELECT id, email FROM site_leads WHERE id = ?", params.id, "Talep");
  const status = oneOf(body.status, ["new", "contacted", "closed"] as const, "Durum");
  await run(ctx, "UPDATE site_leads SET status = ? WHERE id = ?", status, lead.id);
  await audit(ctx, "comms.lead", "site_lead", lead.id, `${lead.email} site talebi → ${({ new: "Yeni", contacted: "İletişime geçildi", closed: "Kapatıldı" } as const)[status]}`);
  return { ok: true };
}

export const ENGAGE_ROUTES: Route[] = [
  { method: "GET", path: "leads", permission: "comms.read", handler: listLeads },
  { method: "PATCH", path: "leads/:id", permission: "comms.write", handler: updateLead },
  { method: "GET", path: "tasks", permission: "tasks.read", handler: listTasks },
  { method: "POST", path: "tasks", permission: "tasks.write", handler: createTask },
  { method: "PATCH", path: "tasks/:id", permission: "tasks.write", handler: updateTask },
  { method: "DELETE", path: "tasks/:id", permission: "tasks.write", handler: deleteTask },
  { method: "GET", path: "templates", permission: "comms.read", handler: listTemplates },
  { method: "PATCH", path: "templates/:key", permission: "comms.write", handler: updateTemplate },
  { method: "POST", path: "templates/:key/test", permission: "comms.write", handler: testTemplate },
  { method: "GET", path: "campaigns", permission: "comms.read", handler: listCampaigns },
  { method: "POST", path: "campaigns/estimate", permission: "comms.read", handler: estimateCampaign },
  { method: "POST", path: "campaigns", permission: "comms.write", handler: saveCampaign },
  { method: "PATCH", path: "campaigns/:id", permission: "comms.write", handler: saveCampaign },
  { method: "POST", path: "campaigns/:id/actions", permission: "comms.write", handler: campaignAction },
  { method: "GET", path: "search", permission: null, handler: search },
];
