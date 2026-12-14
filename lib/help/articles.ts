/*
 * Yardım merkezi içeriği. Kaynak: Qualytiq MDS v3.9 (ürün, abonelik, AI, güvenlik bölümleri),
 * MDS 5.24 (ilk içerik seti) ve panelin gerçek sayfaları. Yazım: MDS 2.8 iletişim standartları —
 * açık, net, doğrulanamayan vaat yok, emoji yok.
 */

export type HelpBlock =
  | { h: string }
  | { p: string }
  | { steps: string[] }
  | { ul: string[] }
  | { tip: string }
  | { warning: string }
  | { table: { head: string[]; rows: string[][] } };

export type HelpCategoryId = "start" | "integrations" | "reviews" | "ai-replies" | "ai-insights" | "assistant" | "analytics" | "team" | "billing" | "account" | "data";

export type HelpCategory = { id: HelpCategoryId; title: string; description: string };

export type HelpArticle = {
  slug: string;
  category: HelpCategoryId;
  title: string;
  summary: string;
  minutes: number;
  keywords: string;
  blocks: HelpBlock[];
  actions?: { label: string; href: string }[];
  related?: string[];
};

export const HELP_UPDATED = "30 Eylül 2026";

export const HELP_CATEGORIES: HelpCategory[] = [
  { id: "start", title: "Başlarken", description: "Hesap açma, işletme kurulumu ve ilk gün kontrol listesi." },
  { id: "integrations", title: "Entegrasyonlar", description: "Google İşletme Profili bağlantısı ve desteklenen platformlar." },
  { id: "reviews", title: "Yorumlar", description: "Yorum kuyruğu, durumlar, filtreler ve toplu işlemler." },
  { id: "ai-replies", title: "AI Yanıtlar", description: "Taslak üretimi, insan onayı, güven puanı ve marka tonu." },
  { id: "ai-insights", title: "İçgörüler ve risk", description: "AI İçgörüler, öneriler, risk motoru ve kalite kontrolleri." },
  { id: "assistant", title: "Qualytiq AI asistanı", description: "Sohbet asistanıyla veri sorgulama ve panelde işlem yapma." },
  { id: "analytics", title: "Analizler ve raporlar", description: "Puan, duygu ve şube analizleri; PDF raporları." },
  { id: "team", title: "Şubeler ve ekip", description: "Şube yönetimi, roller, yetkiler ve davetler." },
  { id: "billing", title: "Abonelik ve fatura", description: "Paketler, limitler, yükseltme, iptal ve iade." },
  { id: "account", title: "Hesap ve güvenlik", description: "Kişisel hesap, işletme ayrımı, 2 adımlı doğrulama, bildirimler." },
  { id: "data", title: "Veri ve gizlilik", description: "Verilerin saklanması, silinmesi ve dışa aktarılması." },
];

const BASE_ARTICLES: HelpArticle[] = [
  /* ------------------------------------------------------------------ Başlarken */
  {
    slug: "qualytiq-nedir",
    category: "start",
    title: "Qualytiq nedir, nasıl çalışır?",
    summary: "Qualytiq; farklı platformlardaki müşteri yorumlarını tek kuyrukta toplar, yapay zekâ ile yanıt taslağı hazırlar ve son sözü ekibinize bırakır.",
    minutes: 3,
    keywords: "genel bakış tanıtım nasıl çalışır platform",
    blocks: [
      { p: "Qualytiq bir itibar yönetim panelidir. İşletmenizin Google İşletme Profili ve diğer platformlardaki yorumlarını tek bir çalışma alanında toplar; hangi yorumun önce ele alınması gerektiğini gösterir ve yanıt hazırlama işini hızlandırır." },
      { h: "Günlük akış" },
      { steps: [
        "Yorumlar bağlı platformlardan panele aktarılır ve Yorumlar sayfasındaki kuyruğa düşer.",
        "Her yorum için duygu, konu, öncelik ve risk analizi yapılır; kritik yorumlar kuyruğun başına gelir.",
        "AI Yanıtlar'da marka tonunuza uygun bir taslak hazırlanır ve kalite kontrolünden geçirilir.",
        "Siz taslağı inceler, gerekirse düzenler ve onaylarsınız. İsterseniz güven eşiğini geçen yanıtların otomatik yayımlanmasını ayarlardan açabilirsiniz.",
        "Analizler ve raporlar, puan ve yanıt performansınızı zaman içinde izlemenizi sağlar.",
      ] },
      { h: "Qualytiq neleri yapmaz?" },
      { ul: [
        "Otomatik yayını siz açmadıkça yorumları onayınız olmadan yanıtlamaz.",
        "Yorum silmez veya platformlara sahte yorum göndermez.",
        "Hukuki tavsiye vermez; riskli yorumları insan incelemesine yönlendirir.",
      ] },
      { tip: "Paneli ilk kez kullanıyorsanız İlk gün kontrol listesi makalesiyle devam edin." },
    ],
    actions: [{ label: "Ana sayfaya git", href: "/dashboard" }],
    related: ["ilk-gun-kontrol-listesi", "yanitlar-otomatik-mi-yayinlaniyor", "google-business-profile-baglama"],
  },
  {
    slug: "hesap-olusturma",
    category: "start",
    title: "Hesap oluşturma ve işletme kurulumu",
    summary: "Kayıt sekiz adımdan oluşur: hesap, güvenlik, profil, hedefler, işletme seçimi, işletme bilgileri, iletişim ve özet.",
    minutes: 4,
    keywords: "kayıt ol üye ol signup hesap aç işletme oluştur logo sektör",
    blocks: [
      { p: "Qualytiq'te kişisel kullanıcı hesabı ile işletme (çalışma alanı) ayrıdır. Önce kendi hesabınızı açar, ardından yeni bir işletme oluşturur veya davet koduyla mevcut bir işletmeye katılırsınız." },
      { h: "Adım adım kayıt" },
      { steps: [
        "Hesap: Ad, soyad ve iş e-postanızı girin. Cep telefonu isteğe bağlıdır; ülke kodunu bayraklı listeden seçersiniz. Kayıt e-posta ve şifreyle yapılır; Google, LinkedIn ve Apple ile giriş yakında eklenecek.",
        "Güvenlik: En az 10 karakterli; büyük ve küçük harf ile en az bir rakam içeren bir şifre belirleyin. Kullanım Koşulları'nı kabul etmeniz zorunludur; pazarlama ve yurt dışı aktarım izinleri isteğe bağlıdır.",
        "Profil: Nasıl çalıştığınızı (kendi işim, bir şirkette, ajans, serbest), pozisyonunuzu ve ekip büyüklüğünüzü seçin.",
        "Hakkınızda: Qualytiq'i nereden duyduğunuzu, hedeflerinizi ve yorum aldığınız platformları işaretleyin.",
        "İşletme: Yeni işletme oluşturun veya ekibinizin işletmesine davet koduyla katılın.",
        "Bilgiler: Logo, işletme adı, ticari unvan, sektör, kısa açıklama ve web sitesi. Sektörünüz listede yoksa kendiniz yazabilirsiniz.",
        "İletişim: Ülke, şehir, açık adres, işletme telefonu ve e-postası, lokasyon ve çalışan sayısı.",
        "Hazır: Özeti kontrol edip panele geçin.",
      ] },
      { tip: "Kısa açıklama alanı, AI yanıtlarının tonunu işletmenize göre ayarlamak için kullanılır. Birkaç cümleyle ne sunduğunuzu ve müşterilerinizi anlatmanız yeterlidir." },
      { warning: "Kayıt bilgileriniz hesabınızla ilişkilendirilir ve Hesabım sayfasından güncellenebilir." },
    ],
    actions: [{ label: "Kayıt ol", href: "/signup" }],
    related: ["isletmeye-katilma", "hesap-ve-isletme-farki", "marka-tonu-ayarlama"],
  },
  {
    slug: "isletmeye-katilma",
    category: "start",
    title: "Davet koduyla bir işletmeye katılma",
    summary: "Yöneticinizin gönderdiği davet koduyla mevcut bir işletmeye katılırsınız; rolünüz ve erişebileceğiniz şubeler davetle belirlenir.",
    minutes: 2,
    keywords: "davet kodu katıl ekip üyesi işletmeye katıl invite",
    blocks: [
      { steps: [
        "Kayıt akışında İşletme adımına geldiğinizde Mevcut işletmeye katıl seçeneğini seçin.",
        "Size iletilen davet bağlantısını (…/access/…) ya da bağlantının sonundaki kodu yapıştırın.",
        "Katıldıktan sonra rolünüz ve şube kapsamınız davet eden kişinin belirlediği şekilde uygulanır.",
      ] },
      { p: "Zaten hesabınız varsa yeni bir işletmeye Hesabım > İşletmelerim bölümünden katılabilirsiniz. Bir hesap birden fazla işletmede çalışabilir." },
      { warning: "Davet kodları süreyle sınırlıdır. Kodunuz çalışmıyorsa yöneticinizden yeni bir davet isteyin." },
    ],
    actions: [{ label: "İşletmelerim", href: "/account/workspaces" }],
    related: ["ekip-uyesi-davet", "roller-ve-yetkiler"],
  },
  {
    slug: "ilk-gun-kontrol-listesi",
    category: "start",
    title: "İlk gün kontrol listesi",
    summary: "Paneli gerçek yorum operasyonuna hazırlamak için yapmanız gereken altı işlem.",
    minutes: 3,
    keywords: "ilk kurulum başlangıç checklist hazırlık onboarding",
    blocks: [
      { steps: [
        "Google İşletme Profili'ni bağlayın; yorumlarınız panele aktarılsın.",
        "Şirket ayarları > Marka tonu'nda markanızın konuşma dilini tanımlayın.",
        "Yanıt tercihlerinde imza, hedef yanıt süresi ve kritik yorum önceliğini ayarlayın.",
        "Şubelerinizi kontrol edin ve her şubeye bir sorumlu atayın.",
        "Ekip üyelerini davet edin ve rollerini belirleyin.",
        "Yorumlar sayfasında Yanıt bekleyen yorumlarla ilk yanıt oturumunuzu başlatın.",
      ] },
      { tip: "İlk hafta AI taslaklarını dikkatle düzenleyin. Düzenlemeleriniz, sistemin marka dilinizi öğrenmesine yardımcı olur." },
    ],
    actions: [
      { label: "Entegrasyonlar", href: "/dashboard/integration" },
      { label: "Marka tonu", href: "/dashboard/settings?tab=tone" },
    ],
    related: ["google-business-profile-baglama", "marka-tonu-ayarlama", "ekip-uyesi-davet"],
  },

  /* ------------------------------------------------------------ Entegrasyonlar */
  {
    slug: "google-business-profile-baglama",
    category: "integrations",
    title: "Google İşletme Profili bağlantısı nasıl kurulur?",
    summary: "Entegrasyonlar'da Google ile devam edin, izin verin ve konumlarınızı seçin. Onayladığınız yanıtlar Google'da yayımlanır.",
    minutes: 3,
    keywords: "google business profile gbp bağla entegrasyon konum yorum aktar oauth yetki",
    blocks: [
      { p: "Google İşletme Profili, Google hesabınızla tek seferlik yetkilendirmeyle bağlanır. Qualytiq yalnız yorumları okuma ve yanıtlama izni ister." },
      { h: "Bağlantı adımları" },
      { steps: [
        "Entegrasyonlar sayfasını açın ve Google İşletme Profili kartında Bağla'yı seçin.",
        "Google ile devam edin; profilin sahibi ya da yöneticisi olan hesapla giriş yapıp izni onaylayın.",
        "Sayfaya döndüğünüzde konumlarınız listelenir; Yönet'ten hangi konumun hangi şubeye aktarılacağını seçin.",
        "Yorumlar birkaç dakika içinde Yorumlar sayfasına gelir; AI yanıt taslakları AI Yanıtlar'da hazırlanır.",
      ] },
      { tip: "Onayladığınız yanıt Google'da yayımlanır; yayın durumu yorumun yanında görünür. Otomatik yayın yalnız yanıt kurallarınızda açtığınız düşük riskli yorumlar için çalışır." },
      { p: "Bağla düğmesi yerine Bağlantı talep et görüyorsanız doğrudan bağlantı henüz açılmamıştır; talep oluşturun, destek ekibi bağlantıyı kurar ve Hesabım > Destek taleplerim'den size yazar." },
      { warning: "Qualytiq, Google'dan aldığı verileri reklam amacıyla kullanmaz ve genel yapay zekâ modellerini eğitmek için kullanmaz (Google API Services User Data Policy, Sınırlı Kullanım)." },
    ],
    actions: [{ label: "Entegrasyonlara git", href: "/dashboard/integration" }],
    related: ["baglanti-sorunlari", "desteklenen-platformlar", "veriler-nerede-saklaniyor"],
  },
  {
    slug: "baglanti-sorunlari",
    category: "integrations",
    title: "Bağlantı kurulamadığında ne yapmalı?",
    summary: "Yorum gelmiyorsa bağlantı talebinin durumunu ve şube eşleşmesini kontrol edin; çözülmezse destek talebine yazın.",
    minutes: 3,
    keywords: "bağlantı hatası veri gelmiyor yorum gelmiyor yeniden bağla sorun giderme",
    blocks: [
      { h: "Kontrol listesi" },
      { steps: [
        "Entegrasyonlar sayfasında kartın durumunu kontrol edin: “Talep edildi” ise ekip bağlantıyı henüz kurmadı.",
        "Hesabım > Destek taleplerim'de bağlantı talebinize yanıt gelip gelmediğine bakın; ekip ek bilgi istemiş olabilir.",
        "Kart “Hata” gösteriyorsa İncele'yi açın ve hata mesajını destek talebine ekleyin.",
        "Şubeler > Bağlantılar'da yorum gelmeyen konumun bir şubeyle eşleştiğini kontrol edin.",
        "Verileri yenile, panel verisini yeniden okur; platformdan yeni yorum çekmez.",
      ] },
      { h: "Sık görülen durumlar" },
      { table: { head: ["Durum", "Anlamı", "Ne yapmalı"], rows: [
        ["Talep edildi", "Bağlantı talebiniz ekipte", "Destek talebinizi izleyin"],
        ["Hata", "Aktarımda sorun oluştu", "Hata mesajıyla destek talebine yazın"],
        ["Yorum gelmiyor", "Konum bir şubeyle eşleşmemiş olabilir", "Şubeler > Bağlantılar'ı kontrol edin"],
      ] } },
      { tip: "Onaylanan yanıt bağlı platforma gönderilir: Google ve Trustpilot'ta hemen, Booking.com ve Hotels.com'da platform onayından sonra görünür. Tripadvisor yanıt API'si sunmadığı için yanıtı kopyalayıp platformda yayınlar, ardından Yayınladım ile işaretlersiniz." },      { tip: "Yayımlanamayan yanıtlar kaybolmaz; AI Yanıtlar'da hata durumuyla bekler ve bildirim alırsınız." },
    ],
    actions: [{ label: "Entegrasyonlar", href: "/dashboard/integration" }, { label: "Şube bağlantıları", href: "/dashboard/branches/connections" }],
    related: ["google-business-profile-baglama", "bildirim-ayarlari"],
  },
  {
    slug: "desteklenen-platformlar",
    category: "integrations",
    title: "Hangi platformlar destekleniyor?",
    summary: "Google İşletme Profili, Trustpilot, Tripadvisor, Booking.com ve Hotels.com yorumları tek kuyrukta toplanır. Tripadvisor'da yanıt platformun kendi panelinden verilir.",
    minutes: 2,
    keywords: "platform trustpilot tripadvisor booking hotels.com expedia google entegrasyon listesi",
    blocks: [
      { table: { head: ["Platform", "Bağlantı", "Yanıt"], rows: [
        ["Google İşletme Profili", "Google hesabıyla yetkilendirme", "Qualytiq'ten yayımlanır"],
        ["Trustpilot", "Trustpilot işletme hesabıyla yetkilendirme", "Qualytiq'ten yayımlanır"],
        ["Booking.com", "Tesis kimliği + Extranet'te Qualytiq'i bağlantı sağlayıcı olarak yetkilendirme", "Qualytiq'ten yayımlanır"],
        ["Hotels.com (Expedia)", "Expedia tesis kimliği", "Qualytiq'ten yayımlanır"],
        ["Tripadvisor", "Konum kimliği", "Yorumlar okunur; yanıtı Tripadvisor panelinden verirsiniz"],
      ] } },
      { p: "Her platform bağımsız bir modüldür; birini bağlamak ya da kaldırmak diğerlerinin verisini etkilemez. Hangi yanıtın otomatik yayınlanacağını yanıt kurallarınız belirler; riskli yorumlar her zaman onayınıza gelir." },
      { tip: "Uygulama mağazaları ve pazaryerleri henüz desteklenmiyor. Kayıtta işaretlediğiniz platformlar, sıradaki entegrasyonlara karar verirken dikkate alınır." },
    ],
    actions: [{ label: "Entegrasyonlar", href: "/dashboard/integration" }],
    related: ["google-business-profile-baglama"],
  },

  /* ------------------------------------------------------------------- Yorumlar */
  {
    slug: "yorum-kuyrugu",
    category: "reviews",
    title: "Yorum kuyruğunu kullanma",
    summary: "Yorumlar sayfası tüm platformlardaki yorumları tek listede toplar; durum sekmeleri, arama, sıralama ve filtrelerle kapsamı daraltırsınız.",
    minutes: 4,
    keywords: "yorumlar kuyruk filtre arama sıralama durum sekmesi yanıt bekleyen arşiv",
    blocks: [
      { h: "Durum sekmeleri" },
      { table: { head: ["Sekme", "İçerik"], rows: [
        ["Tümü", "Arşiv dışındaki tüm yorumlar"],
        ["Yanıt bekleyen", "Henüz yanıtlanmamış veya taslağı hazır yorumlar"],
        ["İncelenecek", "Düşük güvenli ya da risk kontrolü gerektiren yorumlar"],
        ["Yanıtlanan", "Yanıtı yayımlanmış yorumlar"],
        ["Arşiv", "Çözülmüş, spam şüpheli veya yinelenen kayıtlar"],
      ] } },
      { p: "Sekmeler aynı sayfada çalışır; seçtiğiniz durum adres çubuğuna da yazılır, böylece sayfayı yenilediğinizde veya bağlantıyı paylaştığınızda aynı görünüm açılır." },
      { h: "Kapsamı daraltma" },
      { ul: [
        "Arama: müşteri adı, şube, platform veya yorum metninde arar.",
        "Sıralama: önceliğe göre, en yeni veya düşük puan önce.",
        "Filtreler: platform, şube ve duygu. Etkin filtre sayısı butonun üzerinde görünür.",
      ] },
      { h: "Yorum ayrıntısı" },
      { p: "Listeden bir yorum seçtiğinizde sağdaki panelde kaynak metin, duygu, öncelik ve konu görünür. Yanıtlamak için AI Yanıtlar'da aç'ı kullanın; AI güven puanı ve taslak metni orada yer alır." },
    ],
    actions: [{ label: "Yorumlara git", href: "/dashboard/reviews" }],
    related: ["toplu-islemler", "oncelik-nasil-belirlenir", "ai-yanit-olusturma"],
  },
  {
    slug: "oncelik-nasil-belirlenir",
    category: "reviews",
    title: "Yorum önceliği nasıl belirlenir?",
    summary: "Öncelik; puan, duygu, risk sinyalleri ve bekleme süresi birlikte değerlendirilerek Kritik, Yüksek veya Normal olarak atanır.",
    minutes: 2,
    keywords: "öncelik kritik yüksek normal sıralama acil",
    blocks: [
      { table: { head: ["Öncelik", "Tipik durum"], rows: [
        ["Kritik", "Sağlık, güvenlik veya hukuki iddia; 1–2 yıldız ve olumsuz duygu"],
        ["Yüksek", "Olumsuz deneyim, ulaşılamama, tekrar eden şikâyet"],
        ["Normal", "Olumlu veya nötr yorumlar, genel geri bildirim"],
      ] } },
      { p: "Kritik yorumlar, Şirket ayarları > Yanıt tercihleri'nde Kritik yorumları kuyruğun başına al açıkken listede her zaman en üstte görünür." },
      { tip: "Öncelik, risk değerlendirmesinin yerine geçmez. Riskli yorumlar ayrıca Risk & Kalite'de takip edilir." },
    ],
    actions: [{ label: "Yanıt tercihleri", href: "/dashboard/settings?tab=responses" }],
    related: ["risk-ve-kalite", "yorum-kuyrugu"],
  },
  {
    slug: "toplu-islemler",
    category: "reviews",
    title: "Toplu işlemler ve yanıt oturumu",
    summary: "Birden fazla yorumu seçerek toplu AI taslağı oluşturabilir veya incelemeye alabilirsiniz; Yanıtlamaya başla ile sıralı bir yanıt oturumu açılır.",
    minutes: 2,
    keywords: "toplu seçim bulk yanıt oturumu kuyruk sıralı yanıtlama",
    blocks: [
      { steps: [
        "Yorumların solundaki kutuları işaretleyin veya Tümünü seç'i kullanın.",
        "Ekranın altında açılan işlem çubuğundan AI taslağı veya İncelemeye al'ı seçin.",
        "Sırayla yanıtlamak için sayfa başındaki Yanıtlamaya başla butonunu kullanın; seçili kapsam AI Yanıtlar'da kuyruk olarak açılır.",
      ] },
      { tip: "Yanıt oturumunda bir yorumu atlayabilir, daha sonra atlananlara geri dönebilirsiniz." },
    ],
    actions: [{ label: "Yorumlara git", href: "/dashboard/reviews" }],
    related: ["ai-yanit-olusturma", "yorum-kuyrugu"],
  },

  /* --------------------------------------------------------------- AI Yanıtlar */
  {
    slug: "ai-yanit-olusturma",
    category: "ai-replies",
    title: "AI yanıt taslağı nasıl oluşturulur?",
    summary: "AI Yanıtlar'da her yorum için altı aşamalı bir üretim çalışır; sonuç düzenlenebilir bir taslaktır ve sizin onayınızı bekler.",
    minutes: 4,
    keywords: "ai yanıt taslak üret oluştur aşama manuel yanıt düzenle",
    blocks: [
      { h: "Üretim aşamaları" },
      { steps: [
        "Yorum analiz ediliyor: dil, duygu ve konu belirlenir.",
        "Marka tonu ve bağlam uygulanıyor: işletme bilgileriniz ve ton ayarlarınız eklenir.",
        "Yanıt oluşturuluyor: taslak metin yazılır.",
        "Güvenlik ve kalite kontrolü: risk, doğruluk ve üslup kontrol edilir.",
        "Yanıt doğallaştırılıyor: kalıp ifadeler azaltılır.",
        "Taslak hazır: güven puanıyla birlikte sizin incelemenize sunulur.",
      ] },
      { h: "AI veya manuel" },
      { p: "Editörün üzerindeki AI destekli ve Manuel yanıt seçeneğiyle istediğiniz yolu seçersiniz. Manuel modda taslak üretilmez; yanıtı kendiniz yazarsınız." },
      { h: "Taslak üzerinde yapabilecekleriniz" },
      { ul: ["Metni düzenlemek", "Yeniden üretmek", "Kopyalamak", "Taslak olarak kaydetmek", "Atlamak", "Onaylayıp yayımlamak"] },
      { tip: "Her AI taslağı paketinizdeki aylık AI yanıt hakkından düşer. Yeniden üretme de yeni bir hak kullanır." },
    ],
    actions: [{ label: "AI Yanıtlar", href: "/dashboard/ai" }],
    related: ["yanitlar-otomatik-mi-yayinlaniyor", "guven-puani", "marka-tonu-ayarlama"],
  },
  {
    slug: "yanitlar-otomatik-mi-yayinlaniyor",
    category: "ai-replies",
    title: "Yanıtlar otomatik mi yayınlanıyor?",
    summary: "Varsayılan olarak hayır: her yanıt yayından önce onayınızı bekler. İsterseniz güven eşiğini geçen yanıtların otomatik yayımlanmasını açabilirsiniz.",
    minutes: 2,
    keywords: "otomatik yayın insan onayı onay gerekli mi kendiliğinden eşik güven",
    blocks: [
      { p: "Şirket ayarları > AI kuralları > Yayın ve onay bölümünden iki moddan birini seçersiniz: “Her yanıtı onayla” (varsayılan) veya “Güvenli yanıtları otomatik yayımla”. Otomatik modda yalnız güven eşiğini ve seçtiğiniz en düşük puanı geçen yanıtlar doğrudan yayımlanır; eşiğin altındaki yanıtlar yayımlanmaz, taslak olarak insan kontrolüne bırakılır." },
      { h: "Ek onay gereken durumlar" },
      { ul: [
        "Güven puanı yayın eşiğinin (varsayılan 75) altında kalan taslaklar",
        "Kritik öncelikli yorumlar",
        "Risk motorunun hukuki, sağlık veya güvenlik sinyali bulduğu yorumlar",
      ] },
      { p: "Bu durumlarda yayımlamadan önce risk onayı kutusunu ayrıca işaretlemeniz istenir." },
      { warning: "Yayımlanan yanıtlar platformun kendi kurallarına tabidir. Hukuki iddia içeren yorumlarda gerekirse hukuk danışmanınıza başvurun." },
    ],
    actions: [{ label: "AI kuralları", href: "/dashboard/settings?tab=ai" }],
    related: ["guven-puani", "kalite-politikasi", "risk-ve-kalite"],
  },
  {
    slug: "guven-puani",
    category: "ai-replies",
    title: "Güven puanı (Confidence Score) ne anlama gelir?",
    summary: "Güven puanı, yapay zekânın yorumu doğru anlayıp uygun bir yanıt ürettiğinden ne kadar emin olduğunu 0–100 arasında gösterir.",
    minutes: 3,
    keywords: "güven puanı confidence score eşik düşük güven",
    blocks: [
      { p: "Puan tek bir ölçüte dayanmaz. Dil tespitinin güvenilirliği, yorumun anlaşılabilirliği, duygu analizinin netliği, bağlamın yeterliliği, risk sonucu, işletme bilgilerinin yeterliliği ve kalite kontrol sonucu birlikte değerlendirilir." },
      { table: { head: ["Puan", "Anlamı", "Önerilen davranış"], rows: [
        ["85 ve üzeri", "Yorum net, bağlam yeterli", "Hızlı inceleme ve onay"],
        ["70–84", "Küçük belirsizlikler var", "Taslağı dikkatle okuyun"],
        ["70'in altı", "İroni, eksik bilgi veya risk", "Metni düzenleyin veya manuel yanıt verin"],
      ] } },
      { h: "Puan neden düşük çıkar?" },
      { ul: ["“İlginçti” gibi çok kısa ve belirsiz yorumlar", "İroni, alay veya çelişkili ifadeler", "İşletme bilgilerinizin eksik olması", "Yorumun hukuki veya sağlık iddiası içermesi"] },
      { tip: "İşletme profilinizi ve marka tonunuzu tamamlamak, puanları genel olarak yükseltir." },
    ],
    actions: [{ label: "Risk & Kalite", href: "/dashboard/ai/risks" }],
    related: ["kalite-politikasi", "yanitlar-otomatik-mi-yayinlaniyor"],
  },
  {
    slug: "marka-tonu-ayarlama",
    category: "ai-replies",
    title: "Marka tonu nasıl ayarlanır?",
    summary: "Marka tonu; AI yanıtlarının hitap biçimini, resmiyet düzeyini ve kaçınılacak ifadeleri belirler.",
    minutes: 3,
    keywords: "marka tonu ses dil üslup resmi samimi imza hitap",
    blocks: [
      { steps: [
        "Şirket ayarları'nı açın ve Marka tonu sekmesine geçin.",
        "Tonunuzu seçin (örneğin samimi, profesyonel veya resmî) ve hitap biçimini belirleyin.",
        "Kullanmak istediğiniz ve kaçınmak istediğiniz ifadeleri ekleyin.",
        "Önizlemedeki örnek yanıtı kontrol edip kaydedin.",
      ] },
      { p: "Yanıt tercihleri sekmesinde ayrıca şube imzası (ör. “Qualytiq Kadıköy ekibi”) ve hedef yanıt süresi tanımlanır." },
      { tip: "Qualytiq AI hiçbir durumda tartışmaya girmez, müşteriyi suçlamaz ve doğrulanamayan vaatlerde bulunmaz; bu kurallar tondan bağımsız uygulanır." },
    ],
    actions: [{ label: "Marka tonu", href: "/dashboard/settings?tab=tone" }, { label: "Yanıt tercihleri", href: "/dashboard/settings?tab=responses" }],
    related: ["ai-yanit-olusturma", "guven-puani"],
  },
  {
    slug: "kalite-politikasi",
    category: "ai-replies",
    title: "Kalite politikası ve yeniden deneme",
    summary: "Kalite politikası; yayın için gereken asgari güven puanını ve başarısız üretimlerin nasıl ele alınacağını belirler.",
    minutes: 2,
    keywords: "kalite politikası eşik yeniden deneme başarısız üretim",
    blocks: [
      { ul: [
        "Güven eşiği: varsayılan %85. Altındaki taslaklar otomatik yayımlanmaz ve yayından önce ek risk onayı ister.",
        "Tek otomatik yeniden deneme: kalite kontrolünden geçemeyen üretim bir kez otomatik tekrarlanır.",
        "Kritik ve riskli yorumlar (sağlık, hukuki, kriz): her iki modda da insan onayı ister.",
      ] },
      { p: "İkinci deneme de başarısız olursa yorum İncelenecek durumuna alınır ve ekranda açıklamasıyla birlikte hata gösterilir." },
      { tip: "Kalite politikası yalnız Şirket ayarları > AI kuralları'ndan değiştirilebilir." },
    ],
    actions: [{ label: "AI kuralları", href: "/dashboard/settings?tab=ai" }],
    related: ["guven-puani", "risk-ve-kalite"],
  },

  /* ------------------------------------------------------ İçgörüler ve risk */
  {
    slug: "ai-icgoruler",
    category: "ai-insights",
    title: "AI İçgörüler'i okuma",
    summary: "AI İçgörüler; yorumlarınızdan çıkan eğilimleri neden, kanıt ve öneri olarak üç parçada sunar.",
    minutes: 3,
    keywords: "içgörü öneri trend yönetici özeti konu hareketi",
    blocks: [
      { h: "Sayfanın bölümleri" },
      { ul: [
        "Yönetici özeti: seçili dönem ve şubeler için tek paragraflık durum değerlendirmesi.",
        "İçgörüler: her biri neden ortaya çıktığı, dayandığı yorumlar (kanıt) ve önerilen aksiyonla birlikte.",
        "Öneriler: kabul veya ret kararı verebileceğiniz aksiyonlar.",
        "Öne çıkan konular: payı artan veya azalan konular.",
      ] },
      { p: "Ortalama puan, puan eğilimi ve yanıt oranı gibi itibar metrikleri Analizler sayfasında yer alır; İçgörüler bu metriklerin nedenlerine odaklanır." },
      { tip: "Bir içgörüyü Öneriye dönüştür ile doğrudan öneri listesine taşıyabilirsiniz." },
    ],
    actions: [{ label: "AI İçgörüler", href: "/dashboard/ai/insights" }],
    related: ["risk-ve-kalite", "analizler-rehberi"],
  },
  {
    slug: "risk-ve-kalite",
    category: "ai-insights",
    title: "Risk & Kalite: riskli yorumları yönetme",
    summary: "Risk motoru; hakaret, hukuki iddia, sağlık iddiası, spam ve sahte yorum sinyallerini yanıt üretilmeden önce tespit eder.",
    minutes: 3,
    keywords: "risk motoru hakaret hukuki sağlık spam sahte yorum kalite kontrol",
    blocks: [
      { p: "Risk motorunun amacı, yapay zekânın kontrolsüz yanıt üretmesini engellemektir. Riskli bulunan yorumlarda otomatik taslak yerine güvenli işlem yolu seçilir ve yorum insan incelemesine yönlendirilir." },
      { h: "Değerlendirilen sinyaller" },
      { ul: ["Hakaret ve saldırgan dil", "Hukuki iddialar", "Sağlık ve güvenlik iddiaları", "Doğrulanamayan suçlamalar", "Spam ve sahte yorum şüphesi"] },
      { h: "Sayfadaki araçlar" },
      { ul: [
        "Risk kuyruğu: önem derecesi, kategori ve durumla filtrelenir.",
        "Güven dağılımı: taslakların güven puanı aralıkları.",
        "Son kalite kontrolleri: geçen, yeniden üretilen ve incelemeye düşen taslaklar.",
        "Öğrenilen örüntüler: ekibinizin düzenlemelerinden öğrenilen yazım tercihleri.",
      ] },
    ],
    actions: [{ label: "Risk & Kalite", href: "/dashboard/ai/risks" }],
    related: ["guven-puani", "kalite-politikasi", "oncelik-nasil-belirlenir"],
  },

  /* ------------------------------------------------------ Qualytiq AI asistanı */
  {
    slug: "qualytiq-ai-asistani",
    category: "assistant",
    title: "Qualytiq AI asistanı ne yapabilir?",
    summary: "Sohbet asistanı verilerinizi sorgular ve panelde geri alınabilir işlemler yapar: sayfa açma, yorumu AI Yanıtlar'a taşıma, tema ve tercih değiştirme.",
    minutes: 3,
    keywords: "asistan sohbet chat qualytiq ai token soru sor",
    blocks: [
      { h: "Sorabileceğiniz şeyler" },
      { ul: ["“Kritik yorumlar neler?”", "“Beşiktaş şubesi nasıl?”", "“Platform puanları nasıl?”", "“Hesap bilgilerimi özetle”"] },
      { h: "Yaptırabileceğiniz işlemler" },
      { ul: ["Bir sayfayı açmak (“Yanıt bekleyen yorumlar sayfasını aç”)", "Bir yorumu AI Yanıtlar'da açmak", "Temayı açık veya koyu yapmak", "Profil alanlarını ve bildirim tercihlerini güncellemek"] },
      { h: "Yapamayacağı işlemler" },
      { p: "Yanıt yayımlama, silme, ödeme, şifre ve ekip yetkisi değiştirme asistana kapalıdır; sizi ilgili sayfaya yönlendirir." },
      { h: "Token kullanımı" },
      { p: "Her yanıtın altında o yanıtta kullanılan token miktarı (giriş, çıkış, önbellek) ve süre gösterilir." },
      { warning: "Mesajlarınız ve yanıt için gereken sınırlı hesap bağlamı yapay zekâ sağlayıcısına (OpenAI) iletilir. Ayrıntılar Yapay Zekâ Şeffaflık Bildirimi'nde." },
    ],
    actions: [{ label: "Qualytiq AI'ı aç", href: "/dashboard/chat" }, { label: "AI şeffaflık", href: "/legal/yapay-zeka-seffaflik" }],
    related: ["yanitlar-otomatik-mi-yayinlaniyor", "veriler-nerede-saklaniyor"],
  },

  /* ------------------------------------------------- Analizler ve raporlar */
  {
    slug: "analizler-rehberi",
    category: "analytics",
    title: "Analizler sayfasını okuma",
    summary: "Puan trendi, yorum hacmi, yanıt sağlığı, konu ve şube analizleri Analizler sayfasında bir aradadır.",
    minutes: 3,
    keywords: "analiz puan trendi yanıt sağlığı yanıt oranı şube analizi platform konu duygu",
    blocks: [
      { h: "Üst kartlar" },
      { ul: [
        "Puan trendi: seçili dönemde ortalama puanın seyri ve iç hedef çizgisi.",
        "Yeni yorum: dönem içindeki yorum hacmi ve önceki dönemle karşılaştırma.",
        "Yanıt sağlığı: yanıtlanan yorum oranı, ortalama yanıt süresi ve son 7 haftanın eğilimi.",
      ] },
      { h: "Alt sayfalar" },
      { ul: ["Platformlar: platform bazında puan, hacim ve yanıt oranı", "Şube analizi: şubeleri puan ve risk üzerinden karşılaştırma", "Konu & duygu: olumlu, nötr ve olumsuz yorumlarda öne çıkan konular"] },
      { tip: "Ortalama puan ve yanıt oranı yalnız bu sayfada izlenir; diğer sayfalar bu metriklere bağlantı verir." },
    ],
    actions: [{ label: "Analizler", href: "/dashboard/analytics" }],
    related: ["rapor-olusturma", "ai-icgoruler", "rakip-analizi"],
  },
  {
    slug: "rakip-analizi",
    category: "analytics",
    title: "Rakip analizi: sınırlar ve kurallar",
    summary: "Google Haritalar'daki rakiplerinizle puan ve yorum sayısını karşılaştırın; paket sınırları, arama hakkı, haftalık güncelleme ve onaylar.",
    minutes: 4,
    keywords: "rakip analizi rakip ekle google haritalar places sınır limit arama hakkı haftalık güncelleme yapay zekâ önerisi onay kullanım koşulları",
    blocks: [
      { p: "Rakip analizi (Analizler › Rakip analizi) seçtiğiniz işletmelerin Google puanını, toplam yorum sayısını ve yorum hızını sizinkiyle yan yana gösterir; rakiplerin son yorumlarından haftalık yapay zekâ önerileri hazırlar. Growth ve üzeri paketlerde açıktır." },
      { h: "İlk giriş ve onay" },
      { p: "Sayfaya ilk girdiğinizde sınırları özetleyen kartlar ve üç onay görürsünüz. Onaylar her kullanıcıdan bir kez alınır; koşullar değişirse yeniden sorulur. Onay vermeden rakip aranamaz ve eklenemez." },
      { ul: [
        "Veriler Google Haritalar'daki herkese açık bilgilerdir; doğrulukları ve güncellikleri Google'a bağlıdır.",
        "Bilgiler yalnız işletmenizin kendi değerlendirmesi içindir; rakibi kötülemek, yanıltıcı karşılaştırmalı reklam ya da rakip yorumcularına ulaşmak için kullanılamaz.",
        "Yorumlardaki kişisel veriler kopyalanıp saklanmaz ve paylaşılmaz; yapay zekâ önerileri özet ve tavsiye niteliğindedir.",
      ] },
      { h: "Sınırlar" },
      { table: { head: ["", "Growth", "Pro", "Enterprise"], rows: [
        ["Rakip sayısı", "5", "10", "Sınırsız"],
        ["Haftalık ekleme hakkı", "5", "10", "Sınırsız"],
        ["Günlük yeni arama", "10", "10", "10"],
        ["Güncelleme", "Haftada 1", "Haftada 1", "Haftada 1"],
        ["Geçmiş", "12 hafta", "12 hafta", "12 hafta"],
      ] } },
      { h: "Rakip ekleme" },
      { steps: [
        "Rakip ekle'ye basın. Adresinize yakın, aynı türden işletmeler öneri olarak listelenir.",
        "Aradığınız işletme önerilerde yoksa adını yazıp arayın. Yalnız işletmenizin ve şubelerinizin şehirlerinde aranır.",
        "Sonuç satırındaki Ekle'ye basın. Puan, yorum sayısı ve son yorumlar o anda gelir.",
      ] },
      { tip: "Aynı aramayı 24 saat içinde tekrar açmak hakkınızdan düşmez." },
      { warning: "Rakip silmek ekleme hakkını geri vermez. Haftalık hak dolunca düğmede \"Haftalık sınır doldu\", bütün yerler doluyken \"Rakip sınırı doldu\" yazar ve arama yapılamaz." },
      { h: "Güncelleme ve yapay zekâ önerileri" },
      { ul: [
        "Puan ve yorum sayısı haftada bir kendiliğinden yenilenir; sayfanın üstünde sonraki güncellemeye kalan gün yazar. Elle güncelleme yoktur.",
        "Yapay zekâ önerileri en az 3 rakiple, haftada bir hazırlanır. Rakip ekleyip çıkarmak yeni öneri üretmez.",
        "30 gün boyunca kimse giriş yapmazsa güncelleme durur; ilk girişten sonra yeniden başlar.",
        "Paketiniz düşerse yeni sınırı aşan, en son eklenen rakipler kaldırılır.",
      ] },
      { h: "Neler karşılaştırılmaz" },
      { p: "Rakiplerin yanıt oranı ve şikâyet konuları Google tarafından paylaşılmadığı için karşılaştırılmaz. Kendi değerleriniz bağlı Google İşletme Profili'nizden gelir." },
    ],
    actions: [{ label: "Rakip analizi", href: "/dashboard/analytics/competitors" }],
    related: ["analizler-rehberi", "paketler-ve-limitler"],
  },
  {
    slug: "rapor-olusturma",
    category: "analytics",
    title: "Rapor oluşturma ve PDF dışa aktarma",
    summary: "Marka ve şube raporlarını dönem seçerek oluşturur, PDF olarak indirir veya zamanlanmış gönderim kurarsınız.",
    minutes: 3,
    keywords: "rapor pdf dışa aktar zamanlanmış rapor haftalık aylık",
    blocks: [
      { steps: [
        "Raporlar > Rapor oluştur'u açın.",
        "Rapor türünü (marka, şube veya özel), dönemi ve şube kapsamını seçin.",
        "Özet, trend ve risk bölümlerini önizleyin.",
        "PDF olarak dışa aktarın veya Zamanlanmış raporlar'dan düzenli gönderim kurun.",
      ] },
      { h: "Paketlere göre PDF hakları" },
      { table: { head: ["Paket", "PDF rapor"], rows: [
        ["Free Trial", "Yok"],
        ["Starter", "Günlük ve haftalık"],
        ["Growth", "Günlük, haftalık ve aylık"],
        ["Pro", "Tüm raporlar"],
        ["Enterprise", "Özel raporlar ve kurumsal format"],
      ] } },
    ],
    actions: [{ label: "Raporlar", href: "/dashboard/reports" }],
    related: ["analizler-rehberi", "paketler-ve-limitler"],
  },

  /* ------------------------------------------------------ Şubeler ve ekip */
  {
    slug: "sube-yonetimi",
    category: "team",
    title: "Şubeleri yönetme ve karşılaştırma",
    summary: "Şubeler sayfasında lokasyonları puan, yorum hacmi, yanıt süresi ve açık risk üzerinden izler, sorumlu atar ve karşılaştırırsınız.",
    minutes: 2,
    keywords: "şube lokasyon karşılaştır sorumlu atama bağlantı",
    blocks: [
      { ul: [
        "Tüm şubeler: her şubenin puanı, açık riskleri ve öne çıkan sorunu.",
        "Karşılaştırma: şubeleri yan yana değerlendirme.",
        "Atamalar: her şubeye sorumlu yönetici atama.",
        "Bağlantılar: şubenin hangi platform konumlarıyla eşleştiği.",
      ] },
      { p: "Şube sayısı işletme limitinden bağımsızdır. Enterprise pakette bölgesel yapı, franchise yönetimi ve merkez–şube hiyerarşisi desteklenir." },
    ],
    actions: [{ label: "Şubeler", href: "/dashboard/branches" }],
    related: ["roller-ve-yetkiler", "baglanti-sorunlari"],
  },
  {
    slug: "roller-ve-yetkiler",
    category: "team",
    title: "Roller ve yetkiler",
    summary: "Yetkilendirme rollerle yönetilir; her rolün erişebileceği modüller ve şubeler ayrı ayrı belirlenir.",
    minutes: 3,
    keywords: "rol yetki izin owner admin manager viewer işletme sahibi yönetici şube yöneticisi görüntüleyici",
    blocks: [
      { table: { head: ["Rol", "Yetki kapsamı"], rows: [
        ["Owner (işletme sahibi)", "Faturalandırma dahil tüm yetkiler: kullanıcı ve paket yönetimi, entegrasyonlar, AI ayarları"],
        ["Admin", "Kullanıcı, şube ve entegrasyon yönetimi; faturayı yalnız görüntüler"],
        ["Manager", "Atandığı şubelerde yorum yanıtlama, raporlar ve risk takibi"],
        ["Viewer", "Atandığı kapsamı yalnız görüntüler; yanıt yayınlayamaz"],
      ] } },
      { p: "Özel roller Ekip & Roller > Roller sekmesinden oluşturulur. Rol değişiklikleri denetim kayıtlarına yazılır." },
    ],
    actions: [{ label: "Ekip & Roller", href: "/dashboard/team#roles" }],
    related: ["ekip-uyesi-davet", "sube-yonetimi"],
  },
  {
    slug: "ekip-uyesi-davet",
    category: "team",
    title: "Ekip üyesi davet etme",
    summary: "Ekip üyelerini e-posta ile davet eder, davet sırasında rolünü ve erişebileceği şubeleri seçersiniz.",
    minutes: 2,
    keywords: "davet ekip üyesi kullanıcı ekle e-posta şube kapsamı",
    blocks: [
      { steps: [
        "Ekip & Roller > Davetler'i açın ve Davet gönder'i seçin.",
        "E-posta adresini, rolü ve şube kapsamını belirleyin.",
        "Davet gönderildiğinde bekleyen davetler listesinde görünür; süresi dolanları yeniden gönderebilirsiniz.",
      ] },
      { table: { head: ["Paket", "Kullanıcı sayısı"], rows: [["Free Trial", "1"], ["Starter", "1"], ["Growth", "3"], ["Pro", "10"], ["Enterprise", "Sınırsız"]] } },
      { tip: "Enterprise dışındaki ücretli paketlerde ek kullanıcı başına aylık 4,90 USD ile kapasiteyi artırabilirsiniz." },
    ],
    actions: [{ label: "Ekip & Roller", href: "/dashboard/team" }],
    related: ["roller-ve-yetkiler", "isletmeye-katilma", "paketler-ve-limitler"],
  },

  /* --------------------------------------------------- Abonelik ve fatura */
  {
    slug: "paketler-ve-limitler",
    category: "billing",
    title: "Paketler ve kullanım limitleri",
    summary: "Her paket aylık AI yanıt hakkı, yönetilebilecek işletme ve kullanıcı sayısıyla tanımlanır.",
    minutes: 3,
    keywords: "paket fiyat limit starter growth pro enterprise free trial deneme ai yanıt hakkı",
    blocks: [
      { table: { head: ["Paket", "Aylık AI yanıt", "İşletme", "Kullanıcı", "Aylık fiyat"], rows: [
        ["Free Trial", "10 (toplam)", "1", "1", "Ücretsiz · 14 gün"],
        ["Starter", "300", "1", "1", "19,90 USD"],
        ["Growth", "750", "2", "3", "39,90 USD"],
        ["Pro", "2.000", "10", "10", "59,90 USD"],
        ["Enterprise", "İşletmeye özel", "Özel", "Sınırsız", "Teklif"],
      ] } },
      { h: "Deneme süresi" },
      { p: "Free Trial 14 gün ve toplam 10 AI yanıt hakkıyla sınırlıdır; hangisi önce dolarsa deneme o noktada sona erer. Deneme sırasında gelişmiş analiz raporları, yıllık analizler, rakip analizleri ve kurumsal modüller kapalıdır." },
      { tip: "Yıllık ödemede yaklaşık %20 indirim uygulanır." },
    ],
    actions: [{ label: "Planlar", href: "/dashboard/billing/plans" }, { label: "Kullanım", href: "/dashboard/billing/usage" }],
    related: ["paket-degistirme", "fatura-ve-odeme"],
  },
  {
    slug: "paket-degistirme",
    category: "billing",
    title: "Paket nasıl yükseltilir veya düşürülür?",
    summary: "Yükseltme anında geçerli olur ve kalan tutar orantılı yansıtılır; düşürme ise mevcut dönemin sonunda uygulanır.",
    minutes: 2,
    keywords: "paket yükselt düşür upgrade downgrade prorata plan değiştir",
    blocks: [
      { steps: [
        "Abonelik & Faturalandırma > Planlar'ı açın.",
        "Geçmek istediğiniz paketi seçin ve özet ekranını kontrol edin.",
        "Onayladığınızda yükseltme hemen, düşürme dönem sonunda uygulanır.",
      ] },
      { ul: [
        "Yükseltme: yeni limitler ve modüller anında açılır; kullanılmayan süre orantılı (prorata) olarak yeni pakete yansır.",
        "Düşürme: mevcut paket dönem sonuna kadar kullanılmaya devam eder.",
        "Enterprise: geçiş için satış ekibiyle görüşme yapılır.",
      ] },
      { tip: "Paket değişikliğinde hiçbir veri silinmez; işletme bilgileri, şubeler, roller, marka tonu ve geçmiş yanıtlar korunur." },
    ],
    actions: [{ label: "Planlar", href: "/dashboard/billing/plans" }],
    related: ["paketler-ve-limitler", "abonelik-iptali"],
  },
  {
    slug: "abonelik-iptali",
    category: "billing",
    title: "Abonelik nasıl iptal edilir? İade koşulları",
    summary: "İptal ile otomatik yenileme durur; ödenmiş dönemin sonuna kadar tüm haklarınız korunur.",
    minutes: 3,
    keywords: "iptal abonelik iade cayma para iadesi yıllık aylık",
    blocks: [
      { steps: [
        "Abonelik & Faturalandırma > Plan özeti'ni açın ve sayfanın altındaki Abonelik değişiklikleri bölümüne inin.",
        "Aboneliği iptal et'i seçin ve nedeni belirtin.",
        "Otomatik yenileme durur; dönem sonunda ücretli özellikler kapanır.",
      ] },
      { h: "İade koşulları" },
      { ul: [
        "Aylık abonelik: dönem içindeki iptallerde kullanılmayan günler için iade yapılmaz.",
        "Yıllık abonelik: satın almadan itibaren 14 gün içinde ve anlamlı kullanım yoksa tam iade; kullanım varsa kullanılan aylar düşülerek orantılı iade.",
        "Çift tahsilat veya hatalı tutar: tespit edildiği anda tam iade edilir.",
      ] },
    ],
    actions: [{ label: "Abonelik", href: "/dashboard/billing#subscription" }, { label: "İptal ve iade koşulları", href: "/legal/iptal-iade-cayma" }],
    related: ["paket-degistirme", "fatura-ve-odeme"],
  },
  {
    slug: "fatura-ve-odeme",
    category: "billing",
    title: "Fatura dönemi, yenileme ve ödeme",
    summary: "Abonelikler otomatik yenilenir; fatura tarihi aboneliği başlattığınız gündür.",
    minutes: 2,
    keywords: "fatura ödeme yöntemi kart yenileme tarih yıllık aylık indirim",
    blocks: [
      { ul: [
        "Fatura tarihi: 8 Mart'ta başlayan aylık abonelik her ayın 8'inde yenilenir.",
        "Otomatik yenileme: dönem sonunda kayıtlı ödeme yönteminden tahsil edilir.",
        "Yıllık ödeme: tek ödemeyle 12 ay; yaklaşık %20 indirim.",
      ] },
      { p: "Faturalarınızı ve ödeme geçmişinizi Abonelik & Faturalandırma altındaki Faturalar ve Ödemeler sekmelerinde görürsünüz." },
      { warning: "Ödeme alınamazsa abonelik hemen kapanmaz; sizi bilgilendirir ve ödeme yönteminizi güncellemeniz için süre tanırız." },
    ],
    actions: [{ label: "Faturalar ve ödeme", href: "/dashboard/billing/invoices" }],
    related: ["abonelik-iptali", "paketler-ve-limitler"],
  },

  /* ------------------------------------------------------ Hesap ve güvenlik */
  {
    slug: "hesap-ve-isletme-farki",
    category: "account",
    title: "Kişisel hesap ile işletme ayarları arasındaki fark",
    summary: "Hesabım sizin kişisel ayarlarınızdır; Şirket ayarları ise işletmenin tüm ekibi için geçerlidir.",
    minutes: 2,
    keywords: "hesabım şirket ayarları fark kişisel işletme",
    blocks: [
      { table: { head: ["Hesabım (kişisel)", "Şirket ayarları (işletme)"], rows: [
        ["Profil, e-posta, telefon", "İşletme profili ve logo"],
        ["Şifre, 2 adımlı doğrulama, oturumlar", "Ekip için güvenlik politikası"],
        ["Kişisel bildirimler", "Ekip bildirimleri"],
        ["Dil ve görünüm", "Marka tonu, yanıt ve AI kuralları"],
        ["İşletmelerim", "Abonelik ve faturalandırma işletmeye aittir"],
      ] } },
    ],
    actions: [{ label: "Hesabım", href: "/account" }, { label: "Şirket ayarları", href: "/dashboard/settings" }],
    related: ["iki-adimli-dogrulama", "bildirim-ayarlari"],
  },
  {
    slug: "iki-adimli-dogrulama",
    category: "account",
    title: "2 adımlı doğrulama ve açık oturumlar",
    summary: "Hesabınızı ikinci bir doğrulama adımıyla korur, tanımadığınız cihazlardaki oturumları kapatırsınız.",
    minutes: 2,
    keywords: "2fa iki adımlı doğrulama oturum cihaz güvenlik şifre değiştir",
    blocks: [
      { steps: [
        "Hesabım > Güvenlik'i açın.",
        "İki adımlı doğrulamayı açın: şifrenizi girin, doğrulayıcı uygulamayla (Google Authenticator, Microsoft Authenticator, 1Password) QR kodu tarayın ve 6 haneli kodu girin.",
        "Gösterilen 10 kurtarma kodunu güvenli bir yerde saklayın; telefonunuza erişemezseniz bu kodlarla giriş yaparsınız.",
        "Açık oturumlar listesinde tanımadığınız cihazları kapatın.",
        "Şüphelendiğiniz bir durumda şifrenizi hemen değiştirin.",
      ] },
    ],
    actions: [{ label: "Güvenlik", href: "/account/security" }],
    related: ["hesap-ve-isletme-farki", "veriler-nerede-saklaniyor"],
  },
  {
    slug: "bildirim-ayarlari",
    category: "account",
    title: "Bildirim türleri ve tercihler",
    summary: "Yeni yorum, düşük puan, riskli yorum, taslak hazır ve yayın sonucu için bildirim alırsınız; hangilerini alacağınızı siz seçersiniz.",
    minutes: 2,
    keywords: "bildirim e-posta uyarı düşük puan riskli yorum haftalık özet",
    blocks: [
      { table: { head: ["Bildirim", "Ne zaman"], rows: [
        ["Yeni yorum", "Panele yeni bir yorum aktarıldığında"],
        ["Düşük puan", "Belirlediğiniz eşiğin (ör. 1–2 yıldız) altında yorum geldiğinde"],
        ["Riskli yorum", "Risk motoru bir yorumu riskli sınıflandırdığında"],
        ["AI yanıtı hazır", "Taslak tamamlandığında"],
        ["Yanıt otomatik yayımlandı", "Otomatik yayın kuralına uyan yanıt Qualytiq kaydına yazıldığında"],
      ] } },
      { p: "Kişisel tercihler Hesabım > Bildirim ayarları'nda, ekip genelindeki bildirimler Şirket ayarları > Ekip bildirimleri'nde yönetilir." },
    ],
    actions: [{ label: "Bildirim ayarları", href: "/account/notifications" }, { label: "Ekip bildirimleri", href: "/dashboard/settings?tab=notifications" }],
    related: ["hesap-ve-isletme-farki"],
  },

  /* ------------------------------------------------------ Veri ve gizlilik */
  {
    slug: "veriler-nerede-saklaniyor",
    category: "data",
    title: "Verilerim nerede ve nasıl saklanıyor?",
    summary: "Verilerinizin sahibi sizsiniz. Kritik veriler şifrelenir, tüm bağlantılar TLS üzerinden kurulur ve her veri türü tanımlı bir süre saklanır.",
    minutes: 3,
    keywords: "veri saklama güvenlik şifreleme tls gizlilik kvkk nerede",
    blocks: [
      { ul: [
        "Yorumlar, yanıtlar, raporlar ve işletme bilgileri size aittir; Qualytiq bu verileri yalnız sizin adınıza işler.",
        "Kullanıcı bilgileri, API anahtarları ve platform bağlantıları güçlü şifrelemeyle korunur; şifreler hiçbir koşulda düz metin tutulmaz.",
        "Tüm veri iletimi TLS ile şifrelidir; otomatik ve şifreli yedekleme yapılır.",
        "Her işletmenin yapay zekâ bağlamı yalnız o hesaba aittir; ortak olan altyapıdır, veri değildir.",
      ] },
      { h: "Saklama süreleri" },
      { p: "Hesap ve işletme verileri hesap açık kaldıkça ve kapanıştan sonra 30 gün saklanır, ardından kalıcı olarak silinir. Güvenlik günlükleri ve fatura kayıtları yasal süreler boyunca tutulur." },
      { tip: "Hangi hizmet sağlayıcılarının veri işlediğini Alt İşleyenler sayfasında görebilirsiniz." },
    ],
    actions: [{ label: "Gizlilik Politikası", href: "/legal/gizlilik-politikasi" }, { label: "Alt işleyenler", href: "/legal/alt-isleyenler" }],
    related: ["verileri-disa-aktarma-ve-silme", "iki-adimli-dogrulama"],
  },
  {
    slug: "verileri-disa-aktarma-ve-silme",
    category: "data",
    title: "Verilerimi dışa aktarma ve hesabımı silme",
    summary: "Hesabım sayfasından verilerinizi JSON olarak dışa aktarabilir, hesabınızı kapatabilir veya veri sahibi başvurusunda bulunabilirsiniz.",
    minutes: 2,
    keywords: "dışa aktar export json hesap sil kapat veri silme başvuru kvkk",
    blocks: [
      { steps: [
        "Hesabım > Hesap bilgisi'ndeki Hesap sahipliği ve veriler bölümüne gidin.",
        "Verileri dışa aktar ile profil, tercih, oturum ve etkinlik kayıtlarınızı indirin.",
        "Hesabı kapatmak için Hesabı sil'i seçin; işletme sahibiyseniz önce sahipliği devredin.",
      ] },
      { p: "KVKK ve GDPR kapsamındaki erişim, düzeltme, silme ve itiraz talepleriniz 30 gün içinde yanıtlanır." },
      { warning: "Silme işlemi geri alınamaz. Kapanıştan sonraki 30 günün sonunda veriler kalıcı olarak silinir." },
    ],
    actions: [{ label: "Hesabım", href: "/account" }, { label: "Veri sahibi başvurusu", href: "/legal/veri-sahibi-basvuru" }],
    related: ["veriler-nerede-saklaniyor"],
  },
];


/*
 * MDS v3.9 ile genişletilen ve güncellenen rehberler (30 Eylül 2026). Aynı slug'a sahip olanlar
 * yukarıdaki temel sürümün yerine geçer; yenileri kendi kategorilerinin sonuna eklenir.
 * Kaynak bölümler: 3.4 AI mimarisi, 3.5 abonelik, 3.6 dashboard modülleri, 3.7 bildirimler,
 * 3.8 entegrasyonlar, 2.4 güvenlik ve veri saklama, 5.24 destek, 5.27–5.28 çok dillilik.
 */
const MDS_ARTICLES: HelpArticle[] = [
  /* ------------------------------------------------------------ Başlarken */
  {
    slug: "deneme-suresi",
    category: "start",
    title: "Free Trial nasıl çalışır?",
    summary: "Deneme 14 gün ve toplam 10 AI yanıtıyla sınırlıdır; hangisi önce dolarsa deneme o anda biter, hesabınız ve verileriniz korunur.",
    minutes: 2,
    keywords: "deneme free trial ücretsiz 14 gün 10 yanıt kredi kartı süre bitti",
    blocks: [
      { p: "Free Trial, Qualytiq'i gerçek yorumlarınız üzerinde ücret ödemeden denemeniz için vardır. Deneme sırasında üretilen yanıtlar ücretli paketlerdeki aynı AI yanıt hattından geçer; kalite farkı yoktur." },
      { h: "Deneme sırasında açık olanlar" },
      { ul: ["Panel ve yorum kuyruğu", "Qualytiq AI ile yanıt oluşturma (toplam 10 yanıt)", "Temel duygu analizi ve analiz panelleri", "Raporlama yapısının önizlemesi"] },
      { h: "Denemede kapalı olanlar" },
      { ul: ["Gelişmiş ve yıllık analiz raporları", "Rakip analizi", "Çoklu kullanıcı ve çok şubeli yönetim", "Enterprise ve kurumsal modüller"] },
      { h: "Deneme bitince" },
      { p: "Hesabınız kapanmaz. Bir paket seçtiğinizde işletme bilgileriniz, ayarlarınız, marka tonunuz ve geçmiş yanıtlarınız olduğu gibi devam eder; yeniden kurulum gerekmez." },
      { warning: "Her işletme Free Trial'dan yalnız bir kez yararlanabilir." },
    ],
    actions: [{ label: "Planlar", href: "/dashboard/billing/plans" }],
    related: ["paketler-ve-limitler", "paket-degistirme", "ilk-gun-kontrol-listesi"],
  },
  {
    slug: "destek-kanallari",
    category: "start",
    title: "Destek kanalları ve yanıt süreleri",
    summary: "Yardım merkezi, Qualytiq AI canlı destek sohbeti ve e-posta destek her pakette açıktır; ekibin ilk yanıt süresi pakete göre değişir.",
    minutes: 2,
    keywords: "destek iletişim e-posta canlı destek yanıt süresi sla ne zaman dönüş",
    blocks: [
      { h: "Kanallar" },
      { ul: [
        "Yardım merkezi: kurulumdan faturaya tüm rehberler.",
        "Qualytiq AI canlı destek: yardım merkezindeki sohbet penceresi; saniyeler içinde yanıt verir, hesabınızdaki verilere erişmez.",
        "E-posta: destek@qualytiq.com adresine yazdığınız talepler destek ekibine ulaşır.",
      ] },
      { h: "Hedeflenen ilk yanıt süresi" },
      { table: { head: ["Paket", "İlk yanıt"], rows: [["Starter", "48 saat"], ["Growth", "24 saat · öncelikli"], ["Pro", "12 saat · öncelikli destek"], ["Enterprise", "SLA kapsamında · hesap yöneticisi"]] } },
      { tip: "Talebinize işletme adınızı, ilgili şubeyi, sorunun görüldüğü sayfa ve zamanı, varsa hata mesajının tam metnini eklemeniz çözümü hızlandırır." },
    ],
    related: ["canli-destek-sohbeti", "paketler-ve-limitler"],
  },
  {
    slug: "qr-nfc-standlar",
    category: "start",
    title: "QR ve NFC masa standları",
    summary: "QR ve NFC standlar müşterinizi yorum bırakmaya yönlendiren fiziksel ürünlerdir; tek seferlik satın alınır ve abonelikten bağımsızdır.",
    minutes: 1,
    keywords: "qr nfc stand masa kartı fiziksel ürün yorum toplama kampanya",
    blocks: [
      { p: "Qualytiq bir donanım şirketi değildir; standlar müşterinin yorum bırakmasını kolaylaştıran yardımcı ürünlerdir. Yalnız dijital platformu kullanmak için stand almanız gerekmez, yalnız stand alan işletmeler de istedikleri zaman abone olabilir." },
      { ul: ["Tek seferlik satın alınır, ayrı bir ürün kalemidir.", "Yapay zekâ, analiz ve panel özellikleri yalnız abonelik kapsamındadır.", "Türkiye lansmanında stand alan işletmelere en düşük pakette 1 ay ücretsiz kullanım sunulur."] },
    ],
    related: ["deneme-suresi", "paketler-ve-limitler"],
  },

  /* ---------------------------------------------------------- Entegrasyonlar */
  {
    slug: "desteklenen-platformlar",
    category: "integrations",
    title: "Hangi platformlar destekleniyor?",
    summary: "İlk sürümün temel entegrasyonu Google İşletme Profili'dir; uygulama mağazaları ve konaklama platformları fazlar hâlinde eklenir.",
    minutes: 2,
    keywords: "platform google play app store tripadvisor booking airbnb zapier facebook instagram whatsapp entegrasyon listesi yol haritası",
    blocks: [
      { table: { head: ["Faz", "Platformlar", "Durum"], rows: [
        ["Faz 1", "Google İşletme Profili", "Destekleniyor"],
        ["Faz 1.5", "Google Play Store, Apple App Store, TripAdvisor, Booking.com, Airbnb", "Planlanan"],
        ["Otomasyon", "Zapier", "Planlanan"],
        ["Faz 2", "Facebook, Instagram, CRM sistemleri, Make, WhatsApp Business", "Yol haritasında"],
      ] } },
      { p: "Tüm entegrasyonlar mümkün olduğunca resmî API'lerle yapılır. Her platform bağımsız bir modül olduğu için yeni entegrasyonlar mevcut verilerinizi etkilemeden eklenir; Enterprise müşterileri yeni entegrasyonlardan öncelikli yararlanır." },
    ],
    actions: [{ label: "Entegrasyonlar", href: "/dashboard/integration" }],
    related: ["google-business-profile-baglama", "webhook-ve-api"],
  },
  {
    slug: "entegrasyon-kayitlari",
    category: "integrations",
    title: "Entegrasyon kayıtlarını okuma",
    summary: "Kayıtlar sayfası panele aktarılan her yorumu kaynak, şube ve zamanla listeler.",
    minutes: 2,
    keywords: "log kayıt aktarım yorum geldi mi kaynak şube",
    blocks: [
      { steps: [
        "Entegrasyonlar > Kayıtlar'ı açın.",
        "Kaynağa (Google, Trustpilot…) ve şubeye göre filtreleyin.",
        "Her satır bir yorum aktarımıdır: kim, kaç yıldız, hangi şube ve ne zaman.",
        "Beklediğiniz bir yorum listede yoksa bağlantı talebinize veya destek ekibine yazın.",
      ] },
      { tip: "Webhook, API ve platform yanıt yayını kayıtları ilgili servisler bağlandığında bu sayfaya eklenecek." },
    ],
    actions: [{ label: "Entegrasyonlar", href: "/dashboard/integration" }],
    related: ["baglanti-sorunlari", "webhook-ve-api"],
  },
  {
    slug: "webhook-ve-api",
    category: "integrations",
    title: "Webhook bildirimleri",
    summary: "Webhook'lar yeni yorum, yanıt ve risk olaylarını sistemlerinize anlık iletir.",
    minutes: 2,
    keywords: "api webhook anahtar geliştirici crm erp entegrasyon otomasyon enterprise",
    blocks: [
      { h: "Webhook olayları" },
      { ul: ["review.created: yeni yorum geldi", "reply.generated: AI yanıtı oluşturuldu", "reply.published: yanıt yayımlandı", "review.risk_detected: riskli yorum tespit edildi", "integration.failed: entegrasyon hatası"] },
      { p: "Webhook sayesinde sistemleriniz sürekli sorgu yapmadan olaylardan haberdar olur. Teslim edilemeyen olaylar yeniden denenir ve Entegrasyon kayıtları'nda görünür." },
      { warning: "CRM, ERP, WhatsApp Business gibi özel entegrasyonlar Enterprise paketinde sunulur." },
    ],
    actions: [{ label: "Webhook ayarları", href: "/dashboard/settings?tab=api" }, { label: "Enterprise", href: "/dashboard/billing/enterprise" }],
    related: ["entegrasyon-kayitlari", "desteklenen-platformlar"],
  },

  /* ---------------------------------------------------------------- Yorumlar */
  {
    slug: "dil-destegi",
    category: "reviews",
    title: "Farklı dillerdeki yorumlar",
    summary: "Qualytiq yorumun dilini otomatik tespit eder ve yanıtı aynı dilde hazırlar; karışık dilli yorumlarda baskın dil esas alınır.",
    minutes: 2,
    keywords: "dil yabancı dil ingilizce almanca arapça çeviri karışık dil yanıt dili 12 dil",
    blocks: [
      { p: "Desteklenen diller: Türkçe, İngilizce, Almanca, Fransızca, İspanyolca, İtalyanca, Hollandaca, Japonca, Korece, Arapça, Brezilya Portekizcesi ve Rusça." },
      { h: "Nasıl çalışır?" },
      { ul: [
        "Dil, yalnız karakterlere değil kelime yapısına ve bağlama bakılarak belirlenir; emoji dili belirlemez.",
        "“Harikaydı. Staff was amazing.” gibi karışık yorumlarda baskın dil seçilir ve yanıt o dilde yazılır.",
        "“cok guzeldi”, “tşk” gibi yazım hataları ve kısaltmalar normalize edilerek anlaşılır.",
        "Çok kısa veya belirsiz yorumlarda dil güveni düşer; bu, taslağın güven puanına yansır.",
      ] },
      { tip: "Şirket ayarları > Dil ve bölge'de varsayılan yanıt dilini ve yanıt verilecek dilleri seçebilirsiniz. Kapalı dillerdeki yorumlar manuel yanıt kuyruğuna düşer." },
    ],
    actions: [{ label: "Dil ve bölge", href: "/dashboard/settings?tab=localization" }],
    related: ["ai-yanit-hatti", "dil-ve-bolge-ayarlari"],
  },

  /* ------------------------------------------------------------- AI Yanıtlar */
  {
    slug: "ai-yanit-hatti",
    category: "ai-replies",
    title: "Bir yorum yanıta nasıl dönüşür? AI yanıt hattı",
    summary: "Her yorum; güvenlik kontrolü, sınıflandırma, karar, üretim, güvenlik incelemesi ve doğallaştırma aşamalarından geçer.",
    minutes: 4,
    keywords: "pipeline yanıt hattı aşamalar güvenlik sınıflandırma karar motoru safety review humanizer nano advanced",
    blocks: [
      { steps: [
        "Güvenlik katmanı: metin temizlenir; bağlantı, e-posta, telefon, spam ve komut enjeksiyonu girişimleri ayıklanır. Bu aşamada henüz model çalışmaz.",
        "Sınıflandırma: dil, duygu, konu, risk ve karmaşıklık belirlenir; güven puanı hesaplanır.",
        "Karar: yorumun hafif modelle mi, gelişmiş modelle mi yanıtlanacağına veya insan incelemesine mi gideceğine karar verilir.",
        "Üretim: gelişmiş model marka tonunu, ayarları, bilgi bankasını ve sektör bilgisini bağlam olarak kullanır.",
        "Güvenlik incelemesi: yanlış vaat, hukuki risk ve doğrulanmamış bilgi kontrol edilir; reddedilirse bir kez yeniden üretilir.",
        "Doğallaştırma: kalıp ifadeler azaltılır, teşekkür ve yeniden davet tercihleriniz uygulanır.",
      ] },
      { p: "Tüm aşamaları geçen yanıt onayınıza sunulur. Herhangi bir aşamada güvenli sonuç üretilemezse otomatik yanıt durur, yorum riskli olarak işaretlenir ve gerekçesiyle birlikte incelemeye düşer." },
      { tip: "Basit teşekkür yorumları hızlı yoldan, karmaşık veya riskli yorumlar ayrıntılı yoldan işlenir. Bu yaklaşım hem hızı hem de kaliteyi korur." },
    ],
    actions: [{ label: "AI Yanıtlar", href: "/dashboard/ai" }],
    related: ["ai-yanit-olusturma", "guven-puani", "ai-sinirlari"],
  },
  {
    slug: "ai-sinirlari",
    category: "ai-replies",
    title: "Yapay zekânın asla yapmadığı şeyler",
    summary: "Bazı davranışlar sistem seviyesinde engellidir ve hiçbir ayarla açılamaz; amaç işletmenizi yanlış bir yanıttan korumaktır.",
    minutes: 2,
    keywords: "yasaklı davranış sınır güvenlik yalan vaat indirim hukuki tıbbi politik",
    blocks: [
      { ul: [
        "Gerçek olmayan bilgi üretmek veya işletme adına yalan söylemek",
        "Müşteriyi suçlamak ya da tartışmaya girmek",
        "Hakaret veya ayrımcı ifade kullanmak",
        "Politik veya dini görüş bildirmek, rakip işletmeleri kötülemek",
        "Emin olunmayan bilgiyi kesinmiş gibi yazmak",
        "Hukuki, tıbbi veya finansal tavsiye vermek",
        "Sahte indirim veya kampanya vaat etmek",
      ] },
      { p: "Karar önceliği sırasıyla güvenlik, doğruluk, müşteri memnuniyeti, marka tonu ve kısalıktır. Bir yorum bu kurallar içinde güvenle yanıtlanamıyorsa taslak üretilmez, yorum insan incelemesine yönlendirilir." },
    ],
    actions: [{ label: "AI kuralları", href: "/dashboard/settings?tab=ai" }],
    related: ["ai-yanit-hatti", "yanitlar-otomatik-mi-yayinlaniyor"],
  },
  {
    slug: "bilgi-bankasi-ve-ozel-talimatlar",
    category: "ai-replies",
    title: "Bilgi bankası ve özel talimatlar",
    summary: "Bilgi bankası yapay zekânın başvurduğu doğrulanmış işletme bilgisidir; özel talimatlar ise kuruma özel yazım kurallarıdır.",
    minutes: 3,
    keywords: "bilgi bankası sss menü iade teslimat rezervasyon doküman özel talimat terminoloji context engine",
    blocks: [
      { h: "Bilgi bankası" },
      { p: "SSS, hizmet açıklamaları, teslimat ve iade politikaları, rezervasyon kuralları, menü ve katalog gibi bilgileri buraya eklersiniz. Yapay zekâ doğrulanmamış bilgi üretmek yerine yalnız gerektiğinde bu kayıtları referans alır." },
      { steps: ["Şirket ayarları > Bilgi bankası'nı açın.", "Kayıt ekle ile türü, başlığı ve içeriği girin.", "Menü veya politika belgelerinizi Doküman yükle ile ekleyin."] },
      { h: "Özel talimatlar" },
      { p: "Vurgulanacak konular, kaçınılacak ifadeler, sektöre özgü terimler ve iletişim prensiplerini tanımlarsınız. Bu bölüm yalnız Owner ve Admin rollerine açıktır." },
      { warning: "Özel talimatlar yasaklı davranışları ve güvenlik kurallarını değiştiremez." },
    ],
    actions: [{ label: "Bilgi bankası", href: "/dashboard/settings?tab=knowledge" }, { label: "Özel talimatlar", href: "/dashboard/settings?tab=instructions" }],
    related: ["marka-tonu-ayarlama", "ai-hafizasi"],
  },
  {
    slug: "ai-hafizasi",
    category: "ai-replies",
    title: "AI hafızası neyi öğrenir?",
    summary: "AI hafızası, izin verdiğiniz ölçüde onayladığınız ve düzenlediğiniz yanıtlardan işletmenizin yazım tercihlerini öğrenir.",
    minutes: 2,
    keywords: "ai memory hafıza öğrenme tercih düzenleme sıfırla",
    blocks: [
      { p: "Öğrenilebilen tercihler: iletişim tonu, ortalama yanıt uzunluğu, resmiyet, teşekkür alışkanlığı, yeniden davet kullanımı, hitap şekli ve tercih ettiğiniz veya kaçındığınız ifadeler." },
      { h: "Sınırlar" },
      { ul: ["Sizin adınıza yeni politika veya kural oluşturmaz.", "Güvenlik kurallarını ve açıkça tanımladığınız tercihleri değiştirmez.", "Öğrenme verisi yalnız sizin işletmenize aittir; başka işletmelerin yanıtlarında kullanılmaz."] },
      { tip: "Şirket ayarları > AI kuralları'nda hangi kaynaklardan öğrenileceğini seçebilir veya öğrenilenleri sıfırlayabilirsiniz." },
    ],
    actions: [{ label: "AI kuralları", href: "/dashboard/settings?tab=ai" }],
    related: ["bilgi-bankasi-ve-ozel-talimatlar", "marka-tonu-ayarlama"],
  },

  /* ------------------------------------------------------ Qualytiq AI asistanı */
  {
    slug: "qualytiq-ai-asistani",
    category: "assistant",
    title: "Qualytiq AI asistanı ne yapabilir?",
    summary: "Panel içindeki Qualytiq AI verilerinizi sorgular, ayarlarınızı değiştirir ve ilgili sayfaları yanıtın altına buton olarak ekler; kritik işlemleri size bırakır.",
    minutes: 3,
    keywords: "asistan sohbet chat qualytiq ai soru sor buton yönlendirme yetki",
    blocks: [
      { h: "Sorabileceğiniz şeyler" },
      { ul: ["“Kritik yorumlar neler?”", "“Beşiktaş şubesi nasıl gidiyor?”", "“Paket kullanımım ne durumda?”", "“Marka tonunu nereden değiştiririm?”"] },
      { h: "Yaptırabileceğiniz işlemler" },
      { ul: [
        "Bir sayfayı açmak veya yorumu AI Yanıtlar'da açmak",
        "Temayı, dili, saat dilimini, tarih ve saat biçimini değiştirmek",
        "Özet e-postası, sessiz saatler ve risk e-postası tercihlerini güncellemek",
        "Profil alanlarınızı güncellemek",
      ] },
      { h: "Yönlendirme butonları" },
      { p: "Bir sayfa, ayar veya rehberden söz ettiğinde asistan yanıtın altına buton ekler; tıklamadıkça hiçbir yere gidilmez." },
      { h: "Size bıraktığı işlemler" },
      { p: "Yanıt yayımlama, silme, ödeme, plan değişikliği veya iptal, şifre ve iki adımlı doğrulama, ekip yetkileri, entegrasyon kaldırma ve hesap silme asistana kapalıdır. Bu isteklerde adımları anlatır ve ilgili sayfayı buton olarak verir." },
      { warning: "Mesajlarınız ve yanıt için gereken sınırlı hesap bağlamı yapay zekâ sağlayıcısına (OpenAI) iletilir. Ayrıntılar Yapay Zekâ Şeffaflık Bildirimi'nde." },
    ],
    actions: [{ label: "Qualytiq AI'ı aç", href: "/dashboard/chat" }, { label: "AI şeffaflık", href: "/legal/yapay-zeka-seffaflik" }],
    related: ["canli-destek-sohbeti", "yanitlar-otomatik-mi-yayinlaniyor"],
  },
  {
    slug: "canli-destek-sohbeti",
    category: "assistant",
    title: "Yardım merkezindeki canlı destek sohbeti",
    summary: "Yardım merkezinin sağ altındaki Canlı destek penceresi Qualytiq AI ile konuşmanızı sağlar; yalnız ürün desteği verir ve hesap verilerinize erişmez.",
    minutes: 2,
    keywords: "canlı destek chat sohbet yardım merkezi ai destek arama bulunamadı",
    blocks: [
      { p: "Canlı destek, panel içindeki Qualytiq AI ile aynı üslupta çalışır; yanıtlarını yardım merkezindeki rehberlere dayandırır ve ilgili rehberi veya panel sayfasını buton olarak ekler." },
      { h: "Neleri yapar, neleri yapmaz?" },
      { table: { head: ["Yapar", "Yapmaz"], rows: [
        ["Özellik, paket, fiyat ve politika sorularını yanıtlar", "Yorumlarınızı, şubelerinizi veya raporlarınızı okumaz"],
        ["Adım adım kurulum ve sorun giderme anlatır", "Hesabınızda veya ayarlarınızda değişiklik yapmaz"],
        ["İlgili rehbere ve panel sayfasına buton verir", "Kişisel ve işletme bilgilerinizi görmez"],
      ] } },
      { tip: "Aramada sonuç bulamazsanız Qualytiq AI'a sor seçeneği sorunuzu doğrudan sohbete taşır. Hesabınıza özel sorular için panel içindeki Qualytiq AI'ı kullanın." },
    ],
    actions: [{ label: "Panel içindeki Qualytiq AI", href: "/dashboard/chat" }],
    related: ["qualytiq-ai-asistani", "destek-kanallari"],
  },

  /* -------------------------------------------------- Analizler ve raporlar */
  {
    slug: "rapor-olusturma",
    category: "analytics",
    title: "Rapor oluşturma ve PDF dışa aktarma",
    summary: "Rapor türünü, dönemi, kapsamı, filtreleri ve bölümleri seçerek marka, şube veya özel rapor oluşturur; PDF olarak indirir ve arşivlersiniz.",
    minutes: 4,
    keywords: "rapor pdf dışa aktar marka raporu şube raporu dönem karşılaştırma bölümler şablon arşiv",
    blocks: [
      { steps: [
        "Raporlar > Rapor oluştur'u açın; isterseniz hazır şablonlardan biriyle başlayın.",
        "Rapor türünü seçin: Marka (tüm organizasyon), Şube (tek şube, diğerleriyle kıyaslı) veya Özel.",
        "Dönemi seçin: bugün, dün, son 7 veya 30 gün, bu ay, geçen ay, bu yıl, geçen yıl ya da özel tarih aralığı.",
        "Karşılaştırma (önceki dönem veya geçen yılın aynı dönemi), şube, platform ve duygu filtrelerini belirleyin.",
        "Bölümleri işaretleyin: yönetici özeti, KPI'lar, puan analizi, platform dağılımı, duygu, AI performansı, risk, trendler ve daha fazlası.",
        "Raporu oluşturun; PDF indirilir, rapor arşivine eklenir ve isterseniz ekip üyelerine gönderilir.",
      ] },
      { h: "Paketlere göre PDF hakları" },
      { table: { head: ["Paket", "PDF rapor"], rows: [["Free Trial", "Yok"], ["Starter", "Günlük ve haftalık"], ["Growth", "Günlük, haftalık ve aylık"], ["Pro", "Tüm raporlar (yıllık dahil)"], ["Enterprise", "Özel raporlar ve kurumsal format"]] } },
      { tip: "Excel dışa aktarım ve otomatik (zamanlanmış) raporlar planlanan özelliklerdir." },
    ],
    actions: [{ label: "Rapor oluştur", href: "/dashboard/reports" }, { label: "Rapor arşivi", href: "/dashboard/reports/archive" }],
    related: ["analizler-rehberi", "paketler-ve-limitler"],
  },
  {
    slug: "sube-karsilastirma",
    category: "analytics",
    title: "Şubeleri karşılaştırma",
    summary: "Şube karşılaştırma ekranı şubeleri aynı ölçütlerle sıralar, iki şubeyi on ölçütte yan yana koyar ve iyileştirme önerileri sunar.",
    minutes: 3,
    keywords: "şube karşılaştır sıralama en iyi şube yanıt süresi memnuniyet risk etiket franchise",
    blocks: [
      { ul: [
        "Filtreler: bölge ve etiket (Merkez Şube, Premium Lokasyon, Pilot Şube, Franchise).",
        "Öne çıkanlar: en yüksek puan, en çok yorum, en hızlı yanıt, en yüksek memnuniyet ve en çok açık risk.",
        "Sıralama: puan, yorum, yanıt süresi, memnuniyet, AI yanıt oranı veya açık riske göre.",
        "İkili karşılaştırma: A ve B şubesini puandan aktif entegrasyona kadar on ölçütte kıyaslar.",
        "Trend, platform bazında puan, risk kategorileri ve öne çıkan konular.",
      ] },
      { tip: "Önerilen aksiyonlar başarılı şubenin uygulamalarını diğerine taşımanıza yardımcı olur; ilgili yorumlara ve Risk & Kalite'ye tek tıkla geçebilirsiniz." },
    ],
    actions: [{ label: "Şube karşılaştırma", href: "/dashboard/branches/compare" }],
    related: ["sube-yonetimi", "analizler-rehberi"],
  },

  /* ------------------------------------------------------- Abonelik ve fatura */
  {
    slug: "paketler-ve-limitler",
    category: "billing",
    title: "Paketler ve kullanım limitleri",
    summary: "Her paket aylık AI yanıt hakkı, yönetilebilecek işletme ve kullanıcı sayısı, analiz derinliği ve destek süresiyle tanımlanır.",
    minutes: 3,
    keywords: "paket fiyat limit starter growth pro enterprise free trial deneme ai yanıt hakkı kullanıcı işletme usd",
    blocks: [
      { table: { head: ["Paket", "Aylık AI yanıt", "İşletme", "Kullanıcı", "Aylık fiyat"], rows: [
        ["Free Trial", "10 (toplam)", "1", "1", "Ücretsiz · 14 gün"],
        ["Starter", "300", "1", "1", "19,90 USD"],
        ["Growth", "750", "2", "3", "39,90 USD"],
        ["Pro", "2.000", "10", "10", "59,90 USD"],
        ["Enterprise", "İşletmeye özel", "Sınırsız", "Sınırsız", "Teklif"],
      ] } },
      { h: "Analizler" },
      { table: { head: ["Analiz", "Starter", "Growth", "Pro", "Enterprise"], rows: [
        ["Günlük ve haftalık", "Var", "Var", "Var", "Var"],
        ["Aylık", "—", "Var", "Var", "Var"],
        ["Yıllık analiz", "—", "—", "Var", "Var"],
        ["Rakip analizi", "—", "5 rakip", "10 rakip", "Sınırsız"],
      ] } },
      { ul: [
        "Yıllık ödeme 12 ay yerine 10 aylık ücrettir (yaklaşık %20 avantaj).",
        "Enterprise dışındaki ücretli paketlerde ek kullanıcı aylık 4,90 USD'dir.",
        "Fiyatlar USD'dir; Türk lirasıyla ödemede işlem anındaki kur uygulanır.",
      ] },
    ],
    actions: [{ label: "Planlar", href: "/dashboard/billing/plans" }, { label: "Kullanım", href: "/dashboard/billing/usage" }],
    related: ["kullanim-limitleri-ve-asim", "paket-degistirme", "deneme-suresi"],
  },
  {
    slug: "kullanim-limitleri-ve-asim",
    category: "billing",
    title: "Limite yaklaşınca ne olur?",
    summary: "Kullanımınız gerçek zamanlı izlenir; %80 ve %100 eşiklerinde bildirim alırsınız ve dilerseniz tek tıkla yükseltirsiniz.",
    minutes: 2,
    keywords: "limit aşımı kota doldu ai yanıt hakkı bitti kullanım uyarı yenileme",
    blocks: [
      { ul: [
        "Abonelik & Faturalandırma > Kullanım & limitler'de AI yanıt, işletme, kullanıcı ve şube kullanımını görürsünüz.",
        "Limit yaklaştığında uygulama içi ve e-posta bildirimi gelir; eşiği Şirket ayarları > AI kuralları'nda değiştirebilirsiniz.",
        "AI yanıt hakkı dolduğunda manuel yanıt yazmaya devam edebilirsiniz; haklar sonraki fatura döneminde yenilenir.",
        "Yükseltmede yeni limitler anında açılır ve verileriniz korunur.",
      ] },
      { tip: "Kullanımınız düzenli olarak sınıra yaklaşıyorsa sistem uygun paketi önerir. Öneri kullanım verinize dayanır, satın alma zorunluluğu yoktur." },
    ],
    actions: [{ label: "Kullanım & limitler", href: "/dashboard/billing/usage" }],
    related: ["paketler-ve-limitler", "paket-degistirme"],
  },
  {
    slug: "fatura-ve-odeme",
    category: "billing",
    title: "Fatura dönemi, yenileme ve ödeme",
    summary: "Abonelikler otomatik yenilenir; fatura tarihi aboneliği başlattığınız gündür ve ödeme alınamazsa hizmet hemen kesilmez.",
    minutes: 3,
    keywords: "fatura ödeme yöntemi kart yenileme tarih yıllık aylık başarısız ödeme kur usd tl",
    blocks: [
      { ul: [
        "Fatura tarihi: 8 Mart'ta başlayan aylık abonelik her ayın 8'inde yenilenir; yıllıkta aynı tarih yıllık yenilemedir.",
        "Otomatik yenileme: dönem sonunda varsayılan ödeme yönteminden tahsil edilir; dilediğinizde kapatabilirsiniz.",
        "Fatura kalemleri: plan ücreti ve varsa ek kullanıcılar ayrı satırlarda görünür.",
        "Kur: fiyatlar USD'dir; Türk lirasıyla ödemede işlem anındaki kur uygulanır ve bu fiyat değişikliği sayılmaz.",
      ] },
      { h: "Ödeme alınamazsa" },
      { p: "Sizi bilgilendiririz ve ödeme yönteminizi güncellemeniz için ek süre tanırız. Bu süre sonunda ödeme hâlâ alınamazsa abonelik plan kurallarına göre askıya alınabilir." },
      { warning: "Kart bilgileri Qualytiq sunucularında saklanmaz; ödemeler PCI DSS standartlarına uygun ödeme sağlayıcısında işlenir. Faturalar 10 yıl saklanır." },
    ],
    actions: [{ label: "Faturalar ve ödeme", href: "/dashboard/billing/invoices" }],
    related: ["abonelik-iptali", "fiyat-korumasi-ve-kur"],
  },
  {
    slug: "fiyat-korumasi-ve-kur",
    category: "billing",
    title: "Fiyat değişikliği ve fiyat koruması",
    summary: "Fiyat değişiklikleri en az 30 gün önce duyurulur; ilk 12 ayda gelen abonelere 12 ay fiyat koruması uygulanır.",
    minutes: 2,
    keywords: "fiyat artışı zam fiyat koruması kampanya kur farkı bildirim",
    blocks: [
      { ul: [
        "Bildirim: değişiklik yürürlüğe girmeden en az 30 gün önce e-posta ve panelden duyurulur.",
        "Aylık abone: yeni fiyat bildirimden sonraki ilk yenilemede geçerli olur.",
        "Yıllık abone: mevcut dönem boyunca fiyat sabittir; yeni fiyat yenilemede uygulanır.",
        "Erken dönem koruması: ilk 12 ayda kazanılan abonelerin paket bedeli 12 ay değişmez.",
        "İtiraz: yeni fiyatı kabul etmezseniz yürürlükten önce ücretsiz iptal edebilirsiniz.",
      ] },
      { warning: "Kendi isteğinizle paket değiştirdiğinizde fiyat koruması sona erer ve yeni paketin güncel fiyatı geçerli olur." },
    ],
    actions: [{ label: "Abonelik değişiklikleri", href: "/dashboard/billing#subscription" }],
    related: ["fatura-ve-odeme", "paket-degistirme"],
  },
  {
    slug: "enterprise-paketi",
    category: "billing",
    title: "Enterprise paketi ve satış süreci",
    summary: "Enterprise; sınırsız işletme ve kullanıcı, özel roller, SLA, özel entegrasyon ve API sunan, teklifle belirlenen kurumsal pakettir.",
    minutes: 3,
    keywords: "enterprise kurumsal teklif satış sla franchise otel zinciri özel rol api white label",
    blocks: [
      { ul: [
        "İşletme, şube ve kullanıcı limiti yoktur; organizasyon, marka, bölge, şube ve departman düzeyinde hiyerarşi kurulur.",
        "Özel roller ve lokasyon bazlı yetki (Super Admin, Regional Manager, Branch Manager vb.).",
        "SLA ile erişilebilirlik, ilk yanıt ve kritik hata müdahale süreleri tanımlanır.",
        "Özel entegrasyonlar (CRM, ERP, WhatsApp Business, webhook) ve gelişmiş API.",
        "Hesap yöneticisi, kurulum danışmanlığı ve ekip eğitimleri.",
      ] },
      { h: "Süreç" },
      { steps: ["İlk görüşme: sektör, şube sayısı, yorum hacmi ve ihtiyaçlar.", "Canlı demo.", "İhtiyaç analizi.", "Kuruma özel teklif.", "Kurulum ve yapılandırma.", "Düzenli değerlendirme toplantıları."] },
      { tip: "White label ve tek oturum açma (SSO) planlanan Enterprise özellikleridir." },
    ],
    actions: [{ label: "Enterprise", href: "/dashboard/billing/enterprise" }],
    related: ["paketler-ve-limitler", "roller-ve-yetkiler"],
  },

  /* ------------------------------------------------------ Hesap ve güvenlik */
  {
    slug: "iki-adimli-dogrulama",
    category: "account",
    title: "Hesap güvenliği: şifre ve oturumlar",
    summary: "Güçlü bir şifre, iki adımlı doğrulama ve açık oturum denetimiyle hesabınızı korursunuz.",
    minutes: 2,
    keywords: "2fa iki adımlı doğrulama şifre değiştir kurtarma kodu oturum cihaz google linkedin apple giriş uyarı güvenlik",
    blocks: [
      { steps: [
        "Hesabım > Güvenlik'i açın.",
        "Şifreyi değiştir ile en az 10 karakter; büyük ve küçük harf ile en az bir rakam içeren yeni bir şifre belirleyin. Şifre değişince diğer cihazlardaki oturumlar kapanır.",
        "Açık oturumlarda tanımadığınız tarayıcıları sonlandırın ya da Diğerlerini kapat ile bu cihaz dışındaki oturumları kapatın.",
        "İki adımlı doğrulamayı açın: şifrenizi girin, doğrulayıcı uygulamayla (Google Authenticator, Microsoft Authenticator, 1Password) QR kodu tarayın ve 6 haneli kodu girin. Gösterilen 10 kurtarma kodunu güvenli bir yerde saklayın; telefonunuza erişemezseniz girişte bu kodlardan birini kullanırsınız.",
        "Yeni cihaz girişinde e-posta açıkken hesabınıza daha önce kullanılmamış bir tarayıcıdan girildiğinde e-posta alırsınız.",
      ] },
      { h: "Yakında" },
      { ul: [
        "Google, LinkedIn ve Apple ile giriş: Bağlı giriş yöntemleri bölümünde Yakında olarak görünür; şimdilik e-posta ve şifreyle giriş yapılır.",
      ] },
      { warning: "Tanımadığınız bir oturum ya da işlem görürseniz şifrenizi hemen değiştirin ve diğer oturumları kapatın." },
    ],
    actions: [{ label: "Hesap güvenliği", href: "/account/security" }],
    related: ["hesap-ve-isletme-farki", "bildirim-merkezi"],
  },
  {
    slug: "bildirim-merkezi",
    category: "account",
    title: "Bildirim merkezi ve öncelikler",
    summary: "Üst menüdeki zil, tüm bildirimleri Acil, Kritik, Uyarı ve Bilgi öncelikleriyle gruplar; okundu durumu ve filtrelerle yönetirsiniz.",
    minutes: 2,
    keywords: "bildirim merkezi zil acil kritik uyarı bilgi okundu filtre sessiz saat",
    blocks: [
      { table: { head: ["Öncelik", "Örnek"], rows: [
        ["Acil", "Yetkisiz erişim girişimi, güvenlik ihlali şüphesi"],
        ["Kritik", "Riskli yorum, yanıt yayımlanamadı, önemli entegrasyon hatası"],
        ["Uyarı", "AI limitine yaklaşma, başarısız senkronizasyon, düşük puan"],
        ["Bilgi", "Haftalık özet, rapor hazır, davet kabul edildi"],
      ] } },
      { ul: [
        "Öncelik kutularına tıklayarak yalnız o önceliği, tür çipleriyle yalnız ilgili modülü görürsünüz.",
        "Her bildirim ilgili kayda götürür; sağdaki nokta ile okundu veya okunmadı işaretlersiniz.",
        "Sessiz saatlerde kritik olmayan bildirimler ertelenir; kritik ve acil uyarılar her zaman iletilir.",
      ] },
    ],
    actions: [{ label: "Kişisel bildirimler", href: "/account/notifications" }],
    related: ["bildirim-ayarlari", "iki-adimli-dogrulama"],
  },
  {
    slug: "bildirim-ayarlari",
    category: "account",
    title: "Bildirim türleri ve tercihler",
    summary: "Hangi olayın hangi kanaldan (uygulama içi, e-posta, push) geleceğini seçer, özet sıklığını ve sessiz saatleri belirlersiniz.",
    minutes: 3,
    keywords: "bildirim e-posta push uygulama içi uyarı düşük puan riskli yorum özet sessiz saat rol",
    blocks: [
      { table: { head: ["Bildirim", "Ne zaman"], rows: [
        ["Yeni yorum", "Panele yeni bir yorum aktarıldığında"],
        ["Düşük puan", "Belirlediğiniz eşiğin (ör. 1–2 yıldız) altında yorum geldiğinde"],
        ["Riskli yorum", "Risk motoru bir yorumu riskli sınıflandırdığında"],
        ["AI yanıtı hazır / reddedildi", "Taslak tamamlandığında veya kalite kontrolünden geçemediğinde"],
        ["Yanıt otomatik yayımlandı", "Otomatik yayın kuralına uyan yanıt Qualytiq kaydına yazıldığında"],
        ["Kullanım limiti ve paket önerisi", "Haklar belirli bir seviyeye ulaştığında"],
        ["Entegrasyon ve API hatası", "Bağlantı veya senkronizasyon sorunu olduğunda"],
        ["Güvenlik uyarısı", "Yeni cihaz, başarısız giriş, 2FA veya API anahtarı değişikliğinde"],
      ] } },
      { h: "Ekip ve kişisel tercihler" },
      { p: "Şirket ayarları > Ekip bildirimleri'nde olay × kanal varsayılanları, rol bazlı alıcılar, özetler ve anlık uyarı eşikleri belirlenir. Hesabım > Bildirimler'de bu varsayılanları yalnız kendiniz için daraltır, tarayıcı push iznini verir ve sessiz saatlerinizi seçersiniz." },
      { tip: "Güvenlik uyarıları uygulama içinde kapatılamaz." },
    ],
    actions: [{ label: "Kişisel bildirimler", href: "/account/notifications" }, { label: "Ekip bildirimleri", href: "/dashboard/settings?tab=notifications" }],
    related: ["bildirim-merkezi", "hesap-ve-isletme-farki"],
  },
  {
    slug: "dil-ve-bolge-ayarlari",
    category: "account",
    title: "Dil, saat dilimi ve biçimler",
    summary: "Arayüz dilinizi, saat diliminizi, tarih ve saat biçiminizi Hesabım'dan; işletmenin yanıt dillerini Şirket ayarları'ndan seçersiniz.",
    minutes: 2,
    keywords: "dil değiştir arayüz dili saat dilimi tarih biçimi saat biçimi 12 saat 24 saat para birimi",
    blocks: [
      { ul: [
        "Hesabım > Dil ve bölge: arayüz dili, saat dilimi, tarih ve saat biçimi (yalnız sizin görünümünüz).",
        "Şirket ayarları > Dil ve bölge: yeni kullanıcıların varsayılan dili, AI varsayılan yanıt dili, yanıt verilecek diller, gösterim para birimi ve haftanın ilk günü.",
        "Profil menüsündeki Dil seçeneği Hesabım'daki tercihle aynıdır.",
      ] },
      { tip: "12 dil desteklenir. Arayüz çevirileri hazırlanıyor; seçiminiz tercih olarak kaydedilir ve çeviriler yayımlandığında uygulanır." },
    ],
    actions: [{ label: "Dil ve bölge", href: "/account/language" }],
    related: ["dil-destegi", "hesap-ve-isletme-farki"],
  },

  /* --------------------------------------------------------- Veri ve gizlilik */
  {
    slug: "veriler-nerede-saklaniyor",
    category: "data",
    title: "Verilerim nerede ve nasıl saklanıyor?",
    summary: "Verilerinizin sahibi sizsiniz. Kritik veriler şifrelenir, tüm bağlantılar TLS üzerinden kurulur ve her veri türü tanımlı bir süre saklanır.",
    minutes: 3,
    keywords: "veri saklama güvenlik şifreleme tls gizlilik kvkk gdpr nerede izolasyon yedek",
    blocks: [
      { ul: [
        "Yorumlar, yanıtlar, raporlar ve işletme bilgileri size aittir; Qualytiq bu verileri yalnız sizin adınıza işler.",
        "Şifreler tek yönlü özetle (PBKDF2) saklanır, hiçbir koşulda düz metin tutulmaz; bağlantılar TLS üzerinden kurulur.",
        "Tüm veri iletimi TLS ile şifrelidir; otomatik ve şifreli yedekleme yapılır, geri yükleme düzenli test edilir.",
        "Her işletmenin yapay zekâ bağlamı yalnız o hesaba aittir; ortak olan altyapıdır, veri değildir.",
        "Google'dan alınan veriler reklam veya genel model eğitimi için kullanılmaz.",
      ] },
      { p: "Hangi verinin ne kadar saklandığını Saklama süreleri rehberinde bulabilirsiniz. Başlıca referanslar KVKK, GDPR ve Google API Services User Data Policy'dir." },
    ],
    actions: [{ label: "Gizlilik Politikası", href: "/legal/gizlilik-politikasi" }, { label: "Alt işleyenler", href: "/legal/alt-isleyenler" }],
    related: ["saklama-sureleri", "verileri-disa-aktarma-ve-silme"],
  },
  {
    slug: "saklama-sureleri",
    category: "data",
    title: "Hangi veri ne kadar saklanır?",
    summary: "Her veri türünün saklama süresi, silinme tetikleyicisi ve yöntemi önceden tanımlıdır.",
    minutes: 2,
    keywords: "saklama süresi imha silme 30 gün 90 gün 12 ay 10 yıl yedek 35 gün çerez",
    blocks: [
      { table: { head: ["Veri türü", "Saklama", "Silinme"], rows: [
        ["Hesap, profil, işletme ve şube kayıtları", "Hesap açık + 30 gün", "Hesap kapanınca kalıcı silme"],
        ["Yorumlar, yanıtlar ve AI hafızası", "Hesap açık + 30 gün", "Hesap kapanınca kalıcı silme"],
        ["Denetim kayıtları", "12 ay", "Otomatik dönemsel silme"],
        ["Sistem ve hata kayıtları", "90 gün", "Otomatik dönemsel silme"],
        ["Erişim belirteçleri (OAuth)", "Bağlantı açık kaldıkça", "Bağlantı kaldırılınca anında iptal"],
        ["Fatura ve ödeme kayıtları", "10 yıl", "Yasal süre sonunda silme"],
        ["Pazarlama izinleri ve izin kanıtı", "İzin geri alınana kadar + 3 yıl", "Kalıcı silme"],
        ["Destek yazışmaları", "24 ay", "Kayıt kapanınca kalıcı silme"],
        ["Yedekler", "En fazla 35 günlük döngü", "Rotasyonla üzerine yazma"],
        ["Çerez ve analitik tanımlayıcılar", "En fazla 14 ay", "Otomatik süre sonu"],
      ] } },
      { warning: "Silme talebinde veri canlı sistemden hemen kaldırılır; yedeklerden en geç 35 gün içinde düşer. Fatura kayıtları Vergi Usul Kanunu ve TTK gereği silme talebinin kapsamı dışındadır." },
    ],
    actions: [{ label: "Veri ve gizlilik ayarları", href: "/dashboard/settings?tab=data" }],
    related: ["veriler-nerede-saklaniyor", "verileri-disa-aktarma-ve-silme"],
  },
  {
    slug: "izinler-ve-rizalar",
    category: "data",
    title: "Pazarlama ve yurt dışı aktarım izinleri",
    summary: "Pazarlama iletişimi ve yurt dışına veri aktarımı ayrı ve isteğe bağlı izinlerdir; dilediğiniz zaman verir veya geri alırsınız.",
    minutes: 2,
    keywords: "izin rıza açık rıza pazarlama e-posta yurt dışı aktarım kvkk geri al",
    blocks: [
      { ul: [
        "Kullanım Koşulları'nı kabul etmek hizmet için zorunludur; KVKK Aydınlatma Metni bilgilendirme amaçlıdır ve onaya bağlanmaz.",
        "Pazarlama iletişimi ve yurt dışına aktarım izinleri isteğe bağlıdır; vermemeniz hizmet kullanımınızı etkilemez.",
        "Kayıtta verdiğiniz izinler Hesabım > Gizlilik ve veriler'de görünür ve tek tıkla geri alınabilir.",
      ] },
      { tip: "İzin değişiklikleri tarih kaydıyla birlikte hesabınızın etkinlik geçmişine yazılır." },
    ],
    actions: [{ label: "Gizlilik ve veriler", href: "/account/privacy" }, { label: "Pazarlama açık rıza metni", href: "/legal/acik-riza-pazarlama" }],
    related: ["verileri-disa-aktarma-ve-silme", "saklama-sureleri"],
  },
  {
    slug: "verileri-disa-aktarma-ve-silme",
    category: "data",
    title: "Verilerimi dışa aktarma ve hesabımı silme",
    summary: "Hesabım > Gizlilik ve veriler'den verilerinizi indirebilir, veri sahibi başvurusu yapabilir ve hesabınızı silebilirsiniz.",
    minutes: 2,
    keywords: "dışa aktar export json hesap sil kapat veri silme başvuru kvkk işletme sil sahiplik devri",
    blocks: [
      { steps: [
        "Hesabım > Gizlilik ve veriler'i açın.",
        "Verilerimi indir ile profil, tercih, oturum ve etkinlik kayıtlarınızı JSON olarak alın.",
        "KVKK kapsamındaki talepleriniz için Veri sahibi başvurusu formunu kullanın.",
        "Hesabı kapatmak için Hesabı sil'i seçin ve e-posta adresinizi yazarak onaylayın.",
      ] },
      { ul: [
        "İşletme sahibiyseniz önce Hesabım > İşletmelerim'den sahipliği devredin.",
        "İşletmenin tüm verisini dışa aktarmak veya işletmeyi silmek Şirket ayarları > Veri ve gizlilik'tedir (yalnız Owner).",
      ] },
      { warning: "Silme işlemi geri alınamaz. Veriler canlı sistemden hemen kaldırılır, 30 gün içinde kalıcı silinir ve yedeklerden en geç 35 günde düşer." },
    ],
    actions: [{ label: "Gizlilik ve veriler", href: "/account/privacy" }, { label: "Veri sahibi başvurusu", href: "/legal/veri-sahibi-basvuru" }],
    related: ["saklama-sureleri", "izinler-ve-rizalar"],
  },
];


const CATEGORY_ORDER = HELP_CATEGORIES.map((category) => category.id);

/** Temel rehberler + MDS güncellemeleri; aynı slug güncel sürümle değişir, sıralama kategori düzenine göre. */
export const HELP_ARTICLES: HelpArticle[] = (() => {
  const updates = new Map(MDS_ARTICLES.map((article) => [article.slug, article]));
  const base = BASE_ARTICLES.map((article) => updates.get(article.slug) ?? article);
  const added = MDS_ARTICLES.filter((article) => !BASE_ARTICLES.some((item) => item.slug === article.slug));
  return [...base, ...added].sort((a, b) => CATEGORY_ORDER.indexOf(a.category) - CATEGORY_ORDER.indexOf(b.category));
})();

export const POPULAR_HELP = ["google-business-profile-baglama", "baglanti-sorunlari", "marka-tonu-ayarlama", "yanitlar-otomatik-mi-yayinlaniyor", "paketler-ve-limitler", "paket-degistirme", "abonelik-iptali", "veriler-nerede-saklaniyor"];

/** Ana sayfadaki hızlı başlangıç kartları. */
export const START_HERE = ["qualytiq-nedir", "ilk-gun-kontrol-listesi", "google-business-profile-baglama", "ai-yanit-hatti"];

export function getHelpArticle(slug: string) {
  return HELP_ARTICLES.find((article) => article.slug === slug);
}

export function getHelpCategory(id: HelpCategoryId) {
  return HELP_CATEGORIES.find((category) => category.id === id)!;
}

/** Başlıklar için sayfa içi bağlantı kimliği. */
export function slugifyHeading(text: string) {
  return text.toLocaleLowerCase("tr-TR").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/ı/g, "i").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}
