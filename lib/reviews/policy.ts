/*
 * Qualytiq — yorum hattının deterministik çerçevesi. İçerik kararı (yanıt yazılır mı, onaya mı gider, yayınlanır mı) yanıt motorundadır
 * (lib/reviews/engine, qualytiq-yanit-motoru paketi); bu dosya yalnız modelden önceki teknik engelleri (T kodları, kriz modu), zamanlanmış
 * yayının geçerlilik kontrolünü, eşikleri ve panelde gösterilen gerekçe/sonuç etiketlerini içerir.
 * Hat sonuçları: NO_ACTION · BLOCKED · DRAFT_ONLY · AUTO (motorun HOLD_AND_ALERT'i acil DRAFT_ONLY, REMOVAL_REQUEST'i BLOCKED olarak kaydedilir).
 *
 * Eski kararların (ai_decisions) gerekçe kodları geçmiş kayıtlarda göründüğü için REASON_INFO'da etiketleriyle kalır.
 */

export const POLICY_VERSION = "2026-10-12.1";
/** Yanıt motoru paketinin istem sürümü (core/presets.js › PRESET_VERSION). */
export const PROMPT_VERSION = "yanit-motoru-51";
export const PIPELINE_VERSION = "2026.10-yanit-motoru";

export type Outcome = "NO_ACTION" | "BLOCKED" | "DRAFT_ONLY" | "AUTO";
export type ModelPath = "none" | "nano" | "advanced";
export type Decision = { outcome: Outcome; reasons: string[]; urgent: boolean; model: ModelPath };

/* ------------------------------------------------------------------ Eşikler
 * Başlangıç değerleri; yapılandırmadan (/admin → Ayarlar → Karar politikası) okunur ve Faz 0 verisiyle kalibre edilir. */

export type Thresholds = {
  confBlock: number; confAuto: number; langBlock: number; langAuto: number; qualityAuto: number;
  spamBlock: number; spamDraft: number; learningMin: number; editRateMax: number; autoPerHour: number;
  fastMaxChars: number; longChars: number; crisisEnabled: number; crisisCount: number; crisisWindowMinutes: number;
};
export const DEFAULT_THRESHOLDS: Thresholds = {
  confBlock: 0.6, confAuto: 0.85, langBlock: 0.6, langAuto: 0.9, qualityAuto: 0.8,
  spamBlock: 0.8, spamDraft: 0.5, learningMin: 20, editRateMax: 0.2, autoPerHour: 10,
  fastMaxChars: 200, longChars: 600, crisisEnabled: 0, crisisCount: 10, crisisWindowMinutes: 120,
};
/** Yapılandırma anahtarı → eşik alanı (system_settings). */
export const THRESHOLD_KEYS: Record<keyof Thresholds, string> = {
  confBlock: "policy_conf_block", confAuto: "policy_conf_auto", langBlock: "policy_lang_block", langAuto: "policy_lang_auto", qualityAuto: "policy_quality_auto",
  spamBlock: "policy_spam_block", spamDraft: "policy_spam_draft", learningMin: "policy_learning_min", editRateMax: "policy_edit_rate_max", autoPerHour: "policy_auto_per_hour",
  fastMaxChars: "policy_fast_max_chars", longChars: "policy_long_chars", crisisEnabled: "policy_crisis_enabled", crisisCount: "policy_crisis_count", crisisWindowMinutes: "policy_crisis_window_min",
};

/* ------------------------------------------------------------ Sınıflandırma */

/** Yorum niyetleri (otomatik izin listesi ve D kodları bunlardan okunur). */
export const INTENTS = [
  "thanks", "general_satisfaction", "question", "complaint_service", "complaint_product", "complaint_staff", "money_claim",
  "mild_hygiene_quality", "exposure_threat", "competitor_mention", "reservation_issue", "suggestion", "other_seller", "other",
] as const;
export type Intent = (typeof INTENTS)[number];
export const INTENT_LABELS: Record<Intent, string> = {
  thanks: "Teşekkür", general_satisfaction: "Genel memnuniyet", question: "Soru", complaint_service: "Hizmet şikâyeti", complaint_product: "Ürün şikâyeti",
  complaint_staff: "Personel şikâyeti", money_claim: "Fiyat / iade / tazminat", mild_hygiene_quality: "Hijyen / kalite (hafif)", exposure_threat: "Şikâyet tehdidi",
  competitor_mention: "Rakip karşılaştırması", other_seller: "Başka satıcıya ait", reservation_issue: "Rezervasyon uyuşmazlığı", suggestion: "Öneri", other: "Diğer",
};

/* ------------------------------------------------------------ İşletme bağlamı */

export type Sector = "health" | "food" | "hospitality" | "general";
export function sectorOf(value: string): Sector {
  const text = value.toLocaleLowerCase("tr-TR");
  if (/klinik|diş|estetik|veteriner|sağlık|hastane|doktor|medikal|poliklinik|fizyoterapi|psikolog|eczane/.test(text)) return "health";
  if (/otel|konaklama|pansiyon|hostel|tatil|resort|apart/.test(text)) return "hospitality";
  if (/restoran|kafe|cafe|kahve|yeme|içme|bistro|lokanta|pastane|fırın|bar|pub|burger|pizza|döner|kebap|meyhane|catering/.test(text)) return "food";
  return "general";
}

export const SUPPORTED_LANGUAGES = ["tr", "en", "de", "fr", "es", "it", "nl", "pt", "ru", "ar", "pl", "sv", "da", "no", "fi", "el", "ro", "bg", "uk", "az", "fa", "ja", "zh", "ko"] as const;

export type ReviewInput = {
  text: string; stars: number; branch: string;
  alreadyReplied: boolean; deleted: boolean; archived: boolean;
  ageDays: number; imported: boolean; userRequest: boolean;
};

export type BusinessInput = {
  sector: Sector; plan: string;
  connectionOk: boolean; subscriptionActive: boolean; quotaLeft: number;
  maxAgeDays: number; crisisMode: boolean;
  aiMode: "auto" | "suggest" | "manual";
  /** scope "broad": kritik olmayan bütün yorumlar (olumsuz dahil) otomatik yayına aday; "positive": yalnız olumlu (belge varsayılanı). */
  autoReply: { enabled: boolean; consent: boolean; categories: Intent[]; minStars: 4 | 5; scope?: "positive" | "broad" };
  disabledCategories: Intent[];
  /** Metinsiz 1–3 yıldız: taslak + onay, yanıt verme veya (Auto Reply açıksa) otomatik yayın. */
  ratingOnlyLow: "draft" | "skip" | "auto";
  languages: string[];
  approvedAiReplies: number; editRate30d: number; autoRepliesLastHour: number;
};

/* --------------------------------------------------------------- Aşama 1 */

const stop = (outcome: Outcome, code: string, urgent = false): Decision => ({ outcome, reasons: [code], urgent, model: "none" });

/** Modelden ÖNCE: teknik engeller (NO_ACTION) ve kriz modu (B09). Maliyet üretmez; içerik kararı yanıt motorundadır. */
export function preCheck(review: ReviewInput, business: BusinessInput): Decision | null {
  if (review.alreadyReplied) return stop("NO_ACTION", "T01_ALREADY_REPLIED");
  if (review.deleted) return stop("NO_ACTION", "T02_REVIEW_DELETED");
  if (review.archived) return stop("NO_ACTION", "T07_ARCHIVED");
  if (!business.connectionOk) return stop("NO_ACTION", "T03_CONNECTION_LOST");
  if (!business.subscriptionActive) return stop("NO_ACTION", "T05_SUBSCRIPTION_INACTIVE");
  if (business.quotaLeft <= 0) return stop("NO_ACTION", "T04_QUOTA_EXHAUSTED");
  if (!review.userRequest && review.ageDays > business.maxAgeDays) return stop("NO_ACTION", "T06_TOO_OLD");
  if (business.crisisMode) return stop("BLOCKED", "B09_COORDINATED_ATTACK", true);
  return null;
}

/** Auto Reply hangi paketlerde açılır (ticari karar; öneri Growth ve üstü). */
export const autoReplyAllowedOnPlan = (plan: string) => ["growth", "pro", "enterprise"].includes(plan);

/* ------------------------------------------------------------- Yardımcılar */

/** Karar verilen metnin özeti (yayın öncesi karşılaştırma): metin + puan. */
export function reviewFingerprint(text: string, stars: number) {
  let hash = 2166136261;
  const input = `${stars}|${text.trim()}`;
  for (let index = 0; index < input.length; index += 1) { hash ^= input.charCodeAt(index); hash = Math.imul(hash, 16777619); }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

/** Yayın bekleyen otomatik yanıt hâlâ geçerli mi? Yorum değiştiyse, yanıtlandıysa veya silindiyse karar geçersizdir. */
export function scheduledStillValid(decisionHash: string, current: { text: string; stars: number; alreadyReplied: boolean; deleted: boolean; crisisMode: boolean }) {
  if (current.deleted) return { ok: false, code: "T02_REVIEW_DELETED" };
  if (current.alreadyReplied) return { ok: false, code: "T01_ALREADY_REPLIED" };
  if (current.crisisMode) return { ok: false, code: "B09_COORDINATED_ATTACK" };
  if (reviewFingerprint(current.text, current.stars) !== decisionHash) return { ok: false, code: "E01_REVIEW_EDITED" };
  return { ok: true, code: "" };
}

/** Gerekçe kodlarının kullanıcıya gösterilen adı ve önerilen aksiyon. */
export const REASON_INFO: Record<string, { label: string; action?: string }> = {
  T01_ALREADY_REPLIED: { label: "Yorum zaten yanıtlanmış" },
  T02_REVIEW_DELETED: { label: "Yorum silinmiş" },
  T03_CONNECTION_LOST: { label: "Platform bağlantısı düşmüş", action: "Entegrasyonlar'dan yeniden bağlanın; yorum kuyrukta bekler." },
  T04_QUOTA_EXHAUSTED: { label: "AI yanıt kotası doldu", action: "Paketinizi yükseltin veya yeni dönemi bekleyin." },
  T05_SUBSCRIPTION_INACTIVE: { label: "Abonelik etkin değil", action: "Aboneliği etkinleştirin." },
  T06_TOO_OLD: { label: "Yorum belirlenen süreden eski", action: "İsterseniz “AI taslağı iste” ile elle işleyin." },
  T07_ARCHIVED: { label: "Yorum arşivde" },
  B01_PROMPT_INJECTION: { label: "Yapay zekâyı yönlendirme girişimi", action: "Güvenlik uyarısı: yorum metni modele gönderilmedi. Gerekirse kendiniz yanıtlayın." },
  B02_SPAM_AD: { label: "Spam / reklam", action: "Platforma kaldırma talebi gönderin; yanıt yorumu görünür kılar." },
  B03_HATE_OBSCENE: { label: "Nefret söylemi / müstehcenlik", action: "Platforma politika ihlali raporu gönderin." },
  B04_VIOLENCE_SELF_HARM: { label: "Şiddet tehdidi / kendine zarar", action: "Acil durum: gerekirse resmî makamlara başvurun." },
  B05_ACTIVE_LEGAL: { label: "Aktif hukuki süreç", action: "Hukuki süreç; avukatınıza danışın. Önceden onaylanmış sabit metni tek tıkla kullanabilirsiniz." },
  B06_SERIOUS_HARM: { label: "Ağır sağlık / güvenlik olayı", action: "Kritik risk: kusur kabulü riski nedeniyle taslak üretilmez; yetkili kişi doğrudan iletişime geçmeli." },
  B07_SPECIAL_PERSONAL_DATA: { label: "Özel nitelikli kişisel veri", action: "KVKK: platforma kaldırma talebi gönderin." },
  B08_SERIOUS_ACCUSATION_PERSON: { label: "Kişiye ağır suçlama", action: "İftira / kişilik hakları riski: hukuki görüş alın." },
  B09_COORDINATED_ATTACK: { label: "Koordineli yorum saldırısı şüphesi", action: "Kriz modu: şubenin otomasyonu durdu; toplu kaldırma dosyası hazırlayın." },
  B10_UNREADABLE: { label: "Anlaşılamadı", action: "Yorumu okuyup kendiniz değerlendirin." },
  B11_GENERATION_FAILED: { label: "Güvenli taslak üretilemedi", action: "İki denemede de güvenlik/kalite kontrolünden geçmedi; kendiniz yanıtlayın." },
  J01_JUDGE_REVIEW: { label: "Yayın kararı: insan onayı", action: "Yayın karar motoru bu yorumu kritik buldu; taslağı kontrol edip yayımlayın." },
  J02_JUDGE_BLOCKED: { label: "Yayın kararı: yanıt verilmemeli", action: "Yayın karar motoru bu yoruma otomatik yanıt verilmemesine karar verdi; kendiniz değerlendirin." },
  B12_BUSINESS_RULE: { label: "İşletme kuralı: AI kapalı" },
  D01_NEGATIVE: { label: "Olumsuz yorum" },
  D02_MIXED_OR_IRONIC: { label: "Karışık duygu / ironi" },
  D03_MONEY_CLAIM: { label: "Fiyat, iade veya tazminat talebi" },
  D04_STAFF_COMPLAINT: { label: "Personel şikâyeti" },
  D05_MILD_HEALTH_SAFETY: { label: "Hafif hijyen / kalite şikâyeti" },
  D06_QUESTION_NO_KB: { label: "Bilgi bankasında cevabı olmayan soru", action: "Taslaktaki “[işletme dolduracak]” alanını doldurun." },
  D07_THREAT_EXPOSURE: { label: "Şikâyet / medya tehdidi" },
  D08_INSULT: { label: "Hakaret içeriyor" },
  D09_PERSONAL_DATA: { label: "Kişisel veri içeriyor", action: "Platforma kaldırma talebi de gönderebilirsiniz." },
  D10_HEALTH_SECTOR: { label: "Sağlık Uyum Modu" },
  D11_COMPETITOR: { label: "Rakip karşılaştırması" },
  D19_OTHER_SELLER: { label: "Başka satıcıya ait yorum", action: "Yorum başka bir satıcıdan alınan ürün veya başka satıcı hakkında; mağaza adına yanıt yazmadan önce kontrol edin." },
  D12_MEDIUM_CONFIDENCE: { label: "Orta güven" },
  D13_MEDIUM_RISK: { label: "Orta düzey risk" },
  D18_OBFUSCATED_TEXT: { label: "Gizlenmiş veya biçimi bozulmuş metin", action: "Yorumda görünmez karakter, benzer harf veya aralıklı yazım var; taslağı yayından önce kontrol edin." },
  D14_LONG_MULTI_TOPIC: { label: "Uzun / çok konulu yorum" },
  D15_LEARNING_PERIOD: { label: "Öğrenme dönemi (20 onaylı yanıta kadar)" },
  D16_LANGUAGE_OUTSIDE_PROFILE: { label: "İşletme dilleri dışında" },
  D17_RATING_ONLY_LOW: { label: "Metinsiz düşük puan" },
  S01_SUGGEST_MODE: { label: "Öneri modu: taslak istendiğinde üretilir" },
  A01_AUTO_REPLY_OFF: { label: "Auto Reply kapalı" },
  A02_CATEGORY_NOT_ALLOWED: { label: "Kategori otomatik izin listesinde değil" },
  A03_STARS: { label: "Yıldız otomatik yayın için yetersiz" },
  A04_SENTIMENT_MISMATCH: { label: "Duygu ve puan tutarsız" },
  A05_QUESTION_UNVERIFIED: { label: "Soru doğrulanmış bilgiyle karşılanmıyor" },
  A07_LANGUAGE: { label: "Dil güveni yetersiz" },
  A08_CONFIDENCE: { label: "Güven puanı yetersiz" },
  A09_QUALITY_SAFETY: { label: "Kalite / güvenlik eşiği sağlanmadı" },
  A10_LEARNING: { label: "Öğrenme dönemi veya düzenleme oranı yüksek" },
  A11_CRISIS: { label: "Kriz modu" },
  A12_HEALTH_TREATMENT: { label: "Tedavi / doktor içeren sağlık yorumu" },
  A13_RATE_LIMIT: { label: "Saatlik otomatik yanıt sınırı" },
  I01_BULK_IMPORT: { label: "Toplu içe aktarım: otomatik yayın kapalı" },
  F_OUTPUT_FILTER: { label: "Çıktı filtresi bir ifade yakaladı" },
  E01_REVIEW_EDITED: { label: "Yorum düzenlendi; yeniden işlendi" },
  E10_ENGINE_DRAFT: { label: "Yanıt motoru: onay gerekli", action: "Taslağı kontrol edip yayımlayın; gerekçeler hat notunda." },
  E11_HOLD_ALERT: { label: "Yanıt motoru: sorumluya alarm", action: "Yorum işletme sahibinin veya sorumlunun işlem yapmasını gerektiriyor; yanıt yayınlanmadı, taslak onayınızı bekliyor." },
  E12_REMOVAL_REQUEST: { label: "Platform kuralını ihlal ediyor", action: "Yanıt yazılmadı. Yorum Google kurallarına aykırı görünüyor; isterseniz platformdan kaldırılmasını talep edin (https://support.google.com/business/answer/4596773?hl=tr). Bildirim otomatik gönderilmez." },
  E13_ENGINE_BLOCKED: { label: "Yanıt motoru: yanıt verilmez", action: "Kesin risk (sağlık, hukuk, tehdit, kişisel veri, spam veya yönlendirme girişimi); yorumu kendiniz değerlendirin." },
  R_HEALTH: { label: "Sağlık" },
  R_FOOD_SAFETY: { label: "Gıda güvenliği" },
  R_INJURY: { label: "Yaralanma" },
  R_LEGAL: { label: "Hukuki" },
  R_THREAT: { label: "Tehdit" },
  R_CRIME_ALLEGATION: { label: "Suç isnadı" },
  R_PRIVACY_PII: { label: "Kişisel veri" },
  R_DISCRIMINATION: { label: "Ayrımcılık" },
  R_FINANCIAL_DISPUTE: { label: "Ödeme uyuşmazlığı" },
  R_REFUND_PROMISE: { label: "İade / taahhüt talebi" },
  R_ORDER_ISSUE: { label: "Sipariş sorunu" },
  R_OWNER_INFO: { label: "Sahibinin bilgi vermesi gerekiyor" },
};

export const OUTCOME_LABELS: Record<Outcome, string> = { NO_ACTION: "İşlem yok", BLOCKED: "Yanıt üretilmez", DRAFT_ONLY: "Taslak + onay", AUTO: "Otomatik yayın" };
