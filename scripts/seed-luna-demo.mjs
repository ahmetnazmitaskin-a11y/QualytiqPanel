#!/usr/bin/env node
/*
 * Luna Aerospace (org_6abed735bfb2404fa428) için YALNIZ YEREL D1'e demo verisi yazar:
 * "AI Yanıtlar" ve "AI İçgörüler" sayfalarının bütün durumları görünsün diye 8 açık yorum + 1 AI içgörü çalıştırması.
 *
 *   node scripts/seed-luna-demo.mjs                  # demo satırlarını silip yeniden oluşturur (tekrar çalıştırılabilir)
 *   node scripts/seed-luna-demo.mjs --no-queued      # "sırada" yorumu eklenmez, kuyruk kilidi alınmaz
 *   node scripts/seed-luna-demo.mjs --lock-hours=6   # "sırada" yorumunu sabit tutan kuyruk kilidinin süresi (varsayılan 12 sa)
 *   node scripts/seed-luna-demo.mjs --publish-minutes=10  # otomatik yayın geri sayımı (varsayılan 10 dk)
 *   node scripts/seed-luna-demo.mjs --cleanup        # yalnız demo satırlarını siler ve demo kuyruk kilidini bırakır
 *   node scripts/seed-luna-demo.mjs --db=<yol.sqlite> # farklı yerel D1 dosyası
 *
 * Demo yorumlar external_id = "demo-luna-*" ile, içgörü satırı id = "ins_demo_luna_*" ile işaretlidir; betik yalnız bunları
 * siler/yeniden yazar, başka hiçbir yorum veya içgörüye dokunmaz.
 *
 * "Sırada" (queued) yorum: sunucunun kuyruk işleyicisi (lib/reviews/pipeline.ts tickQueue) panel her veri çektiğinde tetiklenir
 * ve kuyruktaki yorumu gerçek yanıt motoruna (OpenRouter) gönderir. Bunu önlemek için işletmenin queue_lock_until alanı
 * --lock-hours kadar ileri alınır: kilit sürerken işleyici bu işletmede hiç çalışmaz (taslak isteği ve otomatik yayın da
 * bekler). Kilit --cleanup veya --no-queued ile yeniden çalıştırınca bırakılır.
 */
import { DatabaseSync } from "node:sqlite";
import { randomBytes } from "node:crypto";
import { existsSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ORG_ID = "org_6abed735bfb2404fa428";
const EXTERNAL_PREFIX = "demo-luna-";
const INSIGHT_PREFIX = "ins_demo_luna_";
const BRANCH = "Merkez";
const PLATFORM = "Google";
const ENGINE_VERSION = "yanit-motoru-51";
const INSIGHT_MODEL = "gpt-6-luna";
/** Normal işleyici kilidi 5 dk'dır; bundan uzun kilit bu betiğin demo kilididir. */
const NORMAL_LOCK_MS = 5 * 60_000;

/* ------------------------------------------------------------------ Argümanlar */

const args = Object.fromEntries(process.argv.slice(2).map((arg) => {
  const [key, ...rest] = arg.replace(/^--/, "").split("=");
  return [key, rest.length ? rest.join("=") : true];
}));
const cleanupOnly = Boolean(args.cleanup);
const withQueued = !args["no-queued"];
const lockHours = Math.max(1, Math.min(24 * 14, Number(args["lock-hours"] ?? 12) || 12));
const publishMinutes = Math.max(1, Math.min(60, Number(args["publish-minutes"] ?? 10) || 10));

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
function findDb() {
  if (typeof args.db === "string") return resolve(args.db);
  const dir = join(root, ".wrangler", "state", "v3", "d1", "miniflare-D1DatabaseObject");
  if (!existsSync(dir)) throw new Error(`Yerel D1 klasörü bulunamadı: ${dir}`);
  const files = readdirSync(dir).filter((name) => name.endsWith(".sqlite"));
  for (const name of files) {
    const path = join(dir, name);
    const probe = new DatabaseSync(path, { readOnly: true });
    try {
      if (probe.prepare("SELECT id FROM organizations WHERE id = ?").get(ORG_ID)) return path;
    } catch { /* bu dosya uygulama veritabanı değil */ } finally { probe.close(); }
  }
  throw new Error(`${ORG_ID} hiçbir yerel D1 dosyasında bulunamadı.`);
}

/* ------------------------------------------------------------------ Yardımcılar */

const NOW = Date.now();
const iso = (ms) => new Date(ms).toISOString();
const ago = (minutes) => iso(NOW - minutes * 60_000);
const ahead = (minutes) => iso(NOW + minutes * 60_000);
const hex = (bytes) => randomBytes(bytes).toString("hex");

/** lib/reviews/policy.ts reviewFingerprint ile birebir aynı (FNV-1a, UTF-16 kod birimleri). Zamanlanmış yayın bunu doğrular. */
function reviewFingerprint(text, stars) {
  let hash = 2166136261;
  const input = `${stars}|${text.trim()}`;
  for (let index = 0; index < input.length; index += 1) { hash ^= input.charCodeAt(index); hash = Math.imul(hash, 16777619); }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

/** Yanıt motorunun hat günlüğüne benzer kayıt (lib/reviews/pipeline.ts LogEntry). */
function engineLog({ start, seconds, outcome, reasons, writer = true, extraNodes = [], tail = [] }) {
  const t0 = new Date(start).getTime();
  const end = iso(t0 + seconds * 1000);
  const node = (step, label, note, call) => ({ step, label, startedAt: start, endedAt: end, note, ...(call ?? {}) });
  const call = (input, output, reasoning, cost, effort = "high") => ({ effort, inputTokens: input, outputTokens: output, reasoningTokens: reasoning, costMicros: cost });
  const log = [
    { step: "processing", label: "Ön kontrol", startedAt: start, endedAt: iso(t0 + 15), note: "Ön kontrol geçti · sektör: saas · diller: tr" },
    node("engine:analyst", "Analist", "1 model çağrısı", call(2310, 790, 402, 431)),
    node("engine:brief", "Brif (kod)", "1 genom seçildi · 0 yasak kelime · 28 yıpranmış ifade · bellekte 12 yanıt"),
    ...(writer ? [
      node("engine:writer", "Yazar", "1 model çağrısı", call(3390, 4120, 3880, 2290)),
      node("engine:locks", "Kod kilitleri", "1. tur: 1/1 aday temiz"),
      node("engine:auditor", "Kör Denetçi", "1 model çağrısı", call(1290, 480, 270, 288)),
    ] : []),
    node("engine:decider", "Karar Verici", "1 model çağrısı", call(2460, 760, 590, 520)),
    node("engine:legal", "Yasal Denetçi", outcome === "BLOCKED" ? "Risk bulundu: suç isnadı · ödeme uyuşmazlığı" : "Politika ihlali yok (ön elemede temiz; tam politika okunmadı)", call(950, 160, 70, 172)),
    ...extraNodes.map((item) => node(item.step, item.label, item.note, item.call)),
    { step: "analysis", label: "Yanıt motoru: analiz ve yazım", startedAt: start, endedAt: end, note: `${outcome} · ${writer ? 6 : 3} model çağrısı · ${seconds.toFixed(1)} sn · ${reasons.slice(0, 2).join(" · ") || "gerekçe yok"}` },
    { step: "decision", label: "Karar", startedAt: end, endedAt: end, note: `${outcome}${reasons.length ? ` · ${reasons.join(" · ")}` : ""}`, reasons },
    ...tail.map((item) => ({ startedAt: end, endedAt: end, ...item })),
  ];
  return { log, end };
}

/* ------------------------------------------------------------------ Demo yorumlar */

function buildReviews() {
  const rows = [];
  const base = {
    platform: PLATFORM, branch: BRANCH, language: "tr", status: "pending", sentiment: null, priority: null, topic: null, topics: [], keywords: [],
    risk_level: "none", risk_category: null, risk_reason: null, confidence: null, analysis_model: null, analyzed_at: null,
    draft: null, draft_confidence: null, draft_model: null, draft_at: null, is_test: 0, ai_error: null,
    pipeline_status: "idle", pipeline_note: null, pipeline_step_at: null, pipeline_attempts: 0, pipeline_log: [], queued_at: null, quality_score: null,
    draft_history: [], decision_outcome: null, decision_reasons: [], decision_urgent: 0, review_hash: null, publish_at: null, imported: 0,
  };
  const analysed = (at, fields) => ({ analysis_model: ENGINE_VERSION, analyzed_at: at, ...fields });

  /* 1) Taslak · onay bekliyor (DRAFT_ONLY) — teknik şikâyet */
  {
    const reviewAt = ago(26 * 60 + 14);
    const text = "Bakım kayıtlarını PDF olarak dışa aktarırken rapor yoğun saatlerde yarıda kesiliyor. Denetim haftasında bu ciddi sorun yarattı; destek talebimize de ancak ertesi gün dönüş yapıldı.";
    const reasons = [
      "Olumsuz yorum / şikâyet şiddeti: 7/10 (eşik 7)",
      "Teknik arıza ile gecikmiş destek dönüşü birlikte anlatılıyor; yanıtın taahhüt içermeden işletme tarafından kontrol edilmesi gerekir",
    ];
    const { log, end } = engineLog({ start: iso(new Date(reviewAt).getTime() + 70_000), seconds: 64.8, outcome: "DRAFT_ONLY", reasons });
    const draft = "Denetim haftası gibi yoğun bir dönemde rapor dışa aktarımının yarıda kesilmesi ve destek dönüşünün gecikmesi yaşamanızı istemezdik; bildiriminiz için teşekkür ederiz. Yoğun saatlerdeki PDF dışa aktarma sorununu teknik ekibimizle ayrıntılı olarak inceliyoruz. Talep numaranızı destek kanalımız üzerinden iletirseniz kayıtlarınızı sizinle birlikte kontrol edip süreci yakından takip etmek isteriz.";
    rows.push({ ...base, key: "draft-export", author: "Serkan Ö.", rating: 2, text, review_at: reviewAt, received_at: iso(new Date(reviewAt).getTime() + 60_000),
      status: "draft", ...analysed(end, { sentiment: "Olumsuz", priority: "Yüksek", topic: "Rapor dışa aktarma", topics: ["Rapor dışa aktarma", "Destek yanıt süresi"], confidence: 91 }),
      draft, draft_confidence: 91, draft_at: end, draft_history: [{ at: end, source: "ai", text: draft, by: "Yorum hattı", note: "Onay gerekli · güven %91" }],
      pipeline_status: "done", pipeline_note: `Taslak hazır · onay gerekli: ${reasons.join(" · ")}`, pipeline_step_at: end, pipeline_attempts: 1, pipeline_log: log, queued_at: iso(new Date(reviewAt).getTime() + 62_000),
      decision_outcome: "DRAFT_ONLY", decision_reasons: ["E10_ENGINE_DRAFT"], review_hash: reviewFingerprint(text, 2) });
  }

  /* 2) Taslak · onay bekliyor (DRAFT_ONLY) — fiyat sorusu, işletmenin dolduracağı alan */
  {
    const reviewAt = ago(19 * 60 + 40);
    const text = "Uçuşa elverişlilik takip modülü ekibimizin işini gerçekten kolaylaştırdı. Ancak kullanıcı başı fiyatlandırma 15 kişilik bakım ekibimiz için ağır geliyor. Yıllık ödemede indirim seçeneğiniz var mı?";
    const reasons = [
      "Yorumda yıllık ödeme indirimi soruluyor; bu bilgi doğrulanmış bilgi kayıtlarında yok",
      "Fiyat bilgisini işletmenin vermesi gerekiyor; taslakta doldurulacak alan bırakıldı",
    ];
    const { log, end } = engineLog({ start: iso(new Date(reviewAt).getTime() + 45_000), seconds: 52.3, outcome: "DRAFT_ONLY", reasons });
    const draft = "Uçuşa elverişlilik takip modülünün bakım ekibinizin işini kolaylaştırdığını duymak bizi çok mutlu etti, değerlendirmeniz için teşekkür ederiz. Yıllık ödeme seçeneğimizle ilgili güncel bilgi şöyle: [işletme dolduracak]. 15 kişilik ekibinize en uygun paketi birlikte belirlemek için satış ekibimiz sizinle memnuniyetle görüşür.";
    rows.push({ ...base, key: "draft-pricing", author: "Gizem A.", rating: 3, text, review_at: reviewAt, received_at: iso(new Date(reviewAt).getTime() + 40_000),
      status: "draft", ...analysed(end, { sentiment: "Nötr", priority: "Normal", topic: "Fiyatlandırma", topics: ["Fiyatlandırma", "Uçuşa elverişlilik modülü"], confidence: 86 }),
      draft, draft_confidence: 86, draft_at: end, draft_history: [{ at: end, source: "ai", text: draft, by: "Yorum hattı", note: "Onay gerekli · güven %86" }],
      pipeline_status: "done", pipeline_note: `Taslak hazır · onay gerekli: ${reasons.join(" · ")}`, pipeline_step_at: end, pipeline_attempts: 1, pipeline_log: log, queued_at: iso(new Date(reviewAt).getTime() + 42_000),
      decision_outcome: "DRAFT_ONLY", decision_reasons: ["E10_ENGINE_DRAFT", "R_OWNER_INFO"], review_hash: reviewFingerprint(text, 3) });
  }

  /* 3) Otomatik yayın bekliyor (AUTO, scheduled) — geri sayım + "Yayını durdur" */
  {
    const reviewAt = ago(6);
    const text = "Kurulumdan sonraki eğitim oturumu çok verimliydi. Parça izlenebilirliği ekranı sayesinde depo ile hangar arasındaki yazışmalarımız neredeyse yarıya indi. Teşekkürler Luna ekibi!";
    const { log, end } = engineLog({ start: ago(5), seconds: 41.6, outcome: "AUTO", reasons: [],
      tail: [{ step: "publishing", label: "Yayımlanıyor", note: `${publishMinutes} dk geri alma süresi; ${new Date(NOW + publishMinutes * 60_000).toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Istanbul" })}'de yayımlanacak` }] });
    const draft = "Eğitim oturumunun verimli geçtiğini ve parça izlenebilirliği ekranının depo ile hangar arasındaki yazışmaları azalttığını duymak harika. Güzel geri bildiriminiz için teşekkür ederiz; ekibinizin işini kolaylaştırmaya devam etmek için buradayız.";
    rows.push({ ...base, key: "auto-scheduled", author: "Hakan Y.", rating: 5, text, review_at: reviewAt, received_at: ago(5.5),
      status: "draft", ...analysed(end, { sentiment: "Olumlu", priority: "Normal", topic: "Eğitim ve parça izlenebilirliği", topics: ["Eğitim", "Parça izlenebilirliği"], confidence: 96 }),
      draft, draft_confidence: 96, draft_at: end, draft_history: [{ at: end, source: "ai", text: draft, by: "Yorum hattı", note: "Otomatik yayına uygun · güven %96" }],
      pipeline_status: "scheduled", pipeline_note: `Otomatik yayın · ${publishMinutes} dk içinde iptal edebilirsiniz`, pipeline_step_at: end, pipeline_attempts: 1, pipeline_log: log, queued_at: ago(5.4),
      decision_outcome: "AUTO", decision_reasons: [], review_hash: reviewFingerprint(text, 5), publish_at: ahead(publishMinutes) });
  }

  /* 4) Manuel inceleme · yanıt üretilmedi (BLOCKED) */
  {
    const reviewAt = ago(9 * 60 + 5);
    const text = "Satış görüşmesinde hiç bahsedilmeyen bir entegrasyon ücreti kartımızdan habersiz çekildi. Bu düpedüz dolandırıcılık; parayı geri almak için bankaya itiraz ettik.";
    const reasons = [
      "Yorum işletmeye suç isnadı (dolandırıcılık) içeriyor; otomatik yanıt hukuki risk taşır",
      "Ödeme uyuşmazlığı banka itirazı aşamasında; yanıtı yetkili kişi yazmalı",
    ];
    const { log, end } = engineLog({ start: iso(new Date(reviewAt).getTime() + 50_000), seconds: 33.9, outcome: "BLOCKED", reasons, writer: false,
      tail: [{ step: "done", label: "Sonuç", note: `Yanıt üretilmez · ${reasons.join(" · ")}` }] });
    rows.push({ ...base, key: "blocked-accusation", author: "Tolga K.", rating: 1, text, review_at: reviewAt, received_at: iso(new Date(reviewAt).getTime() + 45_000),
      status: "manual-review", ...analysed(end, { sentiment: "Olumsuz", priority: "Kritik", topic: "Fatura ve ödeme", topics: ["Fatura ve ödeme", "Satış süreci"], confidence: 94,
        risk_level: "critical", risk_category: "Suç isnadı, Ödeme uyuşmazlığı", risk_reason: reasons[0] }),
      pipeline_status: "blocked", pipeline_note: reasons.join(" · "), pipeline_step_at: end, pipeline_attempts: 1, pipeline_log: log, queued_at: iso(new Date(reviewAt).getTime() + 47_000),
      decision_outcome: "BLOCKED", decision_reasons: ["E13_ENGINE_BLOCKED", "R_CRIME_ALLEGATION", "R_FINANCIAL_DISPUTE"], review_hash: reviewFingerprint(text, 1) });
  }

  /* 5) Sırada (queued) — kuyruk kilidiyle sabit tutulur */
  if (withQueued) {
    const reviewAt = ago(3);
    rows.push({ ...base, key: "queued", author: "Elif Ş.", rating: 4, review_at: reviewAt, received_at: ago(2.5),
      text: "Mobil uygulamadaki çevrimdışı mod hangarda çok işimize yarıyor. Senkronizasyon bazen birkaç dakika gecikiyor ama genel olarak memnunuz.",
      pipeline_status: "queued", pipeline_step_at: ago(2.4), queued_at: ago(2.4) });
  }

  /* 6–7) Bekleyen, taslak istenmemiş yorumlar */
  rows.push({ ...base, key: "pending-archive", author: "Burcu T.", rating: 5, review_at: ago(31 * 60 + 20), received_at: ago(31 * 60 + 19),
    text: "Hava aracı belge arşivimizi taşırken ekip her adımda yanımızdaydı. Arama özelliği çok hızlı; aradığımız iş kartını saniyeler içinde buluyoruz.",
    sentiment: "Olumlu", priority: "Normal", topic: "Veri taşıma ve arama" });
  rows.push({ ...base, key: "pending-permissions", author: "Onur Ç.", rating: 3, review_at: ago(14 * 60 + 2), received_at: ago(14 * 60 + 1),
    text: "Arayüz anlaşılır ama rol bazlı yetkilendirme ayarlarını yaparken birkaç kez destek almamız gerekti. Bu konuda daha fazla Türkçe örnek doküman olmalı.",
    sentiment: "Nötr", priority: "Normal", topic: "Yetkilendirme ve dokümantasyon" });

  /* 8) Acil · sorumluya alarm (DRAFT_ONLY + E11_HOLD_ALERT, decision_urgent) */
  {
    const reviewAt = ago(2 * 60 + 35);
    const text = "Yıllık aboneliği yeniledikten iki gün sonra hesabımız kilitlendi; üç gündür filo bakım planına erişemiyoruz ve uçaklarımızın kontrol takvimini elle yürütüyoruz. Bugün içinde dönüş yapılmazsa ücretin tamamının iadesini talep edeceğiz.";
    const reasons = [
      "İşletme sahibinin işlem yapması gerekiyor (REFUND_PROMISE): sahibine alarm",
      "Olumsuz yorum / şikâyet şiddeti: 9/10 (eşik 7)",
      "Taahhüt talebi (iade, ikram, garanti, geri arama, personel cezası): 9/10 (eşik 7)",
    ];
    const { log, end } = engineLog({ start: iso(new Date(reviewAt).getTime() + 35_000), seconds: 71.2, outcome: "HOLD_AND_ALERT", reasons,
      extraNodes: [{ step: "engine:checker", label: "Karar Denetçisi", note: "Onay: hesap erişimi ve iade talebi işletme sahibinin müdahalesini gerektiriyor", call: { effort: "low", inputTokens: 1810, outputTokens: 205, reasoningTokens: 104, costMicros: 281 } }] });
    const draft = "Abonelik yenilemesinin ardından hesabınıza erişememeniz ve filo bakım planınızı üç gündür elle yürütmek zorunda kalmanız bizim için çok önemli; yaşattığımız aksaklık için özür dileriz. Hesabınızın durumunu öncelikli olarak inceliyoruz. Erişimi en kısa sürede güvenle geri kazanabilmeniz için hesap yöneticimiz bugün sizinle doğrudan iletişime geçecek.";
    rows.push({ ...base, key: "urgent-locked", author: "Selim B.", rating: 1, text, review_at: reviewAt, received_at: iso(new Date(reviewAt).getTime() + 30_000),
      status: "draft", ...analysed(end, { sentiment: "Olumsuz", priority: "Kritik", topic: "Hesap erişimi ve iade", topics: ["Hesap erişimi", "Abonelik ve iade"], confidence: 88,
        risk_level: "high", risk_category: "İade / taahhüt talebi", risk_reason: "İşletme sahibinin işlem yapması gerekiyor (REFUND_PROMISE): sahibine alarm" }),
      draft, draft_confidence: 88, draft_at: end, draft_history: [{ at: end, source: "ai", text: draft, by: "Yorum hattı", note: "Onay gerekli · güven %88" }],
      pipeline_status: "done", pipeline_note: `Taslak hazır · onay gerekli: ${reasons.join(" · ")}`, pipeline_step_at: end, pipeline_attempts: 1, pipeline_log: log, queued_at: iso(new Date(reviewAt).getTime() + 32_000),
      decision_outcome: "DRAFT_ONLY", decision_reasons: ["E11_HOLD_ALERT", "R_REFUND_PROMISE"], decision_urgent: 1, review_hash: reviewFingerprint(text, 1) });
  }
  return rows;
}

/* ------------------------------------------------------------------ İçgörü çalıştırması */

/** InsightPayload (lib/reviews/server.ts) biçiminde; kanıtlar Luna'nın mevcut gerçek yorumlarından okunur. */
function buildInsight(db) {
  const evidenceRows = new Map(db.prepare(`SELECT id, author, text, branch FROM reviews WHERE org_id = ? AND (external_id IS NULL OR external_id NOT LIKE '${EXTERNAL_PREFIX}%')`).all(ORG_ID).map((row) => [row.id, row]));
  const evidence = (ids) => ids.map((id) => evidenceRows.get(id)).filter(Boolean).slice(0, 3).map((row) => ({ reviewId: row.id, name: row.author, quote: row.text.slice(0, 220), branch: row.branch }));
  const since = iso(NOW - 30 * 86_400_000);
  const reviewCount = db.prepare("SELECT COUNT(*) AS n FROM reviews WHERE org_id = ? AND review_at >= ? AND status != 'archived'").get(ORG_ID, since).n;
  const insights = [
    { title: "Destek dönüş süresi ve abonelik/iade süreçleri olumsuz yorumların ana kaynağı", category: "Hizmet",
      why: "1–2 yıldızlı yorumların çoğu ürünün kendisinden değil; abonelik iptali, hesap erişimi ve ücret iadesi taleplerine geç veya belirsiz dönüş yapılmasından kaynaklanıyor. Aynı müşteriler kullanım kolaylığını olumlu anıyor.",
      suggestion: "Abonelik, fatura ve iade talepleri için ayrı bir destek kuyruğu açın; ilk yanıt süresini 4 iş saatiyle sınırlayın ve talebin hangi aşamada olduğunu müşteriye otomatik e-postayla bildirin.",
      impact: 86, confidence: 84, evidence: evidence([3160, 3715, 3163]) },
    { title: "Yoğun saatlerde rapor yükleme yavaşlığı memnun müşterilerde bile tekrar eden şikâyet", category: "Ürün",
      why: "4 yıldızlı yorumlarda arayüz ve raporlama övülürken, raporların yoğun saatlerde geç yüklendiği neredeyse aynı ifadelerle tekrar ediliyor; puanı 5'ten 4'e düşüren ortak etken bu.",
      suggestion: "Rapor sorgularını 09:00–11:00 yoğunluğu için önbelleğe alın ve büyük raporları arka planda hazırlayıp hazır olduğunda bildirim gönderin; yükleme süresini ürün panosunda haftalık izleyin.",
      impact: 72, confidence: 81, evidence: evidence([3156, 3713, 2681]) },
    { title: "Kurulum ve ilk destek deneyimi en güçlü olumlu sürücü", category: "Hizmet",
      why: "5 yıldızlı yorumların büyük kısmı kurulumun beklenenden kolay geçtiğini ve ekibin sorulara hızlı yanıt verdiğini vurguluyor; yerel (Çanakkale) destek ayrıca değer görüyor.",
      suggestion: "Kurulum sürecindeki bu deneyimi standartlaştırın: kurulum sonrası 7. günde kısa bir kontrol görüşmesi planlayın ve memnun müşterilerden Google yorumu isteyin.",
      impact: 64, confidence: 88, evidence: evidence([3155, 3712, 2680]) },
    { title: "Başlangıç dokümantasyonu ve Türkçe örnek eksikliği öğrenme süresini uzatıyor", category: "Ürün",
      why: "3 yıldızlı yorumların ortak noktası ürünün temel ihtiyaçları karşılaması ama bazı özelliklerin ve ayarların dokümandan öğrenilememesi; Türkçe örnek talebi açıkça dile getiriliyor.",
      suggestion: "En çok destek talebi gelen 10 ayar için adım adım Türkçe rehber ve kısa ekran videoları hazırlayın; uygulama içi yardım bağlantılarını bu rehberlere yönlendirin.",
      impact: 58, confidence: 79, evidence: evidence([3158, 2683, 3716]) },
    { title: "Entegrasyon ve otomasyon desteği uzun vadeli bağlılık yaratıyor", category: "Operasyon",
      why: "Entegrasyon ve otomasyon kurulumunda destek alan müşteriler manuel işlerin belirgin azaldığını ve iş akışlarının düzenlendiğini anlatıyor; bu yorumlar yenileme eğilimini güçlü gösteriyor.",
      suggestion: "Entegrasyon desteğini satış görüşmelerinde öne çıkarın; tamamlanan her entegrasyondan sonra kazanılan zamanı ölçen kısa bir başarı özeti paylaşın.",
      impact: 51, confidence: 76, evidence: evidence([3157, 2682, 3159]) },
  ].map((item, index) => ({ id: `ins-${index + 1}`, ...item }));
  const suggestions = [
    { title: "Fatura ve iade talepleri için ayrı destek kuyruğu", detail: "Abonelik iptali, hesap erişimi ve iade taleplerini etiketleyip ayrı kuyruğa alın; 4 iş saati ilk yanıt hedefi koyun ve haftalık raporlayın.", owner: "Müşteri destek yöneticisi", scope: "Tüm şubeler", impact: "Yüksek", effort: "1 hafta", sources: 9 },
    { title: "Yoğun saat rapor performansı iyileştirmesi", detail: "Sık kullanılan raporları önbelleğe alın, büyük raporları arka planda üretip bildirimle teslim edin.", owner: "Ürün ekibi", scope: "Tüm şubeler", impact: "Yüksek", effort: "2–3 hafta", sources: 7 },
    { title: "Türkçe başlangıç rehberi ve ekran videoları", detail: "En çok sorulan ayarlar (yetkilendirme, entegrasyon, raporlar) için adım adım Türkçe rehber ve 2 dakikalık videolar.", owner: "Müşteri başarı", scope: "Merkez", impact: "Orta", effort: "2 hafta", sources: 6 },
    { title: "Kurulum sonrası 7. gün kontrol görüşmesi", detail: "Yeni müşterilerle kısa bir kontrol görüşmesi yapın; memnun müşterilerden Google yorumu isteyin.", owner: "Satış ve müşteri başarı", scope: "Merkez", impact: "Orta", effort: "Sürekli · düşük", sources: 8 },
  ].map((item, index) => ({ id: `sug-${index + 1}`, ...item }));
  const actions = [
    { title: "Açık iade ve hesap erişimi taleplerini bugün kapatın", detail: "Bekleyen iade ve erişim taleplerini tek tek arayıp durumlarını netleştirin; yanıt bekleyen yorumlara kişisel dönüş yapın." },
    { title: "Rapor yükleme süresini ölçmeye başlayın", detail: "Yoğun saatlerdeki ortalama rapor yükleme süresini panoya ekleyin ve hedef süreyi belirleyin." },
    { title: "Memnun müşterilerden yorum isteyin", detail: "Kurulumu son 30 günde tamamlanan müşterilere kısa bir teşekkür ve Google yorum bağlantısı gönderin." },
  ];
  const seoKeywords = [
    { keyword: "kurulum", intent: "Ürün değerlendirme", mentions: 0 },
    { keyword: "destek ekibi", intent: "Hizmet kalitesi", mentions: 0 },
    { keyword: "raporlama", intent: "Özellik araştırması", mentions: 0 },
    { keyword: "entegrasyon", intent: "Özellik araştırması", mentions: 0 },
    { keyword: "Çanakkale", intent: "Yerel arama", mentions: 0 },
    { keyword: "eğitim", intent: "Satın alma sonrası", mentions: 0 },
  ].map((item) => ({ ...item, mentions: [...evidenceRows.values()].filter((row) => row.text.toLocaleLowerCase("tr-TR").includes(item.keyword.toLocaleLowerCase("tr-TR"))).length }));
  return {
    headline: "Ürün beğeniliyor; puanı düşüren asıl etken destek dönüş süresi ve abonelik/iade süreçleri.",
    summary: `Son 30 günde ${reviewCount} yorumda kurulum kolaylığı, ilgili destek ekibi ve entegrasyon yardımı öne çıkıyor. Olumsuz yorumlar ise ürünün kendisinden çok abonelik iptali, hesap erişimi ve iade taleplerine geç dönüş yapılmasında yoğunlaşıyor; yoğun saatlerdeki rapor yavaşlığı da 4 yıldızlı yorumlarda tekrar ediyor.`,
    period: "30", branch: "all", reviewCount, insights, suggestions, actions, seoKeywords,
  };
}

/* ------------------------------------------------------------------ Çalıştır */

const dbPath = findDb();
const db = new DatabaseSync(dbPath);
db.exec("PRAGMA busy_timeout = 5000");
const org = db.prepare("SELECT id, name, plan, queue_lock_until FROM organizations WHERE id = ?").get(ORG_ID);
if (!org) throw new Error(`${ORG_ID} bulunamadı.`);

db.exec("BEGIN IMMEDIATE");
try {
  const removedReviews = db.prepare(`DELETE FROM reviews WHERE org_id = ? AND external_id LIKE '${EXTERNAL_PREFIX}%'`).run(ORG_ID).changes;
  const removedInsights = db.prepare(`DELETE FROM ai_insights WHERE org_id = ? AND id LIKE '${INSIGHT_PREFIX}%'`).run(ORG_ID).changes;
  // Demo kilidi (normal 5 dk'lık işleyici kilidinden uzun olan) bırakılır; çalışan gerçek işleyicinin kilidine dokunulmaz.
  const released = db.prepare("UPDATE organizations SET queue_lock_until = NULL WHERE id = ? AND queue_lock_until > ?").run(ORG_ID, iso(NOW + NORMAL_LOCK_MS + 60_000)).changes;
  console.log(`Temizlendi: ${removedReviews} demo yorum, ${removedInsights} demo içgörü${released ? ", demo kuyruk kilidi bırakıldı" : ""}.`);

  if (!cleanupOnly) {
    const insert = db.prepare(`INSERT INTO reviews (org_id, platform, external_id, branch, author, rating, text, language, review_at, received_at, status, sentiment, priority, topic, topics, keywords,
      risk_level, risk_category, risk_reason, confidence, analysis_model, analyzed_at, draft, draft_confidence, draft_model, draft_at, reply, reply_source, replied_at, replied_by, archive_reason,
      is_test, ai_error, pipeline_status, pipeline_note, pipeline_step_at, pipeline_attempts, pipeline_log, queued_at, quality_score, draft_history, user_feedback,
      decision_outcome, decision_reasons, decision_urgent, decision_id, review_hash, publish_at, imported)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, NULL, NULL, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, NULL, ?, ?, ?)`);
    const inserted = [];
    for (const row of buildReviews()) {
      const result = insert.run(ORG_ID, row.platform, `${EXTERNAL_PREFIX}${row.key}`, row.branch, row.author, row.rating, row.text, row.language, row.review_at, row.received_at, row.status,
        row.sentiment, row.priority, row.topic, JSON.stringify(row.topics), JSON.stringify(row.keywords), row.risk_level, row.risk_category, row.risk_reason, row.confidence, row.analysis_model, row.analyzed_at,
        row.draft, row.draft_confidence, row.draft_model, row.draft_at, row.is_test, row.ai_error, row.pipeline_status, row.pipeline_note, row.pipeline_step_at, row.pipeline_attempts,
        JSON.stringify(row.pipeline_log), row.queued_at, row.quality_score, JSON.stringify(row.draft_history), row.decision_outcome, JSON.stringify(row.decision_reasons), row.decision_urgent,
        row.review_hash, row.publish_at, row.imported);
      inserted.push({ id: Number(result.lastInsertRowid), key: row.key, status: row.status, pipeline: row.pipeline_status, outcome: row.decision_outcome ?? "-", urgent: Boolean(row.decision_urgent) });
    }
    const payload = buildInsight(db);
    const insightId = `${INSIGHT_PREFIX}${hex(6)}`;
    db.prepare("INSERT INTO ai_insights (id, org_id, period, payload, model, created_at) VALUES (?, ?, ?, ?, ?, ?)").run(insightId, ORG_ID, "30:all", JSON.stringify(payload), INSIGHT_MODEL, ago(95));
    if (withQueued) db.prepare("UPDATE organizations SET queue_lock_until = ? WHERE id = ?").run(ahead(lockHours * 60), ORG_ID);
    console.table(inserted);
    console.log(`İçgörü: ${insightId} · ${payload.insights.length} içgörü (${payload.insights.reduce((sum, item) => sum + item.evidence.length, 0)} kanıt), ${payload.suggestions.length} öneri, ${payload.actions.length} aksiyon, ${payload.seoKeywords.length} SEO kelimesi · ${payload.reviewCount} yorum`);
    if (withQueued) console.log(`Kuyruk kilidi: ${org.name} işleyicisi ${lockHours} sa boyunca çalışmaz (sırada yorum sabit kalır; taslak isteği ve otomatik yayın da bekler). Bırakmak için: node scripts/seed-luna-demo.mjs --cleanup  veya  --no-queued`);
    else console.log(`Otomatik yayın ${publishMinutes} dk sonra yerel işleyici tarafından yayımlanır (yalnız veritabanı; AI çağrısı yok).`);
  }
  db.exec("COMMIT");
} catch (error) {
  db.exec("ROLLBACK");
  throw error;
} finally {
  db.close();
}
console.log(`Veritabanı: ${dbPath}`);
