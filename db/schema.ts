import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

/*
 * Qualytiq platform yönetimi (/admin) veri modeli — Cloudflare D1 (SQLite).
 * Zamanlar ISO 8601 metin, para birimleri kuruş/cent tamsayı (USD) olarak tutulur.
 * Migration: `npm run db:generate` → drizzle/*.sql (yayında platform uygular; yerelde
 * lib/admin/server/bootstrap.ts aynı SQL'i idempotent çalıştırır).
 */

/* ---------------------------------------------------------------- Yöneticiler */

export const adminUsers = sqliteTable("admin_users", {
  id: text("id").primaryKey(),
  email: text("email").notNull(),
  name: text("name").notNull(),
  role: text("role").notNull(), // owner | admin | finance | support | viewer
  passwordHash: text("password_hash").notNull(),
  passwordSalt: text("password_salt").notNull(),
  status: text("status").notNull().default("active"), // active | disabled
  lastLoginAt: text("last_login_at"),
  createdAt: text("created_at").notNull(),
  // İki adımlı doğrulama (TOTP): sır APP_SECRET ile şifreli; totp_enabled_at doluysa girişte kod istenir. Kurtarma kodları yalnız SHA-256 özetiyle (JSON dizi).
  totpSecret: text("totp_secret"),
  /** Son kabul edilen TOTP adımı (aynı kod ikinci kez geçmez). */
  totpLastStep: integer("totp_last_step"),
  totpEnabledAt: text("totp_enabled_at"),
  recoveryCodes: text("recovery_codes"),
}, (table) => [uniqueIndex("admin_users_email_idx").on(table.email)]);

export const adminSessions = sqliteTable("admin_sessions", {
  id: text("id").primaryKey(),
  tokenHash: text("token_hash").notNull(),
  adminId: text("admin_id").notNull(),
  ip: text("ip"),
  userAgent: text("user_agent"),
  createdAt: text("created_at").notNull(),
  lastSeenAt: text("last_seen_at").notNull(),
  expiresAt: text("expires_at").notNull(),
  revokedAt: text("revoked_at"),
}, (table) => [uniqueIndex("admin_sessions_token_idx").on(table.tokenHash), index("admin_sessions_admin_idx").on(table.adminId), index("admin_sessions_expires_idx").on(table.expiresAt)]);

export const adminLoginAttempts = sqliteTable("admin_login_attempts", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  key: text("key").notNull(),
  success: integer("success").notNull(),
  createdAt: text("created_at").notNull(),
}, (table) => [index("admin_login_attempts_key_idx").on(table.key, table.createdAt), index("admin_login_attempts_created_idx").on(table.createdAt)]);

/* ------------------------------------------------------- Müşteriler ve kullanıcılar */

export const organizations = sqliteTable("organizations", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  sector: text("sector").notNull(),
  country: text("country").notNull(),
  city: text("city").notNull(),
  ownerEmail: text("owner_email").notNull(),
  plan: text("plan").notNull(), // trial | starter | growth | pro | enterprise
  billingCycle: text("billing_cycle").notNull().default("monthly"), // monthly | yearly
  status: text("status").notNull(), // trial | active | past_due | suspended | cancelled | deleted
  mrrCents: integer("mrr_cents").notNull().default(0),
  extraSeats: integer("extra_seats").notNull().default(0),
  extraBranches: integer("extra_branches").notNull().default(0),
  walletCents: integer("wallet_cents").notNull().default(0),
  referralCode: text("referral_code"),
  referredBy: text("referred_by"),
  referralRewardedAt: text("referral_rewarded_at"),
  giftCents: integer("gift_cents").notNull().default(0),
  referralSignupRewardedAt: text("referral_signup_rewarded_at"),
  walletPlan: integer("wallet_plan").notNull().default(0),
  branches: integer("branches").notNull().default(1),
  aiQuota: integer("ai_quota").notNull(),
  aiUsed: integer("ai_used").notNull().default(0),
  aiBonus: integer("ai_bonus").notNull().default(0),
  trialEndsAt: text("trial_ends_at"),
  renewsAt: text("renews_at"),
  notes: text("notes").notNull().default(""),
  tags: text("tags").notNull().default(""), // virgülle ayrılmış etiketler (vip, pilot, risk…)
  accountManagerId: text("account_manager_id"),
  customUserLimit: integer("custom_user_limit"),
  customBranchLimit: integer("custom_branch_limit"),
  churnReason: text("churn_reason"),
  cancelledAt: text("cancelled_at"),
  // Paddle aboneliği (lib/billing/paddle.ts): müşteri/abonelik kimliği, kayıtlı ödeme yöntemi (JSON: marka, son 4 hane, son kullanma) ve planlı değişiklik.
  paddleCustomerId: text("paddle_customer_id"),
  paddleSubscriptionId: text("paddle_subscription_id"),
  /** Paddle müşterisinin fatura adresi ve işletme (vergi no) kayıtları; ödeme penceresi bunlarla önceden dolar. */
  paddleAddressId: text("paddle_address_id"),
  paddleBusinessId: text("paddle_business_id"),
  paymentMethod: text("payment_method"),
  autoRenew: integer("auto_renew").notNull().default(1),
  scheduledChange: text("scheduled_change"),
  /** Sonraki yenilemede uygulanacak düşürme (paket ve süre); yükseltme anında uygulanır, bu alanlar boşalır. */
  pendingPlan: text("pending_plan"),
  pendingCycle: text("pending_cycle"),
  /** Yorum kuyruğu işleyicisinin kilidi (aynı işletmede tek işleyici; süre dolunca serbest kalır). */
  queueLockUntil: text("queue_lock_until"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
}, (table) => [index("organizations_status_idx").on(table.status), index("organizations_plan_idx").on(table.plan)]);

export const platformUsers = sqliteTable("platform_users", {
  id: text("id").primaryKey(),
  orgId: text("org_id").notNull(),
  name: text("name").notNull(),
  email: text("email").notNull(),
  role: text("role").notNull(), // Owner | Admin | Manager | Viewer
  status: text("status").notNull(), // active | invited | suspended
  twoFactor: integer("two_factor").notNull().default(0),
  sessions: integer("sessions").notNull().default(1),
  lastActiveAt: text("last_active_at"),
  createdAt: text("created_at").notNull(),
  // Şube kapsamı: JSON şube adları dizisi; NULL = tüm şubeler (Owner her zaman tümü).
  branchScope: text("branch_scope"),
  // Müşteri girişi: PBKDF2-SHA256 şifre özeti ve tuzu (yönetici şifreleriyle aynı yöntem); NULL = henüz şifre belirlenmedi.
  passwordHash: text("password_hash"),
  passwordSalt: text("password_salt"),
  // Profil fotoğrafı: kullanıcının yüklediği, tarayıcıda 256 px kare JPEG'e küçültülmüş data URL; NULL = baş harfler.
  avatar: text("avatar"),
  // Hesabım (lib/customer/profile.ts): unvan, telefon, kişisel tercihler (JSON) ve iki adımlı doğrulama.
  title: text("title"),
  phone: text("phone"),
  preferences: text("preferences").notNull().default("{}"),
  totpSecret: text("totp_secret"),
  /** Son kabul edilen TOTP adımı (aynı kod ikinci kez geçmez). */
  totpLastStep: integer("totp_last_step"),
  recoveryCodes: text("recovery_codes"),
  // E-posta doğrulama zamanı (kayıt bağlantısı, davet veya şifre sıfırlama bağlantısı); NULL = doğrulanmadı.
  emailVerifiedAt: text("email_verified_at"),
  // 1 = yalnız işletme askıya alındığı için askıda; işletme yeniden açılınca yalnız bunlar açılır (tek tek askıya alınanlar kalır).
  suspendedByOrg: integer("suspended_by_org").notNull().default(0),
}, (table) => [index("platform_users_org_idx").on(table.orgId), index("platform_users_email_idx").on(table.email)]);

/* --------------------------------------------------------- Abonelik ve fiyat */

export const plans = sqliteTable("plans", {
  key: text("key").primaryKey(),
  name: text("name").notNull(),
  monthlyCents: integer("monthly_cents").notNull(),
  yearlyCents: integer("yearly_cents").notNull(),
  aiQuota: integer("ai_quota").notNull(),
  businesses: integer("businesses").notNull(),
  branches: integer("branches"),
  users: integer("users").notNull(),
  extraUserCents: integer("extra_user_cents").notNull(),
  supportHours: integer("support_hours"),
  active: integer("active").notNull().default(1),
  updatedAt: text("updated_at").notNull(),
});

/** Cüzdan hareketleri (2026-12-11): topup, referral, spend. Tutarlar USD sent. */
export const walletTransactions = sqliteTable("wallet_transactions", {
  id: text("id").primaryKey(),
  orgId: text("org_id").notNull(),
  kind: text("kind").notNull(),
  amountCents: integer("amount_cents").notNull(),
  paidCents: integer("paid_cents").notNull().default(0),
  note: text("note").notNull().default(""),
  providerRef: text("provider_ref"),
  status: text("status").notNull().default("active"),
  source: text("source").notNull().default("paid"),
  availableAt: text("available_at"),
  expiresAt: text("expires_at"),
  remainingCents: integer("remaining_cents").notNull().default(0),
  refOrgId: text("ref_org_id"),
  flag: text("flag"),
  createdAt: text("created_at").notNull(),
}, (table) => [index("wallet_transactions_org_idx").on(table.orgId, table.createdAt)]);

export const invoices = sqliteTable("invoices", {
  id: text("id").primaryKey(),
  orgId: text("org_id").notNull(),
  number: text("number").notNull(),
  period: text("period").notNull(),
  amountCents: integer("amount_cents").notNull(),
  status: text("status").notNull(), // paid | pending | failed | refunded | void
  issuedAt: text("issued_at").notNull(),
  paidAt: text("paid_at"),
  refundedCents: integer("refunded_cents").notNull().default(0),
  providerRef: text("provider_ref"), // Paddle işlem kimliği (txn_…)
}, (table) => [index("invoices_org_idx").on(table.orgId), index("invoices_status_idx").on(table.status)]);

/* -------------------------------------------------------------- Operasyon */

export const integrationConnections = sqliteTable("integration_connections", {
  id: text("id").primaryKey(),
  orgId: text("org_id").notNull(),
  provider: text("provider").notNull(),
  status: text("status").notNull(), // connected | error | disabled
  lastSyncAt: text("last_sync_at"),
  error: text("error"),
  syncCount: integer("sync_count").notNull().default(0),
  // Platform bağlantısı (lib/integrations): şifreli yapılandırma (belirteçler, konum/mülk kimlikleri), görünen hesap adı ve son okuma imleci.
  config: text("config"),
  account: text("account"),
  cursor: text("cursor"),
}, (table) => [index("integration_connections_org_idx").on(table.orgId)]);

export const aiUsageDaily = sqliteTable("ai_usage_daily", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  day: text("day").notNull(),
  orgId: text("org_id").notNull(),
  requests: integer("requests").notNull(),
  inputTokens: integer("input_tokens").notNull(),
  outputTokens: integer("output_tokens").notNull(),
  costMicros: integer("cost_micros").notNull(), // USD × 1.000.000
}, (table) => [index("ai_usage_day_idx").on(table.day), index("ai_usage_org_idx").on(table.orgId)]);

export const supportTickets = sqliteTable("support_tickets", {
  id: text("id").primaryKey(),
  number: integer("number").notNull(),
  orgId: text("org_id").notNull(),
  requesterEmail: text("requester_email").notNull(),
  subject: text("subject").notNull(),
  category: text("category").notNull(),
  priority: text("priority").notNull(), // low | normal | high | urgent
  status: text("status").notNull(), // open | pending | resolved | closed
  assigneeId: text("assignee_id"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
}, (table) => [index("support_tickets_status_idx").on(table.status)]);

export const ticketMessages = sqliteTable("ticket_messages", {
  id: text("id").primaryKey(),
  ticketId: text("ticket_id").notNull(),
  author: text("author").notNull(),
  authorType: text("author_type").notNull(), // customer | admin | note
  body: text("body").notNull(),
  createdAt: text("created_at").notNull(),
}, (table) => [index("ticket_messages_ticket_idx").on(table.ticketId)]);

export const announcements = sqliteTable("announcements", {
  id: text("id").primaryKey(),
  title: text("title").notNull(),
  body: text("body").notNull(),
  level: text("level").notNull(), // info | warning | critical
  audience: text("audience").notNull(), // all | trial | starter | growth | pro | enterprise
  active: integer("active").notNull().default(1),
  startsAt: text("starts_at").notNull(),
  endsAt: text("ends_at"),
  createdBy: text("created_by").notNull(),
  createdAt: text("created_at").notNull(),
});

export const featureFlags = sqliteTable("feature_flags", {
  key: text("key").primaryKey(),
  description: text("description").notNull(),
  enabled: integer("enabled").notNull().default(0),
  rollout: integer("rollout").notNull().default(100),
  plans: text("plans").notNull().default("all"), // virgülle ayrılmış plan anahtarları veya all
  updatedAt: text("updated_at").notNull(),
  updatedBy: text("updated_by"),
});

export const systemSettings = sqliteTable("system_settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedAt: text("updated_at").notNull(),
  updatedBy: text("updated_by"),
});

/* ------------------------------------------------------------ KVKK ve denetim */

export const consentRecords = sqliteTable("consent_records", {
  id: text("id").primaryKey(),
  orgId: text("org_id").notNull(),
  email: text("email").notNull(),
  type: text("type").notNull(), // terms | marketing | transfer | ai_notice
  granted: integer("granted").notNull(),
  version: text("version").notNull(),
  createdAt: text("created_at").notNull(),
}, (table) => [index("consent_records_type_idx").on(table.type)]);

export const dataRequests = sqliteTable("data_requests", {
  id: text("id").primaryKey(),
  orgId: text("org_id").notNull(),
  email: text("email").notNull(),
  type: text("type").notNull(), // access | export | delete | correct
  status: text("status").notNull(), // received | in_progress | completed | rejected
  dueAt: text("due_at").notNull(),
  createdAt: text("created_at").notNull(),
  resolvedAt: text("resolved_at"),
  note: text("note").notNull().default(""),
});

export const adminAuditLog = sqliteTable("admin_audit_log", {
  id: text("id").primaryKey(),
  adminId: text("admin_id"),
  adminEmail: text("admin_email").notNull(),
  action: text("action").notNull(),
  targetType: text("target_type").notNull(),
  targetId: text("target_id"),
  summary: text("summary").notNull(),
  detail: text("detail"),
  ip: text("ip"),
  createdAt: text("created_at").notNull(),
}, (table) => [index("admin_audit_created_idx").on(table.createdAt), index("admin_audit_target_idx").on(table.targetType, table.targetId)]);

/* ------------------------------------------------ Genişletilmiş müşteri kayıtları */

export const orgNotes = sqliteTable("org_notes", {
  id: text("id").primaryKey(),
  orgId: text("org_id").notNull(),
  author: text("author").notNull(),
  authorId: text("author_id"),
  body: text("body").notNull(),
  pinned: integer("pinned").notNull().default(0),
  createdAt: text("created_at").notNull(),
}, (table) => [index("org_notes_org_idx").on(table.orgId)]);

export const orgBranches = sqliteTable("org_branches", {
  id: text("id").primaryKey(),
  orgId: text("org_id").notNull(),
  name: text("name").notNull(),
  city: text("city").notNull(),
  rating: integer("rating_x100").notNull(), // 4,68 → 468
  reviews30d: integer("reviews_30d").notNull(),
  responseRate: integer("response_rate").notNull(),
  platforms: integer("platforms").notNull(),
  status: text("status").notNull(), // active | paused
}, (table) => [index("org_branches_org_idx").on(table.orgId)]);

export const userSessions = sqliteTable("user_sessions", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull(),
  device: text("device").notNull(),
  ip: text("ip").notNull(),
  location: text("location").notNull(),
  createdAt: text("created_at").notNull(),
  lastSeenAt: text("last_seen_at").notNull(),
  revokedAt: text("revoked_at"),
}, (table) => [index("user_sessions_user_idx").on(table.userId)]);

export const userLogins = sqliteTable("user_logins", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull(),
  ip: text("ip").notNull(),
  device: text("device").notNull(),
  method: text("method").notNull(), // password | google | linkedin | apple
  success: integer("success").notNull(),
  createdAt: text("created_at").notNull(),
}, (table) => [index("user_logins_user_idx").on(table.userId)]);

/* ------------------------------------------------------------ Gelir hareketleri */

export const mrrEvents = sqliteTable("mrr_events", {
  id: text("id").primaryKey(),
  orgId: text("org_id").notNull(),
  type: text("type").notNull(), // new | expansion | contraction | churn | reactivation
  amountCents: integer("amount_cents").notNull(), // işaretli değişim
  mrrAfterCents: integer("mrr_after_cents").notNull(),
  note: text("note").notNull().default(""),
  createdAt: text("created_at").notNull(),
}, (table) => [index("mrr_events_created_idx").on(table.createdAt), index("mrr_events_org_idx").on(table.orgId)]);

export const coupons = sqliteTable("coupons", {
  code: text("code").primaryKey(),
  description: text("description").notNull(),
  kind: text("kind").notNull(), // percent | amount
  value: integer("value").notNull(), // yüzde veya cent
  duration: text("duration").notNull(), // once | repeating | forever
  durationMonths: integer("duration_months"),
  maxRedemptions: integer("max_redemptions"),
  redemptions: integer("redemptions").notNull().default(0),
  plans: text("plans").notNull().default("all"),
  expiresAt: text("expires_at"),
  active: integer("active").notNull().default(1),
  createdBy: text("created_by").notNull(),
  createdAt: text("created_at").notNull(),
  providerRef: text("provider_ref"), // Paddle indirim kimliği (dsc_…)
});

export const couponRedemptions = sqliteTable("coupon_redemptions", {
  id: text("id").primaryKey(),
  code: text("code").notNull(),
  orgId: text("org_id").notNull(),
  discountCents: integer("discount_cents").notNull(),
  createdBy: text("created_by").notNull(),
  createdAt: text("created_at").notNull(),
}, (table) => [index("coupon_redemptions_code_idx").on(table.code)]);

/* ------------------------------------------------------- Ekip ve iletişim */

export const adminTasks = sqliteTable("admin_tasks", {
  id: text("id").primaryKey(),
  title: text("title").notNull(),
  orgId: text("org_id"),
  assigneeId: text("assignee_id"),
  priority: text("priority").notNull(), // low | normal | high
  status: text("status").notNull(), // open | done
  dueAt: text("due_at"),
  createdBy: text("created_by").notNull(),
  createdAt: text("created_at").notNull(),
  doneAt: text("done_at"),
}, (table) => [index("admin_tasks_status_idx").on(table.status)]);

export const emailTemplates = sqliteTable("email_templates", {
  key: text("key").primaryKey(),
  name: text("name").notNull(),
  description: text("description").notNull(),
  subject: text("subject").notNull(),
  body: text("body").notNull(),
  variables: text("variables").notNull(), // virgülle ayrılmış değişkenler
  updatedAt: text("updated_at").notNull(),
  updatedBy: text("updated_by"),
});

export const campaigns = sqliteTable("campaigns", {
  id: text("id").primaryKey(),
  title: text("title").notNull(),
  channel: text("channel").notNull(), // email | in_app
  subject: text("subject").notNull(),
  body: text("body").notNull(),
  audience: text("audience").notNull(), // JSON: { plans, statuses, tags, roles }
  recipients: integer("recipients").notNull().default(0),
  status: text("status").notNull(), // draft | scheduled | queued | cancelled
  scheduledAt: text("scheduled_at"),
  createdBy: text("created_by").notNull(),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

/* ---------------------------------------------------- Sistem ve güvenlik */

export const incidents = sqliteTable("incidents", {
  id: text("id").primaryKey(),
  title: text("title").notNull(),
  impact: text("impact").notNull(), // minor | major | critical
  status: text("status").notNull(), // investigating | identified | monitoring | resolved
  components: text("components").notNull(),
  createdBy: text("created_by").notNull(),
  createdAt: text("created_at").notNull(),
  resolvedAt: text("resolved_at"),
});

export const incidentUpdates = sqliteTable("incident_updates", {
  id: text("id").primaryKey(),
  incidentId: text("incident_id").notNull(),
  status: text("status").notNull(),
  body: text("body").notNull(),
  author: text("author").notNull(),
  createdAt: text("created_at").notNull(),
}, (table) => [index("incident_updates_incident_idx").on(table.incidentId)]);

export const ipRules = sqliteTable("ip_rules", {
  id: text("id").primaryKey(),
  kind: text("kind").notNull(), // allow | block
  rule: text("rule").notNull(), // IP veya IPv4 CIDR
  note: text("note").notNull().default(""),
  createdBy: text("created_by").notNull(),
  createdAt: text("created_at").notNull(),
});

/* ------------------------------------------------ Müşteri paneli köprüsü ve AI maliyeti */

/** Müşteri panelindeki tarayıcı istemcisi → işletme/kullanıcı eşlemesi. client_hash, tarayıcıdaki gizli istemci anahtarının SHA-256 özetidir. */
export const customerClients = sqliteTable("customer_clients", {
  clientHash: text("client_hash").primaryKey(),
  orgId: text("org_id").notNull(),
  userId: text("user_id").notNull(),
  createdAt: text("created_at").notNull(),
  lastSeenAt: text("last_seen_at").notNull(),
  // Tarayıcının bağlanma yolu: password (giriş/kayıt) | access (tek kullanımlık bağlantı/davet) | legacy (eski otomatik kayıt).
  authMethod: text("auth_method").notNull().default("legacy"),
  // Oturum sabitleme çerezinin SHA-256 özeti (lib/security/session.ts): istemci anahtarı ancak bu HttpOnly çerezle birlikte geçerlidir.
  cookieHash: text("cookie_hash"),
}, (table) => [index("customer_clients_org_idx").on(table.orgId), index("customer_clients_user_idx").on(table.userId)]);

/** OpenAI'a giden her istek (Qualytiq AI, destek botu, AI yanıt üretimi). Maliyet USD × 1.000.000. */
export const aiRequests = sqliteTable("ai_requests", {
  id: text("id").primaryKey(),
  createdAt: text("created_at").notNull(),
  day: text("day").notNull(),
  orgId: text("org_id"),
  userId: text("user_id"),
  userEmail: text("user_email").notNull().default(""),
  feature: text("feature").notNull(), // assistant | support | reply
  model: text("model").notNull(),
  serviceTier: text("service_tier").notNull(),
  rounds: integer("rounds").notNull().default(1),
  inputTokens: integer("input_tokens").notNull().default(0),
  cachedTokens: integer("cached_tokens").notNull().default(0),
  outputTokens: integer("output_tokens").notNull().default(0),
  reasoningTokens: integer("reasoning_tokens").notNull().default(0),
  costMicros: integer("cost_micros").notNull().default(0),
  latencyMs: integer("latency_ms").notNull().default(0),
  status: text("status").notNull(), // ok | error
  errorCode: text("error_code"),
}, (table) => [index("ai_requests_day_idx").on(table.day), index("ai_requests_org_idx").on(table.orgId), index("ai_requests_user_idx").on(table.userId)]);

/** OpenAI Costs API'den çekilen günlük gerçek harcama (organizasyon geneli). */
export const openaiCostsDaily = sqliteTable("openai_costs_daily", {
  day: text("day").primaryKey(),
  amountMicros: integer("amount_micros").notNull(),
  lineItems: text("line_items").notNull().default("[]"),
  fetchedAt: text("fetched_at").notNull(),
});

/* ------------------------------------------------------------ Yorumlar ve AI çıktıları */

/** Platformlardan (veya /admin → Demo'dan) gelen yorumlar; AI analizi, taslak ve yayın durumu aynı satırda. */
export const reviews = sqliteTable("reviews", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  orgId: text("org_id").notNull(),
  platform: text("platform").notNull(), // Google | Trendyol | Trustpilot | Amazon
  externalId: text("external_id"),
  branch: text("branch").notNull(),
  author: text("author").notNull(),
  rating: integer("rating").notNull(),
  text: text("text").notNull().default(""),
  language: text("language").notNull().default("tr"),
  reviewAt: text("review_at").notNull(),
  receivedAt: text("received_at").notNull(),
  status: text("status").notNull().default("pending"), // pending | draft | manual-review | answered | archived
  sentiment: text("sentiment"), // Olumlu | Nötr | Olumsuz
  priority: text("priority"), // Kritik | Yüksek | Normal
  topic: text("topic"),
  topics: text("topics").notNull().default("[]"),
  keywords: text("keywords").notNull().default("[]"),
  riskLevel: text("risk_level").notNull().default("none"), // none | low | medium | high | critical
  riskCategory: text("risk_category"),
  riskReason: text("risk_reason"),
  confidence: integer("confidence"),
  analysisModel: text("analysis_model"),
  analyzedAt: text("analyzed_at"),
  draft: text("draft"),
  draftConfidence: integer("draft_confidence"),
  draftModel: text("draft_model"),
  draftAt: text("draft_at"),
  reply: text("reply"),
  replySource: text("reply_source"), // ai | ai_edited | manual
  repliedAt: text("replied_at"),
  repliedBy: text("replied_by"),
  archiveReason: text("archive_reason"),
  isTest: integer("is_test").notNull().default(0),
  aiError: text("ai_error"),
  // AI işlem hattı (Envanter §8.2): queued → processing → analysis → generation → quality → humanize → publishing → done | manual | failed
  pipelineStatus: text("pipeline_status").notNull().default("idle"),
  pipelineNote: text("pipeline_note"),
  pipelineStepAt: text("pipeline_step_at"),
  pipelineAttempts: integer("pipeline_attempts").notNull().default(0),
  pipelineLog: text("pipeline_log").notNull().default("[]"),
  queuedAt: text("queued_at"),
  qualityScore: integer("quality_score"),
  // Taslak geçmişi (Envanter §9.1: önceki taslak ve yayınlanan yanıtları karşılaştır): [{ at, source, text, by?, note? }]
  draftHistory: text("draft_history").notNull().default("[]"),
  // Kullanıcının reddettiği taslak için geri bildirimi; bir sonraki üretime talimat olarak verilir.
  userFeedback: text("user_feedback"),
  // Karar politikası (lib/reviews/policy.ts): son kararın sonucu ve gerekçe kodları, acil bildirim, karar kaydı kimliği.
  decisionOutcome: text("decision_outcome"), // NO_ACTION | BLOCKED | DRAFT_ONLY | AUTO
  decisionReasons: text("decision_reasons").notNull().default("[]"),
  decisionUrgent: integer("decision_urgent").notNull().default(0),
  decisionId: text("decision_id"),
  // Karar verilen metnin özeti; yayın öncesi karşılaştırılır (değiştiyse karar geçersiz).
  reviewHash: text("review_hash"),
  // AUTO: geri alma süresi sonunda yayın zamanı (pipeline_status = scheduled).
  publishAt: text("publish_at"),
  // Toplu içe aktarım (ilk bağlantı / demo): Auto Reply çalışmaz.
  imported: integer("imported").notNull().default(0),
  // Platforma yayın (lib/integrations): sent | moderation | manual | failed; manual = platform yanıt API'si vermiyor, elle yayınlanır.
  externalUrl: text("external_url"),
  publishState: text("publish_state"),
  publishError: text("publish_error"),
  publishedAt: text("published_at"),
}, (table) => [index("reviews_org_idx").on(table.orgId, table.reviewAt), index("reviews_status_idx").on(table.orgId, table.status)]);

/** İşletme ayarları (marka tonu, yanıt kuralları, yönergeler, bilgi kayıtları); AI üretimleri buradan okur. */
export const orgSettings = sqliteTable("org_settings", {
  orgId: text("org_id").primaryKey(),
  settings: text("settings").notNull().default("{}"),
  /** Yanıt motoru belleği (son yanıtlar ve iskeletleri): yeni yanıtın öncekilere benzememesi için; lib/reviews/engine. */
  replyMemory: text("reply_memory"),
  updatedAt: text("updated_at").notNull(),
});

/** AI İçgörüler çalıştırmaları (yüksek model): özet, içgörüler, öneriler, aksiyonlar. */
export const aiInsights = sqliteTable("ai_insights", {
  id: text("id").primaryKey(),
  orgId: text("org_id").notNull(),
  period: text("period").notNull(),
  payload: text("payload").notNull(),
  model: text("model").notNull(),
  createdAt: text("created_at").notNull(),
}, (table) => [index("ai_insights_org_idx").on(table.orgId, table.createdAt)]);

/** Admin'in ürettiği tek kullanımlık giriş kodları (demo hesabını bir tarayıcıya bağlar). */
export const accessCodes = sqliteTable("access_codes", {
  codeHash: text("code_hash").primaryKey(),
  orgId: text("org_id").notNull(),
  userId: text("user_id").notNull(),
  createdBy: text("created_by").notNull(),
  expiresAt: text("expires_at").notNull(),
  usedAt: text("used_at"),
  createdAt: text("created_at").notNull(),
});

/** /admin → AI test laboratuvarı: aynı motorla adım adım çalıştırılan yanıtlar ve yöneticinin doğru/yanlış değerlendirmesi. */
export const aiEvaluations = sqliteTable("ai_evaluations", {
  id: text("id").primaryKey(),
  createdAt: text("created_at").notNull(),
  adminEmail: text("admin_email").notNull(),
  orgId: text("org_id"),
  review: text("review").notNull(), // JSON: yazar, puan, metin, platform, şube
  trace: text("trace").notNull(), // JSON: adım adım istek, çıktı, token, süre, maliyet
  finalReply: text("final_reply").notNull().default(""),
  verdict: text("verdict").notNull(), // correct | incorrect
  note: text("note").notNull().default(""),
  model: text("model").notNull(),
  costMicros: integer("cost_micros").notNull().default(0),
}, (table) => [index("ai_evaluations_created_idx").on(table.createdAt)]);

/** Rapor arşivi (Envanter §6.6): elle veya otomatik planla üretilen raporlar; içerik oluşturma anında dondurulur. */
export const orgReports = sqliteTable("org_reports", {
  id: text("id").primaryKey(),
  orgId: text("org_id").notNull(),
  name: text("name").notNull(),
  type: text("type").notNull(), // Marka | Şube | Özel
  period: text("period").notNull(),
  author: text("author").notNull(),
  pages: integer("pages").notNull().default(1),
  size: text("size").notNull().default(""),
  status: text("status").notNull(), // generating | ready | failed
  content: text("content"), // ReportContent JSON
  scheduleId: text("schedule_id"),
  createdAt: text("created_at").notNull(),
}, (table) => [index("org_reports_org_idx").on(table.orgId, table.createdAt)]);

/** Otomatik rapor planları: zamanı gelen plan zamanlanmış görevde rapor üretir ve arşive yazar. Saatler Türkiye saatidir. */
export const reportSchedules = sqliteTable("report_schedules", {
  id: text("id").primaryKey(),
  orgId: text("org_id").notNull(),
  name: text("name").notNull(),
  cadence: text("cadence").notNull(), // weekly | monthly | yearly
  day: integer("day").notNull().default(0),
  month: integer("month").notNull().default(0),
  time: text("time").notNull().default("09:00"),
  scope: text("scope").notNull().default("Tüm şubeler"),
  format: text("format").notNull().default("PDF"),
  recipients: text("recipients").notNull().default("[]"),
  active: integer("active").notNull().default(1),
  nextRunAt: text("next_run_at"),
  lastRunAt: text("last_run_at"),
  createdAt: text("created_at").notNull(),
}, (table) => [index("report_schedules_org_idx").on(table.orgId), index("report_schedules_next_idx").on(table.active, table.nextRunAt)]);

/** Karar kaydı (append-only): her karar için bir satır; güncellenmez, silinmez. Sonraki insan eylemleri ai_decision_events tablosuna eklenir. */
export const aiDecisions = sqliteTable("ai_decisions", {
  id: text("id").primaryKey(),
  orgId: text("org_id").notNull(),
  reviewId: integer("review_id").notNull(),
  jobId: text("job_id").notNull(),
  reviewHash: text("review_hash").notNull(),
  outcome: text("outcome").notNull(),
  reasonCodes: text("reason_codes").notNull(),
  urgent: integer("urgent").notNull().default(0),
  scores: text("scores").notNull().default("{}"),
  modelPath: text("model_path").notNull(),
  pipelineVersion: text("pipeline_version").notNull(),
  promptVersion: text("prompt_version").notNull(),
  policyVersion: text("policy_version").notNull(),
  attempts: integer("attempts").notNull().default(0),
  createdAt: text("created_at").notNull(),
}, (table) => [index("ai_decisions_org_idx").on(table.orgId, table.createdAt), index("ai_decisions_review_idx").on(table.reviewId)]);

/** Karar sonrası olaylar (append-only): approved | edited | rejected | cancelled_in_window | published | manual_reply | invalidated. */
export const aiDecisionEvents = sqliteTable("ai_decision_events", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  decisionId: text("decision_id").notNull(),
  orgId: text("org_id").notNull(),
  reviewId: integer("review_id").notNull(),
  action: text("action").notNull(),
  actor: text("actor").notNull(),
  createdAt: text("created_at").notNull(),
}, (table) => [index("ai_decision_events_org_idx").on(table.orgId, table.createdAt), index("ai_decision_events_decision_idx").on(table.decisionId)]);

/** Şube kriz modu (B09): koordineli yorum saldırısı şüphesinde şubenin bütün otomasyonu durur; sahibi bitirene kadar sürer. */
export const locationCrisis = sqliteTable("location_crisis", {
  id: text("id").primaryKey(),
  orgId: text("org_id").notNull(),
  branch: text("branch").notNull(),
  reviewCount: integer("review_count").notNull(),
  startedAt: text("started_at").notNull(),
  endedAt: text("ended_at"),
  endedBy: text("ended_by"),
}, (table) => [index("location_crisis_org_idx").on(table.orgId, table.branch)]);

/** /admin → Yanıt denetimi: dış yorum veri seti (ör. TRSAv1); partiler halinde test işletmesine yorum olarak gönderilir. */
export const reviewDataset = sqliteTable("review_dataset", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  source: text("source").notNull(), // veri seti adı (TRSAv1)
  sourceId: integer("source_id").notNull(), // veri setindeki satır kimliği
  label: text("label").notNull(), // Positive | Neutral | Negative
  text: text("text").notNull(),
  batch: integer("batch"), // gönderildiği parti (1, 2, …); gönderilmediyse boş
  reviewId: integer("review_id"),
  sentAt: text("sent_at"),
}, (table) => [index("review_dataset_source_idx").on(table.source, table.sourceId), index("review_dataset_batch_idx").on(table.batch)]);

/** /admin → Yanıt denetimi: yöneticinin her yanıt ve yayın kararı için doğru/yanlış değerlendirmesi (iyileştirme çalışmasının girdisi). */
export const reviewAudits = sqliteTable("review_audits", {
  reviewId: integer("review_id").primaryKey(),
  orgId: text("org_id").notNull(),
  verdict: text("verdict").notNull(), // correct | incorrect
  issues: text("issues").notNull().default("[]"), // JSON: işaretlenen hata türleri
  note: text("note").notNull().default(""),
  outcome: text("outcome"), // değerlendirme anındaki karar (AUTO, DRAFT_ONLY, BLOCKED, NO_ACTION)
  reasons: text("reasons").notNull().default("[]"),
  reply: text("reply").notNull().default(""), // değerlendirme anındaki yanıt/taslak
  adminEmail: text("admin_email").notNull(),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
}, (table) => [index("review_audits_org_idx").on(table.orgId, table.updatedAt)]);

/* ------------------------------------------------- E-posta, 2FA ve ödeme olayları */

export const emailLog = sqliteTable("email_log", {
  id: text("id").primaryKey(),
  orgId: text("org_id"),
  toEmail: text("to_email").notNull(),
  template: text("template").notNull(), // şablon anahtarı veya campaign:<id>, report:<id>
  subject: text("subject").notNull(),
  status: text("status").notNull(), // sent | failed | skipped
  error: text("error"),
  providerId: text("provider_id"),
  createdAt: text("created_at").notNull(),
}, (table) => [index("email_log_created_idx").on(table.createdAt), index("email_log_org_idx").on(table.orgId)]);

export const loginChallenges = sqliteTable("login_challenges", {
  tokenHash: text("token_hash").primaryKey(),
  userId: text("user_id").notNull(),
  orgId: text("org_id").notNull(),
  attempts: integer("attempts").notNull().default(0),
  expiresAt: text("expires_at").notNull(),
  createdAt: text("created_at").notNull(),
  /** Adımı açan giriş: 'access' (giriş/şifre sıfırlama bağlantısı) veya boş (şifre). */
  authMethod: text("auth_method"),
});

export const paddleEvents = sqliteTable("paddle_events", {
  eventId: text("event_id").primaryKey(),
  type: text("type").notNull(),
  orgId: text("org_id"),
  processedAt: text("processed_at").notNull(),
  /** Paddle olayının oluştuğu an (geç gelen eski abonelik olayını atlamak için). */
  occurredAt: text("occurred_at"),
});

/** /admin › Ayarlar › Servisler ve API anahtarları: ortam değişkeni yoksa kullanılan değerler (gizliler APP_SECRET ile şifreli). */
export const platformSecrets = sqliteTable("platform_secrets", {
  key: text("key").primaryKey(),
  value: text("value").notNull(), // gizli: v1.<iv>.<şifreli>; açık ayar: düz metin
  updatedAt: text("updated_at").notNull(),
  updatedBy: text("updated_by"),
});

/* ------------------------------------------------------- Tanıtım sitesi */

/** Sitedeki canlı deneme (Qualytiq AI): yorum metni ve sonuç 24 saat sonra silinir; IP yalnız özetiyle (hız sınırı) tutulur. */
export const demoRuns = sqliteTable("demo_runs", {
  id: text("id").primaryKey(),
  ipHash: text("ip_hash").notNull(),
  sector: text("sector").notNull(),
  stars: integer("stars").notNull(),
  review: text("review").notNull(),
  status: text("status").notNull(), // running | done | failed
  nodes: text("nodes").notNull().default("{}"),
  result: text("result"),
  error: text("error"),
  createdAt: text("created_at").notNull(),
  finishedAt: text("finished_at"),
}, (table) => [index("demo_runs_ip_idx").on(table.ipHash, table.createdAt), index("demo_runs_created_idx").on(table.createdAt)]);

/** Sitedeki iletişim / satış formu (/iletisim) → /admin › İletişim › Site talepleri. */
export const siteLeads = sqliteTable("site_leads", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull(),
  company: text("company").notNull().default(""),
  phone: text("phone").notNull().default(""),
  topic: text("topic").notNull(), // sales | enterprise | partnership | other
  branches: text("branches").notNull().default(""),
  message: text("message").notNull(),
  status: text("status").notNull().default("new"), // new | contacted | closed
  ipHash: text("ip_hash").notNull(),
  createdAt: text("created_at").notNull(),
}, (table) => [index("site_leads_created_idx").on(table.createdAt)]);

/* ---------------------------------------------------------------- Güvenlik ve geri bildirim */

/** IP / anahtar başına hız sınırı kayıtları (lib/security/rate-limit.ts). Anahtar tuzlu özet içerir; ham IP tutulmaz. 24 saatten eskiler silinir. */
export const rateLimitHits = sqliteTable("rate_limit_hits", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  key: text("key").notNull(),
  createdAt: text("created_at").notNull(),
}, (table) => [index("rate_limit_hits_key_idx").on(table.key, table.createdAt)]);

/** Yardım rehberi geri bildirimi ("Bu rehber yardımcı oldu mu?"). Aynı oy veren aynı rehbere günde bir oy verir. */
export const helpFeedback = sqliteTable("help_feedback", {
  id: text("id").primaryKey(),
  slug: text("slug").notNull(),
  helpful: integer("helpful").notNull(), // 1 = evet, 0 = hayır
  voterHash: text("voter_hash").notNull(),
  day: text("day").notNull(), // YYYY-MM-DD
  createdAt: text("created_at").notNull(),
}, (table) => [uniqueIndex("help_feedback_vote_idx").on(table.slug, table.voterHash, table.day), index("help_feedback_slug_idx").on(table.slug)]);

/*
 * Tanıtım sitesi ziyaretleri (app/api/public/visit, /admin › Site). Çerezsiz sayım: ham IP, tam adres veya tarayıcı izi
 * saklanmaz. `visitor_hash` gün başına dönen tuzlu özettir (IP + tarayıcı + gün); ertesi gün aynı kişi farklı özet alır,
 * günler arası takip yapılamaz. `source` yalnız yönlendiren alan adı ya da utm_source değeridir. 400 günden eskiler silinir.
 */
export const sitePageviews = sqliteTable("site_pageviews", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  day: text("day").notNull(), // YYYY-MM-DD (UTC)
  path: text("path").notNull(),
  source: text("source").notNull().default(""),
  locale: text("locale").notNull().default("tr"),
  device: text("device").notNull().default("desktop"), // desktop | mobile | tablet
  visitorHash: text("visitor_hash").notNull(),
  createdAt: text("created_at").notNull(),
}, (table) => [index("site_pageviews_day_visitor_idx").on(table.day, table.visitorHash), index("site_pageviews_path_day_idx").on(table.path, table.day)]);

/*
 * Çerez onayları (app/api/public/consent, /admin › Site › Çerez onayları). Her satır bir olaydır: bandın gösterilmesi
 * ("shown") ya da ziyaretçinin kararı ("all" | "none" | "custom"). `consent_id` tarayıcıda üretilen rastgele kimliktir; kişiyle
 * eşleşmez, yalnız aynı tarayıcının kararını değiştirdiğini saymak için kullanılır. 400 günden eskiler silinir.
 */
export const siteConsents = sqliteTable("site_consents", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  consentId: text("consent_id").notNull(),
  decision: text("decision").notNull(), // shown | all | none | custom
  analytics: integer("analytics").notNull().default(0),
  replay: integer("replay").notNull().default(0),
  version: text("version").notNull(),
  locale: text("locale").notNull().default("tr"),
  device: text("device").notNull().default("desktop"),
  path: text("path").notNull().default("/"),
  day: text("day").notNull(),
  createdAt: text("created_at").notNull(),
}, (table) => [index("site_consents_day_idx").on(table.day, table.decision), index("site_consents_consent_idx").on(table.consentId)]);

/*
 * Oturum kayıtları (app/api/public/session, /admin › Site › Oturum kayıtları). Yalnız "Analiz" ya da "Oturum kaydı" onayı
 * veren ziyaretçiler için tutulur. Yazılan metin, form değerleri ve sayfa içeriği kaydedilmez; yalnız sayfa yolu, imleç konumu,
 * tıklanan öğenin kısa etiketi, kaydırma ve pencere boyutu. Ekran olayları (`site_session_chunks`) yalnız oturum kaydı
 * onayıyla yazılır. 30 günden eski oturumlar ve parçaları silinir.
 */
export const siteSessions = sqliteTable("site_sessions", {
  id: text("id").primaryKey(),
  visitorHash: text("visitor_hash").notNull(),
  day: text("day").notNull(),
  startedAt: text("started_at").notNull(),
  lastAt: text("last_at").notNull(),
  durationMs: integer("duration_ms").notNull().default(0),
  pages: integer("pages").notNull().default(1),
  events: integer("events").notNull().default(0),
  clicks: integer("clicks").notNull().default(0),
  rageClicks: integer("rage_clicks").notNull().default(0),
  maxScroll: integer("max_scroll").notNull().default(0), // 0-100, en derin kaydırma yüzdesi
  replay: integer("replay").notNull().default(0),
  bytes: integer("bytes").notNull().default(0),
  device: text("device").notNull().default("desktop"),
  locale: text("locale").notNull().default("tr"),
  viewportW: integer("viewport_w").notNull().default(0),
  viewportH: integer("viewport_h").notNull().default(0),
  entryPath: text("entry_path").notNull(),
  exitPath: text("exit_path").notNull(),
  source: text("source").notNull().default(""),
}, (table) => [index("site_sessions_day_idx").on(table.day), index("site_sessions_visitor_idx").on(table.day, table.visitorHash)]);

export const siteSessionChunks = sqliteTable("site_session_chunks", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  sessionId: text("session_id").notNull(),
  seq: integer("seq").notNull(),
  createdAt: text("created_at").notNull(),
  data: text("data").notNull(), // JSON: [[t, tür, ...], ...]
}, (table) => [uniqueIndex("site_session_chunks_seq_idx").on(table.sessionId, table.seq)]);
