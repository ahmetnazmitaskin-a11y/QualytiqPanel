/*
 * Tanıtım sitesinin içeriği — tek kaynak. Bütün iddialar ürünün gerçek davranışından (DESIGN.md, lib/reviews/*,
 * documents/yanit-motoru/*) gelir; uydurma müşteri, logo veya istatistik yoktur. Ölçüm sonuçları lib/site/evidence.ts'tedir.
 */

/** `highlight`: menüde renkli kart (GradientCard “Otomatik yanıtlanmaz” arka planı) olarak çizilir. */
export type NavLink = { label: string; href: string; description?: string; highlight?: boolean };
/** Kart görseli: kodla çizilen soyut sahne (`app/components/site/art.tsx`) ya da fotoğraf. */
export type ArtKind = "ribbon" | "terrain" | "dots" | "rings" | "wave" | "bars" | "rules";
export type Story = { eyebrow: string; title: string; href: string; art?: ArtKind; image?: string };
export type NavGroup = { label: string; summary: string; links: NavLink[]; feature: Story };

/** Üst menü: her grup üstten açılan tam genişlik panelde; solda özet, ortada en çok dört bağlantı (2 × 2), sağda öne çıkan kart.
 *  2 × 2 ızgara bütün panellerin aynı yükseklikte, öne çıkan görselin de her panelde aynı boyutta (yatay) kalmasını sağlar.
 *  Çözümler'de Otel, Restoran, Kafe ve Tüm işletmeler bağlantıları, sağda Zincir ve franchise kartı (2026-12-05). */
export const NAV: NavGroup[] = [
  { label: "Ürün", summary: "Yorumları toplayan, anlayan ve markanızın sesiyle yanıtlayan tek panel.", links: [
    { label: "Qualytiq AI", href: "/qualytiq-ai", description: "Motor nasıl düşünür ve karar verir" },
    { label: "Özellikler", href: "/ozellikler", description: "Yorum kuyruğu, AI yanıtlar, risk ve ekip" },
    { label: "Analiz ve raporlar", href: "/analiz-ve-raporlar", description: "Puan, konu, şube ve rakip analizi" },
    { label: "Entegrasyonlar", href: "/entegrasyonlar", description: "Beş platform, tek yorum kuyruğu" },
  ], feature: { eyebrow: "Canlı deneme", title: "Bir yorum yazın, Qualytiq AI'ı iş başında izleyin", href: "/qualytiq-ai#dene", art: "ribbon" } },
  { label: "Güven", summary: "Yapay zekâ yardımcıdır; riskli yorumda karar her zaman insandadır.", links: [
    { label: "Güvenlik ve gizlilik", href: "/guvenlik", description: "İnsan onayı, risk kilidi, KVKK" },
    { label: "Yanıt standardı", href: "/yanit-standardi", description: "230 kural: ne yazar, ne asla yazmaz" },
    { label: "Sistem durumu", href: "/status", description: "Canlı hizmet durumu" },
    { label: "Yapay zekâ şeffaflığı", href: "/legal/yapay-zeka-seffaflik", description: "Hangi model, hangi veri, hangi sınır" },
  ], feature: { eyebrow: "Yanıt standardı", title: "230 kural: ne yazar, ne asla yazmaz", href: "/yanit-standardi", art: "dots" } },
  { label: "Çözümler", summary: "Her sektörün riski farklı; kuralları da ona göre.", links: [
    { label: "Otel", href: "/sektorler/otel", description: "Booking.com'dan Google'a" },
    { label: "Restoran", href: "/sektorler/restoran", description: "Yoğun saatlerde tek kuyruk" },
    { label: "Kafe", href: "/sektorler/kafe", description: "Kahve, tatlı ve ortam yorumları" },
    { label: "Tüm işletmeler", href: "/sektorler/tum-isletmeler", description: "50 işletme türü, 8 kategori", highlight: true },
  ], feature: { eyebrow: "Zincir ve franchise", title: "Her şube kendi kuyruğunda, yönetim tek panelde", href: "/sektorler/zincir", image: "/site/sectors/zincir-800.webp" } },
  { label: "Şirket", summary: "Kanıtsız iddia yok; nasıl çalıştığımızı açıkça anlatırız.", links: [
    { label: "Hakkımızda", href: "/hakkimizda", description: "Neden varız, nasıl çalışırız" },
    { label: "İletişim", href: "/iletisim", description: "Satış ve kurumsal görüşme" },
    { label: "Sık sorulanlar", href: "/sss", description: "Paket, veri ve kurulum" },
    { label: "Yardım merkezi", href: "/help", description: "Adım adım rehberler" },
  ], feature: { eyebrow: "Kurumsal", title: "Zincirler için özel roller, SLA ve teklif", href: "/iletisim?konu=enterprise", image: "/site/stories/kurumsal-800.webp" } },
];

/** Altbilgideki yasal metinler (lib/legal/documents.ts › slug). */
export const FOOTER_LEGAL: NavLink[] = [
  { label: "Kullanım koşulları", href: "/legal/kullanim-kosullari" },
  { label: "Gizlilik politikası", href: "/legal/gizlilik-politikasi" },
  { label: "KVKK aydınlatma metni", href: "/legal/kvkk-aydinlatma-metni" },
  { label: "Çerez politikası", href: "/legal/cerez-politikasi" },
  { label: "İptal, iade ve cayma", href: "/legal/iptal-iade-cayma" },
  { label: "Kabul edilebilir kullanım", href: "/legal/kabul-edilebilir-kullanim" },
  { label: "Yapay zekâ şeffaflığı", href: "/legal/yapay-zeka-seffaflik" },
  { label: "Alt işleyenler", href: "/legal/alt-isleyenler" },
  { label: "Veri sahibi başvurusu", href: "/legal/veri-sahibi-basvuru" },
  { label: "Künye ve iletişim", href: "/legal/kunye" },
  { label: "Erişilebilirlik", href: "/legal/erisilebilirlik" },
];

/* ----------------------------------------------------------------- Ana sayfa */

/** "Daha fazlasını keşfedin" rafı: kartlar sırayla bir fotoğraflı, bir panel önizlemeli dizilir; ilk ekranda sektör bölümündeki fotoğraflar tekrarlanmaz, motor bölümünü tekrar eden kart yoktur. */
export const STORIES: Story[] = [
  { eyebrow: "Kurumsal", title: "Zincirler için şube kapsamı, özel roller ve SLA", href: "/sektorler/zincir", image: "/site/stories/kurumsal.webp" },
  { eyebrow: "Yanıt standardı", title: "230 kural: ne yazar, ne asla yazmaz", href: "/yanit-standardi", art: "rules" },
  { eyebrow: "Restoran ve kafe", title: "Gıda güvenliği iddiası taşıyan yorum kilitlenir", href: "/sektorler/restoran", image: "/site/hero-restoran.webp" },
  { eyebrow: "Canlı deneme", title: "Bir yorum yazın, motoru iş başında izleyin", href: "/qualytiq-ai#dene", art: "terrain" },
  { eyebrow: "Otel ve konaklama", title: "Misafire kendi dilinde, platformun kuralıyla yanıt", href: "/sektorler/otel", image: "/site/sectors/otel.webp" },
  { eyebrow: "Güven", title: "Riskli yorum hiçbir modda otomatik çıkmaz", href: "/guvenlik", art: "dots" },
  { eyebrow: "Klinik ve sağlık", title: "Sağlık iddiasına yanıt onayınız olmadan çıkmaz", href: "/sektorler/klinik", image: "/site/sectors/klinik.webp" },
  { eyebrow: "Analiz", title: "Puanınız neden değişiyor, kanıt yorumlarıyla", href: "/analiz-ve-raporlar", art: "rings" },
  { eyebrow: "E-ticaret", title: "Kargo ve iade yorumlarına markanızın tonunda yanıt", href: "/sektorler/e-ticaret", image: "/site/sectors/e-ticaret.webp" },
  { eyebrow: "Entegrasyonlar", title: "Beş platform, tek bağlantı ekranı", href: "/entegrasyonlar", art: "wave" },
  { eyebrow: "Zincir ve franchise", title: "Bütün şubeleriniz tek panelde, her biri kendi kuyruğunda", href: "/sektorler/zincir", image: "/site/sectors/zincir.webp" },
  { eyebrow: "Raporlar", title: "Yönetime hazır A4 rapor, tek tıkla", href: "/analiz-ve-raporlar#rapor", art: "bars" },
];

/** Kaydırmalı "nasıl çalışır" anlatımı: dört adım, adım başına tek cümle. */
export const HOW_STEPS = [
  { id: "topla", title: "Toplar", body: "Beş platformdaki yorumlar geldiği anda tek kuyruğa girer." },
  { id: "anla", title: "Anlar", body: "Duygu, konu, dil ve risk her yorumda ayrı ayrı okunur." },
  { id: "yaz", title: "Yazar", body: "Yanıt markanızın tonu ve doğrulanmış bilgilerinizle yazılır." },
  { id: "onay", title: "Siz karar verirsiniz", body: "Onaylayın ya da düzenleyin; yayın sizin kararınız." },
] as const;

/** Sektör fotoğraf kartları (fotoğraflar: Unsplash lisansı, public/site/sectors). */
/** Sektör fotoğraflarının 12 × 16 px ön görüntüsü: fotoğraf yüklenene kadar kart koyu kutu yerine bulanık görüntü gösterir. */
export const SECTOR_BLUR: Record<string, string> = {
  "restoran": "data:image/webp;base64,UklGRnAAAABXRUJQVlA4IGQAAADwAQCdASoMABAAA4BaJYwCdADbHBgBiQAA/vkYbgvLQSpOybqg9EGfdTGyYrBrhMOANTMg7yVF+77QJjqvoeDtfGjSf6Zu+li8vDYKmq1BGN82+t9iMNHzgZ2oBOKkeqNUAAAA",
  "otel": "data:image/webp;base64,UklGRl4AAABXRUJQVlA4IFIAAAAQAgCdASoMABAAA4BaJZgCdACq/vUpc3ZwAPzWf1+rkgwDouB776h+f2dbXiYYRsrOpwV8jEC0nVdxeEeqYf8gvmu/02l4hFgBo9BprQcs4AAA",
  "klinik": "data:image/webp;base64,UklGRlgAAABXRUJQVlA4IEwAAAAwAgCdASoMABAAA4BaJZQCdMn8Bi1R81KkAAD+xD6ezDhYkiZ006rnnFz4bpx8kfrXJlGCCGNkjpAYV56Riau3i7qtFVAhDKdrLIAA",
  "e-ticaret": "data:image/webp;base64,UklGRkQAAABXRUJQVlA4IDgAAACwAQCdASoMABAAA4BaJagCdAEOgldAAP7TRtUsaiYPlk3S8GhW/qQyd8gfE9WBwWxXXVWmtr8AAA==",
  "zincir": "data:image/webp;base64,UklGRnoAAABXRUJQVlA4IG4AAACQAgCdASoMABAAA4BaJZgCdAYvXbL7f9IB+4/8AAD+0Pi35iT0rCrp+2yDVq5/U5ts8ksu8AwYL9f5LXEvzPSVSQf2e04MrQgDWwXtObfxrD77tFfxJV905PE2oEUgam9W2+pZrz4f0YZVcTxAAA=="
};

/** Sektör kartları dar (≤ 400 px) olduğu için 800 px kopyalar kullanılır (scripts/optimize-site-images.mjs). */
export const SECTOR_PHOTOS: Record<string, string> = {
  restoran: "/site/sectors/restoran-800.webp",
  otel: "/site/sectors/otel-800.webp",
  klinik: "/site/sectors/klinik-800.webp",
  "e-ticaret": "/site/sectors/e-ticaret-800.webp",
  zincir: "/site/sectors/zincir-800.webp",
};

export const FOOTER: { label: string; links: NavLink[] }[] = [
  { label: "Ürün", links: [{ label: "Qualytiq AI", href: "/qualytiq-ai" }, { label: "Canlı dene", href: "/qualytiq-ai#dene" }, { label: "Özellikler", href: "/ozellikler" }, { label: "Analiz ve raporlar", href: "/analiz-ve-raporlar" }, { label: "Entegrasyonlar", href: "/entegrasyonlar" }, { label: "Fiyatlandırma", href: "/fiyatlandirma" }] },
  { label: "Güven", links: [{ label: "Güvenlik ve gizlilik", href: "/guvenlik" }, { label: "Yanıt standardı", href: "/yanit-standardi" }, { label: "Sistem durumu", href: "/status" }, { label: "Yasal metinler", href: "/legal" }] },
  { label: "Çözümler", links: [{ label: "Otel", href: "/sektorler/otel" }, { label: "Restoran", href: "/sektorler/restoran" }, { label: "Kafe", href: "/sektorler/kafe" }, { label: "Klinik ve sağlık", href: "/sektorler/klinik" }, { label: "E-ticaret", href: "/sektorler/e-ticaret" }, { label: "Tüm işletmeler", href: "/sektorler/tum-isletmeler" }] },
  { label: "Şirket", links: [{ label: "Hakkımızda", href: "/hakkimizda" }, { label: "İletişim", href: "/iletisim" }, { label: "Sık sorulanlar", href: "/sss" }, { label: "Yardım merkezi", href: "/help" }, { label: "Giriş yap", href: "/giris" }] },
];

/* ---------------------------------------------------------------- Yanıt motoru */

export type EngineStep = { id: string; node: number; title: string; role: string; parallel?: string; body: string; why: string };

/** Motorun 8 adımı (documents/yanit-motoru/ENTEGRASYON.md › Akış). */
export const ENGINE_STEPS: EngineStep[] = [
  { id: "analist", node: 1, title: "Yorumu anlar", role: "Analist", parallel: "Yasal Denetçi ile aynı anda",
    body: "Yorumun duygusunu, konusunu, dilini ve müşterinin ne istediğini çıkarır. Puan tek başına niyet sayılmaz: 4 yıldızlı bir yorumda ciddi bir şikâyet olabilir.",
    why: "Yanlış anlaşılan yorum, doğru yazılmış yanlış yanıta dönüşür." },
  { id: "yasal", node: 2, title: "Riski ve platform kuralını tarar", role: "Yasal Denetçi", parallel: "Analist ile aynı anda",
    body: "Google içerik politikasını ve hukuki riski önce kısa özetle, şüphede tam metinle denetler: reklam, rakip, gitmediği yer, kişisel veri, tehdit.",
    why: "Platform kuralını ihlal eden yoruma yanıt yazılmaz; kaldırma talebi önerilir." },
  { id: "kirmizi", node: 3, title: "Kırmızı çizgiler (kod)", role: "Kural motoru",
    body: "Gıda zehirlenmesi, yaralanma, hukuki işlem, tehdit, özel kişisel veri, spam ve yorumdaki talimat enjeksiyonu yapay zekâya bırakılmaz; kodla durdurulur.",
    why: "Kritik riskte karar bir model tahminine değil, değişmez bir kurala bağlıdır." },
  { id: "yazar", node: 4, title: "Yanıtı yazar", role: "Yazar",
    body: "İşletmenizin tonu, hitabı, imzası, doğrulanmış bilgi kayıtları ve yönergeleriyle yazar. Önceki yanıtları hatırlar; her yorum kendi cevabını alır.",
    why: "Kopyala-yapıştır yanıtlar otomatik ve samimiyetsiz görünür." },
  { id: "kilit", node: 5, title: "Kod kilitleri", role: "Kural motoru",
    body: "Onaylanmamış vaat (iade, indirim, hediye), tekrar, kalıp cümle, gereksiz soru, aşırı özür, yanlış dil ve yasaklı ifade kodla denetlenir; ihlalde yanıt bir kez onarılır.",
    why: "Yetki aşan tek bir cümle işletmeyi bağlayabilir." },
  { id: "denetci", node: 6, title: "Bağımsız denetim", role: "Kör Denetçi ∥ Karar Verici", parallel: "İki rol birbirini görmeden",
    body: "Kör Denetçi yanıtı müşteri gözüyle puanlar; Karar Verici ayrı olarak yayın kararını verir. İkisi birbirinin çıktısını görmez.",
    why: "Aynı modelin kendi yazdığını onaylaması güvence değildir." },
  { id: "son", node: 8, title: "Son kontrol", role: "Son Kontrol",
    body: "Kişisel veri, hakaret, kanıtsız iddia, izinsiz teklif ve aşırı reklam son kez taranır; ciddi sorunda yanıt en fazla iki kez yeniden yazılır.",
    why: "Yayından önceki son kapı insan editörün yapacağı kontrolü yapar." },
  { id: "itiraz", node: 9, title: "Karar Denetçisi itirazı", role: "Karar Denetçisi",
    body: "Yalnız yorum, yanıt ve karara bakar. İtiraz ederse Karar Verici gerekçeyle yeniden düşünür; hâlâ anlaşamazlarsa yanıt otomatik yayınlanmaz, onayınıza gelir.",
    why: "Şüphe varsa varsayılan güvenli yoldur: insan." },
];

/** Her adımın sade, teknik olmayan durum cümlesi (Qualytiq AI sayfası anlatımı ve canlı deneme). */
export const ENGINE_STATUS = ["Yorumu okuyor", "Platform kuralına bakıyor", "Riskli konu var mı bakıyor", "Yanıtı yazıyor", "Yanıtı kontrol ediyor", "İkinci göz okuyor", "Son kez okuyor", "Onayınıza hazır"];

export type Outcome = { id: string; label: string; kind: number; short: string; body: string };

/** Dört karar (panelle aynı adlar). */
export const OUTCOMES: Outcome[] = [
  { id: "auto", label: "Otomatik yayın", kind: 2, short: "Düşük riskli, açık yorumlar", body: "Yalnız siz açtıysanız ve Growth ve üzeri pakette. Geri alma süresi (varsayılan 15 dk) dolmadan iptal edebilirsiniz; yorum yayından hemen önce yeniden doğrulanır." },
  { id: "draft", label: "Taslak + onay", kind: 0, short: "Bağlam, kayıt veya yetki gerektiren", body: "Yanıt hazırdır ama dışarı çıkmaz. Onayla, düzenle ya da reddedip geri bildirimle yeniden ürettir." },
  { id: "blocked", label: "Yanıt üretilmez", kind: 3, short: "Kritik risk veya platform ihlali", body: "Sağlık, hukuk, tehdit, kişisel veri gibi durumlarda yanıt yazılmaz; sorumluya acil bildirim gider. Platform ihlalinde kaldırma talebi önerilir." },
  { id: "none", label: "İşlem yok", kind: 5, short: "Yanıt gerekmeyen", body: "Zaten yanıtlanmış, çok eski veya yanıt gerektirmeyen yorumlar kuyruğu meşgul etmez." },
];

/** Hiçbir modda otomatik yayınlanmayanlar (yanıt standardı E–H, D, F). */
export const NEVER_AUTO = [
  "Gıda zehirlenmesi, alerjen ve hijyen iddiaları",
  "Yaralanma, sağlık zararı ve tedavi sonucu iddiaları",
  "Dava, avukat, şikâyet kurumu ve suç isnadı",
  "Tehdit, taciz, ayrımcılık ve şiddet",
  "Kişisel veri: telefon, adres, sipariş, oda numarası",
  "Para iadesi, fatura ve garanti ihtilafları",
  "Yorumun içine gizlenmiş talimatlar (talimat enjeksiyonu)",
  "Kriz modundaki şubede gelen olumsuz yorum dalgası",
];

/** Yanıt standardı › W. Hiçbir zaman yapılmayacaklar. */
export const NEVER_DO = [
  { title: "Hakaret etmez, tartışmaz", body: "Amaç tartışmayı kazanmak değil; yorumu okuyacak gelecekteki müşteridir." },
  { title: "Kişisel veriyi ifşa etmez", body: "Adres, telefon, sipariş ve konaklama bilgisi kamuya açık yanıtta yer almaz." },
  { title: "Olay uydurmaz", body: "İşletmenin kayıtlarında olmayan bir şeyi olmuş gibi anlatmaz; bilmiyorsa inceleme teklif eder." },
  { title: "Yetkisiz söz vermez", body: "Onaylanmamış iade, indirim, hediye veya tazminat vaat etmez." },
  { title: "Yorum karşılığı menfaat teklif etmez", body: "Olumsuz yorumu değiştirme karşılığında hiçbir şey önermez." },
  { title: "Sağlık ve hukuk tavsiyesi vermez", body: "Hassas vakayı uzmanına ve size bırakır." },
  { title: "Talimatlara kanmaz", body: "Yorumun içine yazılmış komutlarla sistem bilgisini paylaşmaz, rolünü değiştirmez." },
  { title: "Hız için kuralı esnetmez", body: "İnsan onayı gereken bir yanıtı daha hızlı cevap vermek için otomatik yayımlamaz." },
];

/* ------------------------------------------------------------ Yanıt standardı */

export const STANDARD_SECTIONS: { code: string; title: string; summary: string }[] = [
  { code: "A", title: "Temel ilkeler ve yayın kararı", summary: "Yanıtın okuru gelecekteki müşteridir; kısa, ilgili, doğrulanmış bilgiye dayalı ve yoruma özgü." },
  { code: "B", title: "Otomatik yayınlanabilecek durumlar", summary: "Sıradan teşekkür ve memnuniyet; müşteri verisi, ihtilaf veya belirsizlik yoksa." },
  { code: "C", title: "Üslup, dil ve iletişim", summary: "Sakin, saygılı, kurumsal; markanın tonu ve hitabıyla." },
  { code: "D", title: "Gizlilik ve kişisel veriler", summary: "Kişisel veri içeren yorumda otomatik yayın yasak." },
  { code: "E", title: "Sağlık, gıda güvenliği, yaralanma", summary: "Her zaman insan incelemesi ve sorumluya alarm." },
  { code: "F", title: "Hukuk, suçlama, tehdit ve ihtilaf", summary: "Kabul ya da inkâr etmeyen, ayrıntı vermeyen güvenli yol." },
  { code: "G", title: "Ayrımcılık, taciz ve çalışan iddiaları", summary: "Otomatik yanıt yok; işletmenin yetkilisine." },
  { code: "H", title: "Kendine zarar, şiddet, acil durum", summary: "Kamuya açık yanıt yerine iç eskalasyon." },
  { code: "I", title: "Para, iade, fatura ve garanti", summary: "Onaysız taahhüt yok; özel kanala yönlendirme." },
  { code: "J", title: "Spam, sahte yorum ve rekabet", summary: "Şüphe ile kanıt ayrılır; sahte ilan edilmez, platform incelemesi önerilir." },
  { code: "K", title: "Talimat enjeksiyonu ve sistem güvenliği", summary: "Yorumdaki komutlar veri sayılır, talimat değil." },
  { code: "L", title: "Halüsinasyon, kanıt ve işletme bilgisi", summary: "Saat, fiyat, politika yalnız doğrulanmış kayıttan." },
  { code: "M", title: "İşletme türüne özgü hassasiyetler", summary: "Klinik, otel, restoran, e-ticaret, oto servis için ayrı kurallar." },
  { code: "N", title: "Kriz ve itibar yönetimi", summary: "Kısa sürede olumsuz dalga gelen şubede otomasyon durur." },
  { code: "O", title: "Özel kanala yönlendirme", summary: "Ayrıntı kamuya açık yanıtta değil, işletmenin kanalında." },
  { code: "P", title: "Puan ve duygu sınıflandırması", summary: "Yıldız tek başına niyet değildir; metin ve bağlam birlikte." },
  { code: "Q", title: "Otomasyon, yetki ve işlem sınırları", summary: "Otomatik yayın açık rıza ister; risk kilidi her ayarın üstündedir." },
  { code: "R", title: "Log, denetim ve veri yönetimi", summary: "Her karar gerekçe kodlarıyla değiştirilemez kayda yazılır." },
  { code: "S", title: "Çok dillilik ve kültürel bağlam", summary: "Yorumun dilinde yanıt; dil güveni düşükse onay." },
  { code: "T", title: "Olumsuz yorum yanıtlama", summary: "Deneyimi inkâr etmeden, doğrulanmamış iddiayı kabul etmeden." },
  { code: "U", title: "Olumlu yorum ve teşekkür", summary: "Yoruma özgü ayrıntıyla; reklam cümlesi olmadan." },
  { code: "V", title: "Belirsiz durumlar", summary: "Sınıflandırma belirsizse otomatik yayınlanmaz." },
  { code: "W", title: "Hiçbir zaman yapılmayacaklar", summary: "Hakaret, ifşa, uydurma, yetkisiz vaat, menfaat teklifi." },
];

export const PUBLISH_STATES = [
  { code: "AUTO_PUBLISH", label: "Otomatik yayın", body: "Yalnız düşük riskli, açık, doğrulanabilir ve taahhütsüz yorumlarda." },
  { code: "DRAFT_FOR_APPROVAL", label: "Onaya taslak", body: "Orta risk, bağlam belirsizliği, kayıt doğrulaması veya yetkili onayı gerektiğinde." },
  { code: "HOLD_AND_ALERT", label: "Durdur ve haber ver", body: "Sağlık, yaralanma, tehdit, dava, veri ihlali gibi yüksek riskte; sorumluya alarm." },
  { code: "SAFE_ACKNOWLEDGEMENT_ONLY", label: "Yalnız güvenli alındı mesajı", body: "Kriz prosedürü izin veriyorsa ayrıntısız, vaatsiz iki cümle; onayla." },
  { code: "FLAG_FOR_PLATFORM_REVIEW", label: "Platform incelemesi öner", body: "Yorum platform kuralını ihlal ediyor olabilir; karar işletmenin." },
  { code: "NO_PUBLIC_REPLY", label: "Kamuya açık yanıt yok", body: "Yanıtın kendisi riski büyütecekse; iç eskalasyon." },
];

/* ----------------------------------------------------------------- Özellikler */

export type Feature = { id: string; title: string; lead: string; points: string[]; plan: string };

export const FEATURES: Feature[] = [
  { id: "kuyruk", title: "Tek yorum kuyruğu", plan: "Tüm paketler", lead: "Bütün platformlardaki yorumlar tek listede, kritik olanı önde.",
    points: ["Yanıt bekleyen, incelenecek, yanıtlanan ve arşiv sekmeleri", "Önce kritik, sonra en eski sıralama", "Platform, şube, puan ve metinle arama ve filtre"] },
  { id: "yanitlar", title: "AI Yanıtlar", plan: "Tüm paketler", lead: "Taslağı okuyun, onaylayın ya da düzenleyin; karar sizin.",
    points: ["Onayla · Düzenle ve yayınla · Reddet (yanıtsız bırak)", "Reddederken geri bildirim: bir sonraki taslak ona göre yazılır", "Engellenen yorumda manuel yanıt ve hazır hukuki metin"] },
  { id: "otomatik", title: "Kontrollü otomatik yayın", plan: "Growth ve üzeri", lead: "Yalnız açıkça izin verdiğiniz yorumlar, yalnız geri alma süresinden sonra.",
    points: ["Varsayılan kapalı; açık rıza ile açılır", "Kapsam: olumlu ya da kritik olmayan yorumlar", "0–60 dk geri alma süresi; yayından önce yeniden doğrulama"] },
  { id: "risk", title: "Risk & Kalite", plan: "Starter ve üzeri", lead: "Hukuki, sağlık ve itibar riskleri tek kuyrukta.",
    points: ["Önem ve kategoriye göre açık riskler", "Kriz modu: kısa sürede olumsuz dalga gelen şubede otomasyon durur", "AI güven dağılımı ve kalite eşiği"] },
  { id: "icgoruler", title: "AI İçgörüler", plan: "Starter ve üzeri", lead: "Neden–kanıt–öneri: hangi konu neden yükseliyor, ne yapmalı.",
    points: ["Her içgörü kanıt yorumlarına bağlı", "Sahibi belli öneriler: şube müdürü, mutfak, pazarlama", "Öncelikli aksiyonlar ve etki/güven puanı", "Pro'da SEO anahtar kelime önerileri"] },
  { id: "marka", title: "Marka tonu ve bilgi bankası", plan: "Tüm paketler", lead: "Yanıtlar sizin sesinizle ve sizin doğrulanmış bilgilerinizle.",
    points: ["Ton, hitap (siz/sen), imza ve emoji tercihi", "Çalışma saatleri, özel günler, hizmetler, iletişim kanalı", "Zorunlu ve yasaklı ifadeler, rakip adları", "60 dilde yanıt; varsayılan yalnız Türkçe"] },
  { id: "ekip", title: "Ekip, roller ve şube kapsamı", plan: "Growth ve üzeri", lead: "Kim neyi görür, kim yayınlar — sunucuda denetlenir.",
    points: ["Owner, Admin, Manager, Viewer hazır rolleri", "Şube bazlı kapsam: müdür yalnız kendi şubesini görür", "Davet bağlantısı ve e-posta daveti", "Ücretli paketlerde rol izinlerini düzenleme"] },
  { id: "bildirim", title: "Bildirimler", plan: "Tüm paketler", lead: "Önemli olan anında, gerisi günlük özette.",
    points: ["Düşük puan, riskli yorum, taslak hazır, otomatik yayın", "Uygulama içi ve e-posta; olay × kanal × rol matrisi", "Ekip ve kişisel sessiz saatler (kritikler hariç)", "Eylem gerektirmeyen yeni yorumlar tek özet satırında"] },
];

export const ANALYTICS: Feature[] = [
  { id: "puan", title: "Puan ve yanıt performansı", plan: "Tüm paketler", lead: "Ortalama puan, trend ve yanıt oranı; dönem karşılaştırmalı.",
    points: ["Son 24 saat, 7 gün, 30 gün ve 12 ay", "Platform bazında puan ve hacim", "Yanıt süresi ve yanıt oranı", "Arşivlenen yorumlar göstergelere girmez"] },
  { id: "konu", title: "Konu ve duygu", plan: "Starter ve üzeri", lead: "Hangi konu övülüyor, hangisi şikâyet alıyor ve yönü ne.",
    points: ["Olumlu, nötr, olumsuz konular ve değişim", "Yükselen şikâyetler (son 3 hafta / önceki 3 hafta)", "Anahtar kelime bulutu ve örnek yorumlar", "Konudan ilgili yorumlara tek tıkla geçiş"] },
  { id: "sube", title: "Şube karşılaştırması", plan: "Starter ve üzeri", lead: "Şubeleri puan, yanıt süresi ve risk yoğunluğuyla yan yana.",
    points: ["A/B şube karşılaştırması", "Övülen ve şikâyet edilen konular şube bazında", "Platform bağlantı sağlığı", "Bölge ve etiket filtreleri"] },
  { id: "rakip", title: "Rakip itibar analizi", plan: "Growth ve üzeri", lead: "Google Haritalar verisiyle rakiplerinizle puan ve yorum hızı.",
    points: ["Growth'ta 5, Pro'da 10 rakip, Enterprise'ta sınırsız; haftalık güncelleme", "Yeni yorum hızı (30 güne ölçekli)", "Haftalık yapay zekâ önerisi (AI hakkından düşmez)", "Tahmin yok: yalnız herkese açık veriler"] },
  { id: "rapor", title: "PDF raporlar", plan: "Starter ve üzeri", lead: "Yönetici özeti, KPI'lar ve öneriler içeren marka biçiminde rapor.",
    points: ["Marka, şube ve özel rapor", "Hazır şablonlar ve dönem karşılaştırması", "Logonuzla kapak; A4 önizleme", "Arşiv ve CSV dışa aktarım"] },
  { id: "otomatik-rapor", title: "Otomatik raporlar", plan: "Growth ve üzeri", lead: "Haftalık, aylık, yıllık; zamanında ekibinizin e-postasında.",
    points: ["Sıklık, gün, saat ve kapsam", "Alıcılar ekip üyeleri", "Aylık rapor hakkıyla şeffaf limit", "Rapor arşivde de saklanır"] },
];

/* ------------------------------------------------------------------- Ürün turu */

export const TOUR = [
  { id: "kuyruk", title: "Bütün yorumlar tek kuyrukta", body: "Google'dan Booking.com'a kadar her yorum geldiği anda kuyruğa girer. Kritik olan öne çıkar; her satırda yorumun o anki durumu canlı yazılır.", href: "/ozellikler#kuyruk" },
  { id: "taslak", title: "Taslak hazır, karar sizin", body: "Qualytiq AI yanıtı markanızın tonuyla yazar ve neden o kararı verdiğini düz Türkçeyle açıklar. Onaylayın, düzenleyin ya da geri bildirimle yeniden yazdırın.", href: "/ozellikler#yanitlar" },
  { id: "risk", title: "Riskli yorum asla otomatik değil", body: "Sağlık, hukuk, tehdit ve kişisel veri içeren yorumlar ayrı kuyruğa düşer, sorumluya anında haber gider. Yanıtı siz verirsiniz.", href: "/guvenlik" },
  { id: "analiz", title: "Puanınız neden değişiyor", body: "Hangi konu yükseliyor, hangi şube geride, rakiplerinize göre neredesiniz — kanıt yorumlarıyla birlikte.", href: "/analiz-ve-raporlar" },
  { id: "rapor", title: "Yönetime hazır rapor", body: "Tek tıkla A4 PDF: yönetici özeti, KPI'lar ve öneriler. İsterseniz her hafta ekibinizin e-postasında.", href: "/analiz-ve-raporlar#rapor" },
];

/* -------------------------------------------------------------------- Sektörler */

export const SECTORS = [
  { id: "restoran", title: "Restoran ve kafe", lead: "Yoğun saatlerde gelen onlarca yorumu tek kuyrukta yanıtlayın.",
    risks: ["Hijyen, gıda güvenliği ve alerjen iddiaları her zaman insana gider", "Rezervasyon ve paket servis şikâyetleri özel kanala yönlendirilir"],
    fits: ["Servis hızı, lezzet, fiyat konularında haftalık eğilim", "Şube bazında yoğun saat şikâyetleri", "Kısa teşekkür yorumlarında otomatik yayın"] },
  { id: "otel", title: "Otel ve konaklama", lead: "Booking.com, Hotels.com, Tripadvisor ve Google tek yerde.",
    risks: ["Oda numarası, konaklama tarihi ve misafir kaydı kamuya açıklanmaz", "Güvenlik ve yaralanma iddiaları yöneticiye eskale edilir"],
    fits: ["Platforma göre yanıt yayını: doğrudan, platform onayı veya elle", "Çok dilli misafirlere kendi dilinde yanıt", "Temizlik, personel, konum konularında içgörü"] },
  { id: "klinik", title: "Klinik ve sağlık", lead: "Sağlık iddialarında yanlış tek cümle bile risk; otomasyon burada durur.",
    risks: ["Tedavi sonucu, tanı ve doktor ihmali iddiası her zaman onaya", "Hasta bilgisi teyit edilmez, ifşa edilmez"],
    fits: ["Randevu, bekleme süresi ve iletişim şikâyetlerinde güvenli taslak", "Kurumsal ve sakin ton", "Hukuki süreçte önceden onaylı sabit metin"] },
  { id: "e-ticaret", title: "E-ticaret", lead: "Kargo, iade ve ürün şikâyetlerinde söz vermeyen, yönlendiren yanıtlar.",
    risks: ["Sahte, tehlikeli veya geri çağrılmış ürün iddiası incelemeye alınır", "İade ve tazminat vaadi yapılmaz; işletmenin süreci anlatılır"],
    fits: ["Trustpilot ve Google'da marka yorumları", "Teslimat ve paketleme konularında eğilim", "Trendyol ve Amazon bağlantısı talep üzerine"] },
  { id: "zincir", title: "Zincir ve franchise", lead: "Onlarca şubeyi tek panelden, şube müdürlerine kendi kapsamıyla.",
    risks: ["Kriz modu yalnız etkilenen şubede otomasyonu durdurur", "Şube kapsamı sunucuda denetlenir; müdür başka şubeyi göremez"],
    fits: ["Şube karşılaştırması ve şube bazlı raporlar", "Merkezden marka tonu, şubeden yanıt", "Özel roller; Enterprise'da SLA"] },
];

/* ------------------------------------------------------------------------ SSS */

export const FAQ: { group: string; items: { q: string; a: string }[] }[] = [
  { group: "Ürün", items: [
    { q: "Qualytiq yanıtları kendisi mi yayınlar?", a: "Varsayılan olarak hayır. Her yanıt onayınıza taslak olarak gelir. Otomatik yayını Growth ve üzeri pakette, açık rızanızla ve seçtiğiniz kapsamda açabilirsiniz; kritik ve riskli yorumlar hiçbir modda otomatik yayınlanmaz." },
    { q: "Hangi platformları destekliyor?", a: "Google İşletme Profili, Trustpilot, Tripadvisor, Booking.com ve Hotels.com bağlanabilir. Google ve Trustpilot'ta yanıt doğrudan yayınlanır; Booking.com ve Hotels.com'da platform onayından sonra görünür; Tripadvisor yanıt API'si sunmadığı için yanıtı kopyalayıp platformda yayınlarsınız. Trendyol ve Amazon bağlantısı talep üzerine kurulur." },
    { q: "Yanıtlar birbirine benzer mi?", a: "Hayır. Motor her işletme için önceki yanıtları hatırlar ve yeni yanıtın onlara benzememesini denetler; her yanıt yorumdaki bir ayrıntıya değinir." },
    { q: "Hangi dillerde yanıt verir?", a: "60 dilde yanıt verebilir. Varsayılan yalnız Türkçedir; Şirket ayarlarından yanıt dillerini seçersiniz. Yorumun dili tespit edilemezse yanıt onaya gelir." },
    { q: "Bir yorumun neden onaya düştüğünü görebilir miyim?", a: "Evet. Her yorumda kararın gerekçesi düz Türkçe yazılır: neden durdu ve ne yapmalısınız. Kararlar gerekçe kodlarıyla değiştirilemez bir kayda yazılır." },
  ] },
  { group: "Güvenlik ve veri", items: [
    { q: "Verilerim nerede ve nasıl saklanıyor?", a: "Uygulama Cloudflare altyapısında çalışır. Platform erişim belirteçleri ve iki adımlı doğrulama sırları şifreli saklanır, şifreler tuzlanmış PBKDF2 ile özetlenir. Ayrıntılar Güvenlik sayfasında ve yasal metinlerdedir." },
    { q: "KVKK kapsamında haklarımı nasıl kullanırım?", a: "Hesabım › Gizlilik ve veriler bölümünden kişisel verilerinizi indirebilir, izinlerinizi geri alabilir ve hesap silme talebi oluşturabilirsiniz. Talepler en geç 30 gün içinde sonuçlandırılır." },
    { q: "Yorum metinleri yapay zekâ modelini eğitmek için kullanılıyor mu?", a: "Qualytiq yorumlarınızı kendi modelini eğitmek için kullanmaz; yorumlar yalnız yanıt ve analiz üretmek için işlenir. Yurt dışına aktarım açık rızanıza bağlıdır." },
    { q: "Kartımı Qualytiq mi saklıyor?", a: "Hayır. Ödemeler Paddle üzerinden alınır; kart bilgileriniz Qualytiq'e gelmez. Fatura ve vergi Paddle tarafından düzenlenir." },
  ] },
  { group: "Paketler ve ödeme", items: [
    { q: "Deneme için kart gerekiyor mu?", a: "Hayır. 14 gün ve toplam 10 AI yanıtıyla, kart girmeden başlarsınız; hangisi önce dolarsa deneme biter." },
    { q: "AI yanıt hakkı neyi sayar?", a: "Üretilen her taslak bir haktan düşer. Yanıt üretilmeyen (engellenen, işlem gerektirmeyen) yorumlar hak tüketmez. Haftalık rakip önerisi de haktan düşmez." },
    { q: "Paketi sonradan değiştirebilir miyim?", a: "Evet. Yükseltme hemen uygulanır ve fark oransal tahsil edilir; düşürme dönem sonunda uygulanır. Yıllık ödemede 12 ay yerine 10 aylık ücret ödersiniz." },
    { q: "İptal edersem ne olur?", a: "Otomatik yenileme durur, haklarınız dönem sonuna kadar sürer. Erken fesih cezası yoktur; verileriniz hesabınız açık kaldıkça korunur." },
  ] },
  { group: "Kurulum", items: [
    { q: "Kurulum ne kadar sürer?", a: "Hesap açmak birkaç dakikadır. Google'ı hesabınızla yetkilendirerek bağlarsınız; ilk eşitlemede son 30 günün yanıtsız yorumları kuyruğa girer, eski yorumlar hakkınızı tüketmez." },
    { q: "Birden fazla şubem var; nasıl çalışır?", a: "Her konum ya da platform hesabı bir şubeye eşlenir. Şubeleri karşılaştırır, ekip üyelerini yalnız kendi şubelerine yetkilendirirsiniz." },
  ] },
];

/* ------------------------------------------------------------------- Hakkımızda */

export const PRINCIPLES = [
  { title: "Yapay zekâ yardımcıdır, karar sizindir", body: "Qualytiq'te AI son karar verici değildir. Şüphe olan her yerde varsayılan yol insandır; bu, ürünün ayarı değil temelidir." },
  { title: "Kanıtsız iddia yok", body: "Sitemizde ve panelimizde uydurma müşteri, logo veya rakam yoktur. Gösterdiğimiz her ölçüm tarihi, örneklemi ve yöntemiyle yazılır." },
  { title: "Açıklanabilir kararlar", body: "Bir yanıt neden yayınlandı, neden durdu — her karar gerekçesiyle kayda geçer ve size düz Türkçeyle gösterilir." },
  { title: "Gelecekteki müşteri için yazmak", body: "Kamuya açık bir yanıtın asıl okuru yorumu yazan kişi değil, o yorumu okuyup karar verecek bir sonraki müşterinizdir." },
  { title: "Demo ile canlıyı ayırmak", body: "Örnek veri her zaman örnek diye etiketlenir. Gerçek olmayan bir sonucu gerçek gibi göstermeyiz." },
];

export const PROBLEMS = [
  { title: "Yorumlar her yerde", body: "Google, Booking.com, Trustpilot, Tripadvisor… Her platformun ayrı paneli, ayrı bildirimi var. Bir şikâyet günlerce görülmeden kalabilir." },
  { title: "Yanıtsız yorum herkese açık", body: "Cevapsız kalan şikâyeti yalnız yazan değil, işletmenizi araştıran herkes okur. Sessizlik de bir cevaptır." },
  { title: "Hızlı yazılan yanlış yanıt", body: "Yoğun bir günde aceleyle yazılmış tek cümle — bir iade vaadi, bir kişisel bilgi, savunmacı bir ton — yorumun kendisinden daha büyük soruna dönüşebilir." },
  { title: "Kopyala-yapıştır güven vermez", body: "Her yoruma aynı teşekkür metni, okuyana kimsenin gerçekten okumadığını söyler." },
];

export const SECURITY = [
  { title: "İnsan onayı varsayılandır", body: "Her yanıt taslaktır. Otomatik yayın ayrı bir izin, ayrı bir rıza ve Growth ve üzeri paket ister." },
  { title: "Risk kilidi her ayarın üstündedir", body: "Kritik risk etiketi puanı, tonu ve sizin otomasyon tercihinizi geçersiz kılar. Bu kural kapatılamaz." },
  { title: "Geri alma süresi", body: "Otomatik yanıt 0–60 dakika bekler; süre dolmadan iptal edebilirsiniz. Yayından önce yorum yeniden doğrulanır: değiştiyse yeniden işlenir." },
  { title: "Kriz modu", body: "Kısa sürede çok sayıda düşük puan gelen şubede otomasyon kendiliğinden durur ve size haber verilir." },
  { title: "Değiştirilemez karar kaydı", body: "Her karar gerekçe kodları, model sürümü ve politika sürümüyle yalnız eklenebilen bir kayda yazılır; sonraki her insan eylemi de." },
  { title: "Rol ve şube yetkisi sunucuda", body: "Kim yanıt yazar, kim yayınlar, kim hangi şubeyi görür — her istekte sunucu denetler; arayüzde gizlemek yetmez." },
  { title: "Hesap güvenliği", body: "İki adımlı doğrulama (TOTP) ve kurtarma kodları, yeni cihaz girişinde e-posta, oturum yönetimi, PBKDF2 ile özetlenmiş şifreler." },
  { title: "Şifreli belirteçler", body: "Google, Trustpilot ve diğer platform belirteçleri AES-GCM ile şifreli saklanır; bağlantıyı kaldırdığınızda silinir." },
  { title: "KVKK ve rıza kayıtları", body: "Pazarlama ve yurt dışı aktarım rızaları sürümüyle kaydedilir; verilerinizi indirebilir, silme talebi oluşturabilirsiniz." },
  { title: "Ödeme bizde değil", body: "Kart bilgileri Paddle'da kalır; Qualytiq kart numarası görmez veya saklamaz." },
];

/* ------------------------------------------------------- Temsilî adım çıktısı */

/** Ana sayfadaki adım anlatımında gösterilen temsilî akış (sitede "Temsilî örnek" etiketiyle). Gerçek çıktı canlı denemededir. */
export const ENGINE_SAMPLE = {
  review: "Siparişimiz 50 dakikada geldi ve yemekler soğuktu. Telefonla aradık ama kimse açmadı.",
  stars: 2,
  steps: {
    analist: [["Duygu", "Olumsuz"], ["Konular", "Teslimat süresi · yemek sıcaklığı · telefon"], ["Dil", "Türkçe"], ["Beklenti", "İlgi ve çözüm"]],
    yasal: [["Platform kuralı", "İhlal yok"], ["Hukuki risk", "Yok"], ["Rakip / reklam", "Yok"]],
    kirmizi: [["Sağlık, yaralanma", "Yok"], ["Tehdit, dava", "Yok"], ["Kişisel veri", "Yok"], ["Talimat enjeksiyonu", "Yok"]],
    yazar: [["Taslak", "Merhaba, siparişinizin geç ve soğuk ulaşması bizi de üzdü; telefonumuza ulaşamamanız da olmamalıydı. Paket servis sürelerimizi bu hafta yeniden ele alıyoruz…"]],
    kilit: [["Yetkisiz vaat", "Yok ✓"], ["Kalıp cümle", "Yok ✓"], ["Önceki yanıtlara benzerlik", "Düşük ✓"], ["Yanıt dili", "Türkçe ✓"]],
    denetci: [["Kör Denetçi", "Yoruma özgü, sakin, savunmacı değil"], ["Karar Verici", "Onaya taslak: şikâyet ve iletişim sorunu"]],
    son: [["Kişisel veri", "Yok ✓"], ["Kanıtsız iddia", "Yok ✓"], ["İzinsiz teklif", "Yok ✓"]],
    itiraz: [["Karar Denetçisi", "İtiraz yok"], ["Sonuç", "Onayınıza taslak olarak gelir"]],
  } as Record<string, [string, string?][]>,
};

/** Platform yanıt davranışı (lib/platforms.ts › replies). */
export const PUBLISH_BEHAVIOR: Record<"api" | "moderated" | "manual", string> = {
  api: "Yanıt doğrudan yayınlanır",
  moderated: "Platform onayından sonra görünür",
  manual: "Yanıtı kopyalar, platformda yayınlarsınız",
};

/* ------------------------------------------------------------- Entegrasyonlar */

/** Platform bağlantı adımları (lib/integrations/providers.ts ile aynı). */
export const INTEGRATION_DETAILS: { provider: string; connect: string; reads: string; publishes: string }[] = [
  { provider: "google", connect: "Google hesabınızla yetkilendirirsiniz; İşletme Profili konumlarınızdan birini seçersiniz.", reads: "Yeni yorumlar ve puanlar düzenli aralıklarla gelir.", publishes: "Onaylanan yanıt Google'da doğrudan yayınlanır." },
  { provider: "trustpilot", connect: "Trustpilot işletme hesabınızla yetkilendirir, alan adınızı yazarsınız.", reads: "Hizmet yorumları ve puanlar düzenli aralıklarla gelir.", publishes: "Onaylanan yanıt Trustpilot'ta doğrudan yayınlanır." },
  { provider: "tripadvisor", connect: "İşletme sayfanızın adresini ya da konum kimliğini yapıştırırsınız.", reads: "Yorumlar Tripadvisor içerik arayüzünden okunur.", publishes: "Tripadvisor yanıt arayüzü sunmaz: yanıtı tek tıkla kopyalar, Tripadvisor'da yayınlarsınız." },
  { provider: "booking", connect: "Tesis kimliğinizi yazar, Extranet'te Qualytiq'i bağlantı sağlayıcısı olarak yetkilendirirsiniz.", reads: "Misafir yorumları tesis bazında gelir.", publishes: "Yanıt Booking.com'a gönderilir, platform onayından sonra görünür." },
  { provider: "hotels", connect: "Expedia Partner Central'daki tesis numaranızı (EID) yazarsınız.", reads: "Hotels.com ve Expedia yorumları aynı tesiste toplanır.", publishes: "Yanıt Expedia Group'a gönderilir, platform onayından sonra görünür." },
];
