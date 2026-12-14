/*
 * Qualytiq bot araçları. Sunucu araçları veri okur; istemci araçları tarayıcıda eylem yapar.
 * Açıklamalar kısa tutulur: her istekte modele gönderildikleri için doğrudan token maliyetidir.
 */

import { billingPolicies, invoices, plannedIntegrations, plans } from "@/lib/demo/operations-demo";
import { getHelpArticle } from "@/lib/help/articles";
import { articleText, searchHelp } from "@/lib/help/search";
import { SUPPORTED_LANGUAGES } from "@/lib/languages";
import { NAVIGABLE_PAGES, PAGE_LABELS, isNavigablePage, pageKeyForPath } from "./pages";

/** Kontrol karakteri (U+0000–U+001F, U+007F) içeren araç argümanı reddedilir. */
const hasControlChar = (value: string) => [...value].some((ch) => ch.charCodeAt(0) < 32 || ch.charCodeAt(0) === 127);
import type { BotTool, BotUserContext, ClientTool, ServerTool, ToolWorkspace } from "./types";

// Model kullanıcıya dönük Türkçe durum adlarını görür (Envanter §8.1); filtreler ham durumla çalışır.
const STATUS_LABELS: Record<string, string> = { pending: "Yanıt bekliyor", draft: "AI önerisi hazır", "manual-review": "Manuel inceleme gerekli", answered: "Yayınlandı", archived: "Arşivlendi" };

const str = (value: unknown, max = 120) => (typeof value === "string" ? value.trim().slice(0, max) : "");
const lower = (value: string) => value.toLocaleLowerCase("tr-TR");
/** "Beşiktaş şubesi" gibi serbest girişleri şube adıyla eşleştirir. */
const matches = (value: string, input: unknown) => {
  const needle = lower(str(input)).replace(/\s*(şubesi|şube|mağazası)$/u, "");
  return !needle || lower(value).includes(needle) || needle.includes(lower(value));
};

/** İstek başına yüklenen işletme verisi; panel dışından (ör. yardım merkezi) gelen isteklerde boştur. */
const EMPTY_WORKSPACE: ToolWorkspace = { reviews: [], platformStats: [], branchStats: [], insights: [], risks: [], suggestions: [], usage: [] };
const ws = (context: BotUserContext | undefined) => context?.workspace ?? EMPTY_WORKSPACE;

/* ---------- Sunucu araçları (veri) ---------- */

const getReviews: ServerTool = {
  kind: "server",
  name: "get_reviews",
  description: "Yorumları filtreleyip kısa liste döner. Kritik/acil yorumlar için yalnız priority=Kritik ver; kullanıcı söylemediği filtreyi ekleme.",
  parameters: {
    type: "object",
    properties: {
      query: { type: "string", description: "Metin/isim araması" },
      branch: { type: "string" },
      platform: { type: "string" },
      sentiment: { type: "string", enum: ["Olumlu", "Nötr", "Olumsuz"] },
      priority: { type: "string", enum: ["Kritik", "Yüksek", "Normal"] },
      unanswered: { type: "boolean", description: "Yalnız yanıtlanmamışlar" },
      limit: { type: "integer", minimum: 1, maximum: 8 },
    },
    additionalProperties: false,
  },
  run(args, context) {
    const query = lower(str(args.query));
    const limit = Math.min(8, Math.max(1, Number(args.limit) || 5));
    const rows = ws(context).reviews.filter((review) =>
      (!query || lower(`${review.text} ${review.name}`).includes(query)) &&
      matches(review.branch, args.branch) &&
      matches(review.platform, args.platform) &&
      (!args.sentiment || lower(review.sentiment) === lower(str(args.sentiment))) &&
      (!args.priority || lower(review.priority) === lower(str(args.priority))) &&
      (!args.unanswered || !["answered", "archived"].includes(review.status)),
    );
    return {
      total: rows.length,
      items: rows.slice(0, limit).map((review) => ({
        id: review.id, name: review.name, branch: review.branch, platform: review.platform,
        rating: review.rating, age: review.age, status: STATUS_LABELS[review.status] ?? review.status, priority: review.priority,
        text: review.text.slice(0, 160),
      })),
    };
  },
};

const getStats: ServerTool = {
  kind: "server",
  name: "get_reputation_stats",
  description: "Yorum sayıları, platform puanları ve genel itibar özeti.",
  parameters: { type: "object", properties: {}, additionalProperties: false },
  run(_args, context) {
    const count = (predicate: (review: ToolWorkspace["reviews"][number]) => boolean) => ws(context).reviews.filter(predicate).length;
    return {
      reviews: {
        total: ws(context).reviews.length,
        unanswered: count((review) => !["answered", "archived"].includes(review.status)),
        critical: count((review) => review.priority === "Kritik"),
        negative: count((review) => review.sentiment === "Olumsuz"),
      },
      platforms: ws(context).platformStats.map(({ name, score, delta, volume, response, topic }) => ({ name, score, delta, volume, responseRate: response, topTopic: topic })),
    };
  },
};

/** Dönemsel istatistik: son N günün yorum sayısı, ortalama puanı, duygu dağılımı, yanıt oranı ve şikâyet konuları; önceki eş dönemle karşılaştırmalı. */
const getPeriodStats: ServerTool = {
  kind: "server",
  name: "get_period_stats",
  description: "Belirli bir dönemin (son 7, 30, 90 veya 365 gün) yorum sayısı, ortalama puanı, olumlu/olumsuz payı, yanıt oranı ve öne çıkan şikâyetleri; önceki eş döneme göre değişimle. İsteğe bağlı şube veya platform süzgeci.",
  parameters: { type: "object", properties: { days: { type: "number", enum: [7, 30, 90, 365] }, branch: { type: "string" }, platform: { type: "string" } }, required: ["days"], additionalProperties: false },
  run(args, context) {
    const days = [7, 30, 90, 365].includes(Number(args.days)) ? Number(args.days) : 30;
    const branch = typeof args.branch === "string" ? args.branch.toLocaleLowerCase("tr-TR") : "";
    const platform = typeof args.platform === "string" ? args.platform.toLocaleLowerCase("tr-TR") : "";
    const now = Date.now();
    const scoped = ws(context).reviews.filter((review) => review.reviewAt && review.status !== "archived" && (!branch || review.branch.toLocaleLowerCase("tr-TR").includes(branch)) && (!platform || review.platform.toLocaleLowerCase("tr-TR").includes(platform)));
    const window = (from: number, to: number) => scoped.filter((review) => { const at = new Date(review.reviewAt!).getTime(); return at >= from && at < to; });
    const current = window(now - days * 86_400_000, now + 60_000);
    const previous = window(now - 2 * days * 86_400_000, now - days * 86_400_000);
    const average = (items: typeof current) => (items.length ? Math.round((items.reduce((sum, review) => sum + review.rating, 0) / items.length) * 100) / 100 : null);
    const share = (items: typeof current, sentiment: string) => (items.length ? Math.round((items.filter((review) => review.sentiment === sentiment).length / items.length) * 100) : 0);
    const complaints = new Map<string, number>();
    for (const review of current) if (review.sentiment === "Olumsuz" && review.topic) complaints.set(review.topic, (complaints.get(review.topic) ?? 0) + 1);
    return {
      period: `son ${days} gün`, scope: [args.branch, args.platform].filter(Boolean).join(" · ") || "tüm şubeler ve platformlar",
      reviews: current.length, previousReviews: previous.length,
      averageRating: average(current), previousAverageRating: average(previous),
      positiveShare: share(current, "Olumlu"), negativeShare: share(current, "Olumsuz"),
      answeredShare: current.length ? Math.round((current.filter((review) => review.status === "answered").length / current.length) * 100) : 0,
      topComplaints: [...complaints.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([topic, count]) => ({ topic, count })),
    };
  },
};

const getBranches: ServerTool = {
  kind: "server",
  name: "get_branches",
  description: "Şube puanı, riski, yanıt süresi ve öne çıkan sorun.",
  parameters: { type: "object", properties: { branch: { type: "string" } }, additionalProperties: false },
  run(args, context) {
    return ws(context).branchStats
      .filter((branch) => matches(branch.name, args.branch))
      .map(({ name: branchName, region, score, delta, volume, responseMinutes, satisfaction, risk, issue, manager }) => ({ name: branchName, region, score, delta, volume, responseMinutes, satisfaction, openRisks: risk, issue, manager }));
  },
};

const getInsights: ServerTool = {
  kind: "server",
  name: "get_ai_insights",
  description: "AI içgörüleri, açık riskler ve önerilen aksiyonlar.",
  parameters: { type: "object", properties: {}, additionalProperties: false },
  run(_args, context) {
    return {
      insights: ws(context).insights.slice(0, 4).map(({ title, why, suggestion, impact, confidence }) => ({ title, why, suggestion, impact, confidence })),
      openRisks: ws(context).risks.filter((risk) => risk.status !== "Çözüldü").map(({ severity, category, excerpt, branch, reviewId }) => ({ severity, category, excerpt, branch, reviewId })),
      suggestions: ws(context).suggestions.slice(0, 4).map(({ title, detail, impact }) => ({ title, detail, impact })),
    };
  },
};

const getRiskSignals: ServerTool = {
  kind: "server",
  name: "get_risk_signals",
  description: "Risk sinyalleri: önem, kategori, şube, durum ve yorumdan kısa alıntı. Süzgeçler isteğe bağlı.",
  parameters: {
    type: "object",
    properties: {
      severity: { type: "string", description: "Kritik, Yüksek, Orta veya Düşük" },
      branch: { type: "string" },
      openOnly: { type: "boolean", description: "Yalnız çözülmemiş riskler (varsayılan true)" },
    },
    additionalProperties: false,
  },
  run(args, context) {
    const openOnly = args.openOnly !== false;
    const severity = lower(str(args.severity, 20));
    const items = ws(context).risks.filter((risk) => (!openOnly || risk.status !== "Çözüldü") && (!severity || lower(risk.severity).includes(severity)) && matches(risk.branch, args.branch));
    return { total: items.length, items: items.slice(0, 8).map(({ severity: level, category, excerpt, branch, reviewId, status }) => ({ severity: level, category, branch, status, reviewId, excerpt: excerpt.slice(0, 160) })) };
  },
  links: (_args, result) => ((result as { total?: number }).total ? ["ai_risks"] : []),
};

const getReviewDetail: ServerTool = {
  kind: "server",
  name: "get_review_detail",
  description: "Tek yorumun tamamı: metin, puan, platform, şube, durum, duygu, öncelik ve konu. Numara ile.",
  parameters: { type: "object", properties: { reviewId: { type: "integer" } }, required: ["reviewId"], additionalProperties: false },
  run(args, context) {
    const review = ws(context).reviews.find((item) => item.id === Number(args.reviewId));
    if (!review) return { found: false };
    return { found: true, id: review.id, name: review.name, platform: review.platform, branch: review.branch, rating: review.rating, age: review.age, status: STATUS_LABELS[review.status] ?? review.status, priority: review.priority, sentiment: review.sentiment, topic: review.topic ?? null, text: review.text.slice(0, 1200) };
  },
};

const getPlatforms: ServerTool = {
  kind: "server",
  name: "get_platforms",
  description: "Platform bazında puan, değişim, yorum hacmi, yanıt oranı ve öne çıkan konu.",
  parameters: { type: "object", properties: { platform: { type: "string" } }, additionalProperties: false },
  run(args, context) {
    const needle = lower(str(args.platform, 40));
    return ws(context).platformStats.filter((item) => !needle || lower(item.name).includes(needle)).map(({ name, score, delta, volume, response, topic }) => ({ name, score, delta, volume, responseRate: response, topic }));
  },
};

const getAccount: ServerTool = {
  kind: "server",
  name: "get_account_details",
  description: "Kullanıcının tam profil, tercih ve işletme bilgileri.",
  parameters: { type: "object", properties: {}, additionalProperties: false },
  run(_args, context) {
    return { profile: context.profile, preferences: context.preferences, business: context.business, onboarding: context.onboarding ?? null };
  },
};


/* ---------- Destek ve ürün bilgisi (her iki bot) ---------- */

const searchHelpTool: ServerTool = {
  kind: "server",
  name: "search_help",
  description: "Yardım merkezi rehberlerinde arar; nasıl yapılır, nerede, ne kadar, politika sorularında önce bunu çağır. Dönen slug'ı suggest_links'te help:<slug> olarak kullan.",
  parameters: { type: "object", properties: { query: { type: "string" } }, required: ["query"], additionalProperties: false },
  run(args, context) {
    // Kullanıcının kendi cümlesi önce aranır; modelin sorgusu yalnız eksik kalan yeri doldurur.
    const own = context.lastMessage ? searchHelp(context.lastMessage.slice(0, 200), 3) : [];
    const found = [...own, ...searchHelp(str(args.query, 200), 3)].filter((article, index, list) => list.findIndex((item) => item.slug === article.slug) === index).slice(0, 3);
    if (!found.length) return { results: [], note: "Rehber bulunamadı. Bildiğin kadarıyla kısa yanıt ver, help sayfasını öner; destek e-postası destek@qualytiq.com." };
    return { results: found.map((article) => ({ slug: article.slug, title: article.title, summary: article.summary, text: articleText(article).slice(0, 900) })) };
  },
  links(_args, result) {
    const top = (result as { results?: { slug: string }[] }).results?.[0];
    const article = top ? getHelpArticle(top.slug) : undefined;
    if (!article) return ["help"];
    const page = article.actions?.map((action) => pageKeyForPath(action.href)).find(Boolean);
    return [`help:${article.slug}`, ...(page ? [page] : [])];
  },
};

const RETENTION: [string, string][] = [
  ["Hesap, işletme, yorum ve yanıtlar", "Hesap açık + 30 gün, sonra kalıcı silme"],
  ["Denetim kayıtları", "12 ay"],
  ["Sistem ve hata kayıtları", "90 gün"],
  ["Fatura ve ödeme kayıtları", "10 yıl (yasal)"],
  ["Destek yazışmaları", "24 ay"],
  ["Yedekler", "En fazla 35 günlük döngü"],
  ["Platform bağlantı kayıtları", "Bağlantı kaldırılınca anında kapatılır"],
];

const productFacts: ServerTool = {
  kind: "server",
  name: "get_product_facts",
  description: "Doğrulanmış ürün bilgisi: paketler/fiyat, deneme, destek süreleri, diller, entegrasyon yol haritası, veri saklama, abonelik kuralları, AI yanıt hattı, QR/NFC.",
  parameters: { type: "object", properties: { topic: { type: "string", enum: ["plans", "trial", "support", "languages", "integrations", "retention", "billing_rules", "ai", "qr"] } }, required: ["topic"], additionalProperties: false },
  run(args) {
    switch (args.topic) {
      case "plans":
        return {
          plans: plans.map(({ name, monthly, yearly, aiReplies, businesses, branches, users, support }) => ({ name, monthly: monthly < 0 ? "Teklif" : monthly === 0 ? "Ücretsiz" : `${monthly.toLocaleString("tr-TR", { minimumFractionDigits: 2 })} USD`, yearly: yearly < 0 ? "Teklif" : yearly === 0 ? "—" : `${yearly.toLocaleString("tr-TR")} USD`, aiReplies, businesses, branches, users, support })),
          notes: "Ek kullanıcı 4,90 USD/ay, ek şube 9,90 USD/ay (Enterprise hariç); tek seferlik ek AI yanıt paketi 100 yanıt 14,90 USD, 500 yanıt 49,90 USD. Paketlerde şube sınırı en fazla 5. Yıllık ödeme 10 aylık ücret (≈%20). Fiyatlar USD; TL ödemede işlem anındaki kur.",
        };
      case "trial":
        return { days: 14, aiReplies: 10, rule: "Hangisi önce dolarsa deneme biter; hesap kapanmaz, veriler korunur. Her işletme bir kez yararlanır.", closed: ["gelişmiş ve yıllık analiz", "rakip analizi", "çoklu kullanıcı", "çok şubeli yönetim", "Enterprise özellikleri"] };
      case "support":
        return { channels: ["E-posta: destek@qualytiq.com", "Yardım merkezi", "Qualytiq AI destek sohbeti"], firstResponse: { Starter: "48 saat", Growth: "24 saat", Pro: "12 saat", Enterprise: "SLA kapsamında" }, enterprise: "Hesap yöneticisi, onboarding ve ekip eğitimi" };
      case "languages":
        return { languages: SUPPORTED_LANGUAGES.map((language) => language.label), note: "Yorumlar kendi dilinde yanıtlanır; karışık dilde baskın dil esas alınır. Arayüz çevirileri hazırlanıyor." };
      case "integrations":
        return { connection: "Platform bağlantısını şu an Qualytiq destek ekibi kurar: Entegrasyonlar sayfasında Bağla bir bağlantı talebi açar; ekip konumları şubelerle eşleştirip yorumları aktarır. Tek tıkla Google yetkilendirmesi hazırlanıyor.", replies: "Onaylanan yanıtlar Qualytiq kaydına yazılır, platforma otomatik gönderilmez; kullanıcı yanıtı platformda kendisi yayımlar.", sources: "Google İşletme Profili, Trendyol, Trustpilot, Amazon (aktarım destek ekibiyle)", planned: plannedIntegrations.map((item) => `${item.name} (${item.phase})`), automation: "Zapier planlanan", api: "Gelişmiş API ve özel entegrasyonlar Enterprise paketinde" };
      case "retention":
        return RETENTION.map(([type, period]) => ({ type, period }));
      case "billing_rules":
        return billingPolicies;
      case "ai":
        return {
          stages: ["Güvenlik ve sınıflandırma", "Bağlam (marka tonu, bilgi bankası)", "Risk analizi", "Yanıt üretimi", "Kalite kontrolü", "Doğallaştırma"],
          humanApproval: "Varsayılan: her yanıt onay ister. İsteğe bağlı otomatik yayın: güven eşiğini ve en düşük puanı geçen yanıtlar doğrudan yayımlanır; kritik/riskli yorumlar her zaman insan onayına düşer.",
          confidenceThreshold: "Varsayılan %85; altındaki taslaklar yayımlanmaz, insan kontrolüne bırakılır.",
          retry: "Başarısız üretim en fazla bir kez yeniden denenir, sonra manuel incelemeye düşer.",
          forbidden: ["gerçek olmayan bilgi", "müşteriyi suçlamak", "politik/dini görüş", "rakibi kötülemek", "hukuki/tıbbi/finansal tavsiye", "sahte indirim vaadi"],
        };
      case "qr":
        return { note: "QR ve NFC masa standları tek seferlik satın alınan fiziksel ürünlerdir, abonelikten bağımsızdır. Türkiye lansmanında stand alanlara en düşük pakette 1 ay ücretsiz kullanım sunulur." };
      default:
        return { error: "Bilinmeyen konu." };
    }
  },
  links(args) {
    const map: Record<string, string[]> = { plans: ["billing_plans", "help:paketler-ve-limitler"], trial: ["help:deneme-suresi", "billing_plans"], support: ["help:destek-kanallari"], languages: ["help:dil-destegi"], integrations: ["integrations", "help:desteklenen-platformlar"], retention: ["help:saklama-sureleri"], billing_rules: ["help:abonelik-iptali", "billing_subscription"], ai: ["help:ai-yanit-hatti"], qr: ["help:qr-nfc-standlar"] };
    return map[String(args.topic)] ?? [];
  },
};

const billingUsage: ServerTool = {
  kind: "server",
  name: "get_billing_usage",
  description: "Kullanıcının aktif planı, bu dönemki AI/kullanıcı/işletme kullanımı ve sonraki fatura.",
  parameters: { type: "object", properties: {}, additionalProperties: false },
  run(_args, context) {
    const current = plans.find((plan) => plan.current);
    return {
      plan: current ? { name: current.name, monthly: `${current.monthly.toLocaleString("tr-TR", { minimumFractionDigits: 2 })} USD`, renewal: current.id === "trial" ? "Deneme 14 gün veya 10 AI yanıtı dolunca biter" : "Dönem sonunda otomatik yenilenir", status: current.id === "trial" ? "Deneme sürüyor" : "Aktif" } : null,
      usage: ws(context).usage.map(({ label, used, limit, extra, note }) => ({ label, used, limit: limit ?? "sınırsız", extra, note })),
      nextInvoice: invoices[0] ? `${invoices[0].amount.toLocaleString("tr-TR", { minimumFractionDigits: 2 })} USD` : null,
    };
  },
  links: () => ["billing_usage", "billing_plans"],
};

/** Yanıtın altına yönlendirme butonu ekler; kullanıcı tıklamadan hiçbir yere gidilmez. */
const suggestLinks: ClientTool = {
  kind: "client",
  name: "suggest_links",
  description: "Yanıtın altına en fazla 3 yönlendirme butonu koyar (sayfa anahtarı veya help:<slug>). Kullanıcı bir sayfayı/ayarı sorduğunda, kritik işlemlerde veya rehber önerirken kullan.",
  parameters: {
    type: "object",
    properties: {
      links: {
        type: "array",
        maxItems: 3,
        items: {
          type: "object",
          properties: { target: { type: "string", description: "Sayfa anahtarı (ör. billing_plans) veya help:<slug>" }, label: { type: "string" } },
          required: ["target"],
          additionalProperties: false,
        },
      },
    },
    required: ["links"],
    additionalProperties: false,
  },
  validate(args) {
    const links = Array.isArray(args.links) ? args.links : [];
    if (!links.length) return "Bağlantı yok.";
    const bad = links.find((link) => {
      const target = str((link as Record<string, unknown>)?.target, 80);
      return !(isNavigablePage(target) || pageKeyForPath(target) || (target.startsWith("help:") && getHelpArticle(target.slice(5))));
    });
    return bad ? `Geçersiz hedef. Sayfa anahtarları: ${Object.keys(NAVIGABLE_PAGES).join(", ")}; rehber için help:<slug>.` : null;
  },
  summarize: (args) => `${(args.links as unknown[]).length} yönlendirme butonu yanıtın altına eklendi; metinde ayrıca bağlantı yazma.`,
};

/** suggest_links argümanlarını buton listesine çevirir. */
export function resolveLinks(args: Record<string, unknown>) {
  const links = Array.isArray(args.links) ? args.links.slice(0, 3) : [];
  return links.flatMap((raw) => {
    const link = raw as Record<string, unknown>;
    const target = str(link.target, 80);
    const label = str(link.label, 40);
    const key = isNavigablePage(target) ? target : pageKeyForPath(target);
    if (key) return [{ label: label || PAGE_LABELS[key], href: NAVIGABLE_PAGES[key] }];
    const article = target.startsWith("help:") ? getHelpArticle(target.slice(5)) : undefined;
    return article ? [{ label: label || article.title, href: `/help/${article.slug}` }] : [];
  });
}

/* ---------- İstemci araçları (eylem) ---------- */

const navigate: ClientTool = {
  kind: "client",
  name: "navigate",
  description: "YALNIZ kullanıcı açıkça 'aç', 'git', 'götür' derse sayfayı hemen açar. Diğer durumlarda suggest_links kullan.",
  parameters: {
    type: "object",
    properties: {
      page: { type: "string", enum: Object.keys(NAVIGABLE_PAGES) },
      query: { type: "string", maxLength: 80, description: "Yorumlar sayfasında arama" },
    },
    required: ["page"],
    additionalProperties: false,
  },
  validate: (args) => (!isNavigablePage(args.page) ? "Geçersiz sayfa." : args.query !== undefined && (typeof args.query !== "string" || args.query.length > 80 || /[<>]|javascript:/i.test(args.query) || hasControlChar(args.query)) ? "Arama metni geçersiz." : null),
  summarize: (args) => `Kullanıcı ${String(args.page)} sayfasına yönlendirilecek.`,
};

const openReview: ClientTool = {
  kind: "client",
  name: "open_review_reply",
  description: "Yorumu AI Yanıtlar editöründe açar (yayın yine insan onayı ister).",
  parameters: { type: "object", properties: { reviewId: { type: "integer" } }, required: ["reviewId"], additionalProperties: false },
  validate: (args) => (Number.isInteger(Number(args.reviewId)) && Number(args.reviewId) > 0 ? null : "Yorum bulunamadı."),
  summarize: (args) => `#${String(args.reviewId)} numaralı yorum AI Yanıtlar'da açılacak.`,
};

const setTheme: ClientTool = {
  kind: "client",
  name: "set_theme",
  description: "Yalnız kullanıcı açıkça açık/koyu tema veya mod isterse arayüz temasını değiştirir. Marka tonu tema DEĞİLDİR.",
  parameters: { type: "object", properties: { theme: { type: "string", enum: ["light", "dark"] } }, required: ["theme"], additionalProperties: false },
  validate: (args) => (args.theme === "light" || args.theme === "dark" ? null : "Geçersiz tema."),
  summarize: (args) => `Onayınıza sunuldu: tema ${args.theme === "dark" ? "koyu" : "açık"} yapılacak.`,
};

const updateProfile: ClientTool = {
  kind: "client",
  name: "update_profile",
  description: "Kullanıcı açıkça isterse kişisel profil alanlarını günceller.",
  parameters: {
    type: "object",
    properties: { name: { type: "string" }, title: { type: "string" }, phone: { type: "string" }, bio: { type: "string" } },
    additionalProperties: false,
  },
  validate: (args) => {
    const limits: Record<string, number> = { name: 120, title: 120, phone: 40, bio: 240 };
    for (const [key, max] of Object.entries(limits)) {
      if (args[key] === undefined) continue;
      if (typeof args[key] !== "string" || str(args[key]).length > max) return `${key} en fazla ${max} karakter olabilir.`;
      if (/[<>]|javascript:/i.test(str(args[key]))) return "Profil alanında bağlantı veya etiket kullanılamaz.";
    }
    return ["name", "title", "phone", "bio"].some((key) => typeof args[key] === "string" && str(args[key]).length > 0) ? null : "Güncellenecek alan yok.";
  },
  summarize: (args) => `Onayınıza sunuldu: profilde ${Object.keys(args).map((key) => ({ name: "ad", title: "unvan", phone: "telefon", bio: "tanıtım" } as Record<string, string>)[key] ?? key).join(", ")} güncellenecek.`,
};

const updatePreferences: ClientTool = {
  kind: "client",
  name: "update_preferences",
  description: "Kişisel tercihleri değiştirir: dil, saat dilimi, tarih/saat biçimi, özet e-postası, sessiz saatler, risk e-postası.",
  parameters: {
    type: "object",
    properties: {
      language: { type: "string", enum: SUPPORTED_LANGUAGES.map((language) => language.code) },
      timeZone: { type: "string", enum: ["Europe/Istanbul", "Europe/London", "Europe/Berlin", "Europe/Paris", "Europe/Madrid", "Europe/Rome", "Europe/Amsterdam", "Europe/Moscow", "Asia/Riyadh", "Asia/Tokyo", "Asia/Seoul", "America/Sao_Paulo"] },
      dateFormat: { type: "string", enum: ["dd.mm.yyyy", "mm/dd/yyyy", "yyyy-mm-dd"] },
      timeFormat: { type: "string", enum: ["24", "12"] },
      digest: { type: "string", enum: ["off", "daily", "weekly"] },
      quietHours: { type: "boolean" },
      riskAlerts: { type: "boolean" },
    },
    additionalProperties: false,
  },
  validate: (args) => (Object.keys(args).length ? null : "Tercih belirtilmedi."),
  summarize: (args) => `Onayınıza sunuldu: ${Object.keys(args).map((key) => ({ language: "arayüz dili", timeZone: "saat dilimi", dateFormat: "tarih biçimi", timeFormat: "saat biçimi", digest: "özet e-postası", quietHours: "sessiz saatler", riskAlerts: "risk e-postaları" } as Record<string, string>)[key] ?? key).join(", ")} güncellenecek.`,
};

export const QUALYTIQ_TOOLS: BotTool[] = [getReviews, getReviewDetail, getStats, getPeriodStats, getBranches, getPlatforms, getRiskSignals, getInsights, getAccount, billingUsage, searchHelpTool, productFacts, navigate, suggestLinks, openReview, setTheme, updateProfile, updatePreferences];

/** Destek sohbeti: yalnız yardım içeriği ve ürün bilgisi. Yorum, şube, hesap veya işletme verisine erişmez; işlem yapmaz, yalnız buton önerir. */
export const SUPPORT_TOOLS: BotTool[] = [searchHelpTool, productFacts, suggestLinks];
