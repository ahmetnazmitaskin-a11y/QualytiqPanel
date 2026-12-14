import { reviewQueueSummary } from "@/lib/demo/workspace-demo";
export type WorkspaceMenuKey =
  | "overview"
  | "reviews"
  | "ai"
  | "analytics"
  | "reports"
  | "branches"
  | "team"
  | "integration"
  | "billing"
  | "settings"
  | "audit";

export type WorkspaceView = {
  id: string;
  label: string;
  path: string;
  description: string;
  features: readonly string[];
  owner: string;
  package: string;
  source: string;
  status?: "Aktif" | "Planlanan" | "Enterprise";
  /** Menüde gösterilmez; adres çalışır (ör. başka sayfadan bağlantıyla açılan alt sayfa). */
  hideInSidebar?: boolean;
};

export type WorkspaceMenu = {
  key: WorkspaceMenuKey;
  label: string;
  path: string;
  description: string;
  icon: "overview" | "reviews" | "ai" | "analytics" | "reports" | "branches" | "team" | "integration" | "billing" | "settings" | "audit";
  count?: number;
  showViewsInSidebar?: boolean;
  views: readonly WorkspaceView[];
};

export const workspaceMenus: readonly WorkspaceMenu[] = [
  {
    key: "overview",
    label: "Ana sayfa",
    path: "/dashboard",
    description: "İtibar operasyonunun güncel durumunu ve önceliklerini tek bakışta izleyin.",
    icon: "overview",
    views: [
      { id: "summary", label: "Genel bakış", path: "/dashboard", description: "Puan, yorum, yanıt ve risk göstergelerinin ortak özeti.", features: ["Ortalama ve platform puanları", "Yeni ve bekleyen yorumlar", "AI ve manuel yanıt oranları", "Riskli yorumlara hızlı geçiş"], owner: "Tüm roller", package: "Tüm paketler", source: "Yorum ve AI servisleri" },
    ],
  },
  {
    key: "reviews",
    label: "Yorumlar",
    path: "/dashboard/reviews",
    description: "Tüm platform yorumlarını tek iş kuyruğunda yönetin.",
    icon: "reviews",
    count: reviewQueueSummary.awaiting,
    showViewsInSidebar: false,
    views: [
      { id: "all", label: "Tüm yorumlar", path: "/dashboard/reviews", description: "Kaynaklardan gelen tüm yorumların merkezi havuzu.", features: ["Platform, puan, tarih ve şube bilgisi", "Dil, duygu, risk ve güven analizi", "Yanıt ve senkronizasyon durumu", "Metin ve anahtar kelime araması"], owner: "Tüm roller", package: "Tüm paketler", source: "Bağlı yorum kaynakları" },
      { id: "pending", label: "Yanıt bekleyenler", path: "/dashboard/reviews/pending", description: "Henüz yanıtlanmamış yorumları yaş ve önceliğe göre yönetin.", features: ["Bekleme süresi sıralaması", "Öncelik ve şube filtreleri", "Manuel yanıt oluşturma", "AI yanıt kuyruğuna alma"], owner: "Yanıtlama izni", package: "Tüm paketler", source: "Yorum servisi" },
      { id: "manual-review", label: "İncelenecekler", path: "/dashboard/reviews/manual-review", description: "Düşük güvenli veya politika kontrolü isteyen yorumları inceleyin.", features: ["Güven skoru açıklaması", "Risk gerekçesi", "Kullanıcıya atama", "İnceleme sonucunu kaydetme"], owner: "Yetkili roller", package: "AI Risk açık paketler", source: "Risk ve Quality Engine" },
      { id: "answered", label: "Yanıtlananlar", path: "/dashboard/reviews/answered", description: "Yayınlanan manuel ve AI destekli yanıtları denetleyin.", features: ["Yanıt türü ve yayın zamanı", "Yanıtı oluşturan kullanıcı", "Platform yayın durumu", "İşlem geçmişi"], owner: "Görüntüleme izni", package: "Tüm paketler", source: "Yorum ve yayın servisleri" },
      { id: "archive", label: "Arşiv", path: "/dashboard/reviews/archive", description: "Arşivlenen yorumları ve geri alma işlemlerini yönetin.", features: ["Arşiv nedeni", "Arşivleyen kullanıcı", "Tarih ve kapsam filtresi", "Arşivden geri çıkarma"], owner: "Yetkili roller", package: "Tüm paketler", source: "Yorum servisi" },
    ],
  },
  {
    key: "ai",
    label: "AI Merkezi",
    path: "/dashboard/ai",
    description: "Qualytiq AI modüllerini, çıktıları ve insan onayını yönetin.",
    icon: "ai",
    views: [
      { id: "replies", label: "AI Yanıtlar", path: "/dashboard/ai", description: "Yorum yanıtlarını üretin, düzenleyin ve insan onayıyla yayınlayın.", features: ["Yanıt önerisi üretme", "Yeniden oluşturma ve düzenleme", "Marka tonu ve bağlam kullanımı", "İnsan onayı ve yayın"], owner: "AI yanıtlama izni", package: "AI hakkı olan paketler", source: "AI Reply" },
      { id: "insights", label: "AI İçgörüler", path: "/dashboard/ai/insights", description: "Özet, içgörü, öneri ve trendleri tek akışta inceleyin.", features: ["Yönetici özeti", "Neden–kanıt–öneri içgörüleri", "Öneri kararları", "Puan ve konu trendleri"], owner: "Görüntüleme izni", package: "Ücretli paketler", source: "AI Summary · Insights · Trend · Suggestions" },
      { id: "risks", label: "Risk & Kalite", path: "/dashboard/ai/risks", description: "Risk sinyallerini, AI güven skorlarını ve kalite kontrollerini izleyin.", features: ["Risk kuyruğu", "Güven dağılımı", "Kalite kontrolleri", "Öğrenilen örüntüler"], owner: "Risk görüntüleme izni", package: "Ücretli paketler", source: "AI Risk · Quality · Confidence" },
    ],
  },
  {
    key: "analytics",
    label: "Analizler",
    path: "/dashboard/analytics",
    description: "Puan, duygu, yanıt, risk ve konu performansını dönemsel inceleyin.",
    icon: "analytics",
    views: [
      { id: "overview", label: "Analiz özeti", path: "/dashboard/analytics", description: "Temel itibar ve operasyon göstergelerinin birleşik analizi.", features: ["Puan ve hacim trendi", "Duygu dağılımı", "Yanıt oranı ve süresi", "Risk ve konu özeti"], owner: "Görüntüleme izni", package: "Starter ve üzeri", source: "Analitik servisi" },
      { id: "platforms", label: "Platformlar", path: "/dashboard/analytics/platforms", description: "Bağlı yorum platformlarının performansını karşılaştırın.", features: ["Platform puanı", "Yorum hacmi", "Yanıt oranı", "Duygu ve konu farkları"], owner: "Görüntüleme izni", package: "Pakete göre", source: "Bağlı platformlar" },
      { id: "branches", label: "Şube analizi", path: "/dashboard/analytics/branches", hideInSidebar: true, description: "Şubeleri performans, yanıt ve risk göstergeleriyle karşılaştırın.", features: ["Puan ve hacim karşılaştırması", "Yanıt süresi", "Memnuniyet", "Risk yoğunluğu"], owner: "Şube görüntüleme izni", package: "Çok şubeli paketler", source: "Şube ve analitik servisi" },
      { id: "competitors", label: "Rakip analizi", path: "/dashboard/analytics/competitors", description: "Google'daki rakiplerinizle puan, yorum sayısı ve yorum hızını karşılaştırın; yapay zekâ her hafta öneri hazırlar.", features: ["Google puanı ve toplam yorum", "Yeni yorum hızı", "Haftalık yapay zekâ önerileri", "Google'da arayıp tek tıkla ekleme"], owner: "Görüntüleme izni", package: "Pro ve üzeri", source: "Google Places API" },
      { id: "topics", label: "Konu & duygu", path: "/dashboard/analytics/topics", hideInSidebar: true, description: "Müşteri konularını, anahtar kelimeleri ve duygu dağılımını inceleyin.", features: ["Konu dağılımı", "Duygu kırılımı", "Yükselen şikâyetler", "İlgili yorum listesi"], owner: "Görüntüleme izni", package: "Pakete göre", source: "Duygu ve konu analizi" },
    ],
  },
  {
    key: "reports",
    label: "Raporlar",
    path: "/dashboard/reports",
    description: "Yönetim ve şube ekipleri için itibar raporları oluşturun.",
    icon: "reports",
    views: [
      { id: "create", label: "Rapor oluştur", path: "/dashboard/reports", description: "Marka, şube veya özel rapor türünü, dönemi ve kapsamı seçip PDF raporu hazırlayın.", features: ["Marka, şube ve özel rapor", "Bugün, dün, 7/30 gün ve özel tarih", "A4 PDF önizleme", "Yönetici özeti ve KPI'lar"], owner: "Rapor oluşturma izni", package: "Starter ve üzeri", source: "Rapor ve analitik servisi" },
      { id: "archive", label: "Rapor arşivi", path: "/dashboard/reports/archive", description: "Üretilen raporları bulun ve indirin; yorum verisini CSV veya Excel olarak dışa aktarın.", features: ["Rapor geçmişi", "Tür filtreleri", "PDF indirme", "CSV ve Excel dışa aktarım"], owner: "Rapor görüntüleme izni", package: "Pakete göre", source: "Rapor servisi" },
    ],
  },
  {
    key: "branches",
    label: "Şubeler",
    path: "/dashboard/branches",
    description: "Organizasyon, işletme, bölge ve şube yapısını yönetin.",
    icon: "branches",
    views: [
      { id: "all", label: "Şubeler", path: "/dashboard/branches", description: "Şubelerin konum, puan, hacim, risk ve entegrasyon durumunu görüntüleyin.", features: ["Organizasyon > işletme > şube hiyerarşisi", "Şube performans kartları", "Şube ekleme ve düzenleme", "Durum ve etiket yönetimi"], owner: "Owner/Admin", package: "Çok şubeli paketler", source: "Organizasyon modeli" },
      { id: "compare", label: "Şube karşılaştırma", path: "/dashboard/branches/compare", description: "Şubeleri ortak performans göstergeleriyle yan yana karşılaştırın.", features: ["Puan ve hacim", "Yanıt oranı ve süresi", "Memnuniyet", "Risk yoğunluğu"], owner: "Şube görüntüleme izni", package: "Çok şubeli paketler", source: "Şube analitiği" },
      { id: "assignments", label: "Kullanıcı atamaları", path: "/dashboard/branches/assignments", hideInSidebar: true, description: "Kullanıcıların şube ve bölge erişim kapsamını yönetin.", features: ["Şube yöneticisi atama", "Bölge kapsamı", "Rol ve yetki doğrulama", "Atama geçmişi"], owner: "Owner/Admin", package: "Growth ve üzeri", source: "RBAC" },
      { id: "connections", label: "Şube bağlantıları", path: "/dashboard/branches/connections", hideInSidebar: true, description: "Şubelerin platform bağlantılarını ve rapor kapsamını kontrol edin.", features: ["Bağlı platformlar", "Konum eşleşmesi", "Senkronizasyon sağlığı", "Şube rapor kapsamı"], owner: "Owner/Admin", package: "Çok şubeli paketler", source: "Entegrasyon servisi" },
    ],
  },
  {
    key: "team",
    label: "Ekip & Roller",
    path: "/dashboard/team",
    description: "Kullanıcıları, davetleri, rolleri ve erişim kapsamlarını yönetin.",
    icon: "team",
    views: [
      { id: "users", label: "Ekip & Roller", path: "/dashboard/team", description: "Kullanıcıları, rollerini, kapsamlarını ve rol izinlerini tek yerden yönetin.", features: ["Kullanıcı daveti ve erişim yönetimi", "Şube kapsamı ve rol atama", "Rol başına düzenlenebilir izinler", "Bekleyen davetler"], owner: "Owner/Admin", package: "Growth ve üzeri", source: "Kimlik servisi" },
      { id: "invitations", label: "Davetler", path: "/dashboard/team/invitations", hideInSidebar: true, description: "Organizasyona özel ve süreli kullanıcı davetlerini yönetin.", features: ["E-posta ile davet", "Rol ve kapsam seçimi", "Davet durumu ve süresi", "Yeniden gönderme"], owner: "Owner/Admin", package: "Growth ve üzeri", source: "Kimlik ve e-posta servisi" },
      { id: "roles", label: "Roller & İzinler", path: "/dashboard/team/roles", hideInSidebar: true, description: "Hazır rolleri ve her rolün izinlerini yönetin.", features: ["Sahip, Yönetici, Müdür ve İzleyici", "Düzenlenebilir izinler", "Rol açıklamaları", "Rol kullanan kullanıcılar"], owner: "Owner/Admin", package: "Growth ve üzeri", source: "RBAC" },
      { id: "permissions", label: "İzinler", path: "/dashboard/team/permissions", hideInSidebar: true, description: "Modül ve işlem bazındaki ayrıntılı izinleri kontrol edin.", features: ["Görüntüleme izinleri", "Yanıtlama ve yayın izinleri", "Rapor ve dışa aktarma izinleri", "Yönetim izinleri"], owner: "Owner", package: "Growth ve üzeri", source: "RBAC", status: "Aktif" },
    ],
  },
  {
    key: "integration",
    label: "Entegrasyonlar",
    path: "/dashboard/integration",
    description: "Yorum kaynaklarını, senkronizasyonu ve teknik bağlantıları yönetin.",
    icon: "integration",
    views: [
      { id: "catalog", label: "Entegrasyonlar", path: "/dashboard/integration", description: "Bağlı, kullanılabilir ve planlanan servisleri tek katalogda görün.", features: ["Bağlantı durumu", "Bağlı hesap ve yetkiler", "Son senkronizasyon", "Hata ve müdahale durumu"], owner: "Tümü görür; Owner/Admin yönetir", package: "Tüm paketler", source: "Entegrasyon servisi" },
      { id: "logs", label: "Kayıtlar", path: "/dashboard/integration/logs", hideInSidebar: true, description: "Senkronizasyon, yanıt yayını, webhook ve API olaylarını ayrıntısıyla izleyin.", features: ["Senkronizasyon geçmişi", "Hata ve uyarı kayıtları", "İstek no, HTTP durumu ve süre", "Webhook teslimleri"], owner: "Owner/Admin", package: "Tüm paketler", source: "Entegrasyon ve sistem kayıtları" },
    ],
  },
  {
    key: "billing",
    label: "Abonelik & Faturalandırma",
    path: "/dashboard/billing",
    description: "Planı, kullanımı, ödemeleri ve abonelik yaşam döngüsünü yönetin.",
    icon: "billing",
    views: [
      { id: "plan", label: "Abonelik & Faturalandırma", path: "/dashboard/billing", description: "Aktif planı, yenilemeyi ve paket avantajlarını görün; ödeme süresini, otomatik yenilemeyi ve iptali yönetin.", features: ["Plan ve abonelik durumu", "Başlangıç ve yenileme tarihi", "Ödeme süresi, yenileme ve iptal", "Abonelik değişiklik geçmişi"], owner: "Owner / Billing izni", package: "Tüm paketler", source: "Abonelik servisi" },
      { id: "usage", label: "Kullanım & limitler", path: "/dashboard/billing/usage", description: "AI, işletme, şube, kullanıcı, API ve modül kullanımını izleyin.", features: ["Ayrı kullanım sayaçları", "Limit yaklaşımı uyarısı", "Limit doluluk durumu", "Yükseltme önerisi"], owner: "Owner / Billing izni", package: "Tüm paketler", source: "Kullanım servisi" },
      { id: "plans", label: "Planlar", path: "/dashboard/billing/plans", description: "Paketleri karşılaştırın; yükseltme ve düşürme buradan yapılır.", features: ["Free Trial, Starter, Growth, Pro ve Enterprise", "Özellik ve limit karşılaştırması", "Aylık fiyat farkı", "Uygun plan önerisi"], owner: "Owner / Billing izni", package: "Tüm paketler", source: "Paket kataloğu" },
      { id: "wallet", label: "Cüzdan", path: "/dashboard/billing/wallet", description: "Cüzdanınıza yükleme yapın, hediye kredi kazanın, davetlerinizi izleyin ve paket ya da ek satın alımları cüzdanla ödeyin.", features: ["20, 50, 100 ve 200 $ yükleme", "Üstüne %5–%15 hediye kredi", "Davet: 1 $ + 1 $, paket alımında 10 $", "Hareket geçmişi ve Davetlerim"], owner: "Owner / Billing izni", package: "Tüm paketler", source: "Cüzdan servisi" },
      { id: "payment-method", label: "Ödeme yöntemi", path: "/dashboard/billing/payment-method", hideInSidebar: true, description: "Abonelikte kullanılan ödeme yöntemini yönetin.", features: ["Kayıtlı yöntem", "Yöntem ekleme/değiştirme", "Ek doğrulama durumu", "Başarısız ödeme uyarısı"], owner: "Owner / Billing izni", package: "Ücretli paketler", source: "Ödeme sağlayıcısı" },
      { id: "invoices", label: "Faturalar ve ödeme", path: "/dashboard/billing/invoices", description: "Fatura bilgilerinizi, faturaları ve ödeme geçmişini tek yerde yönetin.", features: ["Fatura bilgileri", "Fatura listesi", "Ödeme denemeleri ve sonuçları", "Fatura indirme", "Fatura saklama bilgisi"], owner: "Owner / Billing izni", package: "Ücretli paketler", source: "Fatura servisi" },
      { id: "enterprise", label: "Enterprise sözleşmesi", path: "/dashboard/billing/enterprise", hideInSidebar: true, description: "Kurumsal lisans, süre, fiyat ve destek koşullarını görün.", features: ["Sözleşme süresi", "Lisans ve özel limitler", "Özel fiyat", "Destek ve SLA"], owner: "Enterprise yetkili", package: "Enterprise", source: "Sözleşme sistemi", status: "Enterprise" },
    ],
  },
  {
    key: "settings",
    label: "Şirket ayarları",
    path: "/dashboard/settings",
    description: "İşletme, marka, AI, yerelleştirme, güvenlik ve veri tercihlerini yönetin.",
    icon: "settings",
    views: [
      { id: "business", label: "Şirket ayarları", path: "/dashboard/settings", description: "İşletme profili, marka tonu, AI kuralları ve ekip genelindeki güvenlik tercihleri. Kişisel ayarlarınız Hesabım’dadır.", features: ["Ad, logo, açıklama ve kategori", "İletişim ve web sitesi", "Adres ve çalışma saatleri", "Organizasyon varsayılanları"], owner: "Owner/Admin", package: "Tüm paketler", source: "Organizasyon modeli" },
    ],
  },
  {
    key: "audit",
    label: "Denetim kayıtları",
    path: "/dashboard/audit",
    description: "Kritik kullanıcı, AI, yayın, entegrasyon ve güvenlik işlemlerini denetleyin.",
    icon: "audit",
    views: [
      { id: "activity", label: "Denetim kayıtları", path: "/dashboard/audit", description: "Kim, ne zaman, hangi kapsamda ve ne sonuçla işlem yaptı görün; yanıt, kullanıcı, entegrasyon ve güvenlik olaylarını sekmeyle süzün.", features: ["Kullanıcı ve zaman", "İşlem ve hedef kayıt", "Önce/sonra değeri", "Sonuç ve hata bilgisi"], owner: "Denetim izni", package: "Enterprise ayrıntılı", source: "Değiştirilemez audit log", status: "Enterprise" },
      { id: "responses", label: "Yanıt işlemleri", path: "/dashboard/audit/responses", hideInSidebar: true, description: "Yanıt üretme, düzenleme, onay ve yayın olaylarını denetleyin.", features: ["AI veya manuel üretim", "Düzenleyen ve onaylayan", "Yayın sonucu", "Sürüm geçmişi"], owner: "Denetim izni", package: "Pakete göre; ayrıntı Enterprise", source: "Yorum ve AI kayıtları" },
      { id: "users", label: "Kullanıcı işlemleri", path: "/dashboard/audit/users", hideInSidebar: true, description: "Davet, rol, izin, kapsam ve hesap durumu değişikliklerini izleyin.", features: ["Davet olayları", "Rol ve izin değişiklikleri", "Şube kapsamı değişiklikleri", "Askıya alma ve erişim sonlandırma"], owner: "Owner/Admin", package: "Enterprise ayrıntılı", source: "Kimlik ve RBAC kayıtları", status: "Enterprise" },
      { id: "integrations", label: "Entegrasyon işlemleri", path: "/dashboard/audit/integrations", hideInSidebar: true, description: "Bağlama, yetkilendirme, kaldırma ve senkronizasyon işlemlerini izleyin.", features: ["OAuth bağlantı olayları", "Yetki değişiklikleri", "Bağlantı kaldırma", "Senkronizasyon sonuçları"], owner: "Owner/Admin", package: "Enterprise ayrıntılı", source: "Entegrasyon kayıtları", status: "Enterprise" },
      { id: "security", label: "Güvenlik olayları", path: "/dashboard/audit/security", hideInSidebar: true, description: "Oturum, cihaz, 2FA, API ve kritik erişim olaylarını denetleyin.", features: ["Oturum açma olayları", "Cihaz ve oturum değişiklikleri", "2FA değişiklikleri", "API erişim olayları"], owner: "Owner/Admin / güvenlik yetkilisi", package: "Enterprise ayrıntılı", source: "Güvenlik kayıtları", status: "Enterprise" },
    ],
  },
] as const;

export const workspaceMenuGroups: readonly { label: string; keys: readonly WorkspaceMenuKey[] }[] = [
  { label: "İtibar operasyonu", keys: ["overview", "reviews", "ai", "analytics", "reports"] },
  { label: "Organizasyon", keys: ["branches", "team", "integration"] },
  { label: "Yönetim", keys: ["billing", "settings", "audit"] },
] as const;

export function getWorkspaceMenu(key: WorkspaceMenuKey) {
  return workspaceMenus.find((menu) => menu.key === key);
}

export function getWorkspaceView(menuKey: WorkspaceMenuKey, viewId?: string) {
  const menu = getWorkspaceMenu(menuKey);
  if (!menu) return undefined;
  if (!viewId) return menu.views[0];
  return menu.views.find((view) => view.id === viewId);
}

/* Birleştirilen görünümlerin eski adresleri yeni görünüme yönlenir; derin bağlantılar kırılmaz. */
export const workspaceViewAliases: Partial<Record<WorkspaceMenuKey, Record<string, string>>> = {
  ai: { summaries: "insights", trends: "insights", suggestions: "insights", seo: "insights", competitors: "insights", quality: "risks", memory: "risks" },
  // Raporlar 2 görünüm: marka/şube raporu "Rapor oluştur" içindeki türdür, dışa aktarımlar arşivin altındadır;
  // otomatik gönderim planları Şirket ayarları › Otomatik raporlar'dadır (mutlak hedef).
  reports: { brand: "create?type=brand", branches: "create?type=branch", exports: "archive#exports", scheduled: "/dashboard/settings?tab=reports" },
  // Ödeme geçmişi Faturalar'da, abonelik değişiklikleri Plan özeti'nde.
  billing: { payments: "invoices#payments", subscription: "plan#subscription" },
};

export function resolveWorkspaceAlias(segments: readonly string[]) {
  const [menuKey, viewId] = segments;
  const target = viewId ? workspaceViewAliases[menuKey as WorkspaceMenuKey]?.[viewId] : undefined;
  if (!target) return undefined;
  // "/" ile başlayan hedef başka bir menüdeki mutlak adrestir.
  if (target.startsWith("/")) return target;
  // Hedef "görünüm?sorgu" veya "görünüm#bölüm" olabilir (ör. rapor türü ya da sayfa içi bölüm).
  const [id, suffix = ""] = target.split(/(?=[?#])/);
  const path = getWorkspaceView(menuKey as WorkspaceMenuKey, id)?.path;
  return path ? path + suffix : undefined;
}

export function resolveWorkspaceRoute(segments: readonly string[]) {
  const [menuKey, viewId] = segments;
  const menu = workspaceMenus.find((candidate) => candidate.key === menuKey);
  if (!menu) return undefined;
  const view = getWorkspaceView(menu.key, viewId);
  if (!view) return undefined;
  return { menu, view };
}
