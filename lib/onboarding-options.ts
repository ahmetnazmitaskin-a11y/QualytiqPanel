import type { ComboboxOption } from "@/components/ui/combobox";

/* Kayıt akışı seçenekleri. Listede olmayan sektör/pozisyon kullanıcı tarafından yazılabilir. */

const group = (name: string, values: string[]): ComboboxOption[] => values.map((value) => ({ value, group: name }));

export const SECTORS: ComboboxOption[] = [
  ...group("Yeme & içme", ["Restoran", "Kafe & kahve dükkânı", "Fast food & paket servis", "Pastane & fırın", "Bar & gece hayatı", "Catering & organizasyon", "Bulut mutfak"]),
  ...group("Perakende & e-ticaret", ["Giyim & moda", "Elektronik & teknoloji", "Market & gıda", "Kozmetik & kişisel bakım", "Mobilya & ev dekorasyonu", "Kitap, oyuncak & hobi", "Pazaryeri satıcısı", "E-ticaret markası"]),
  ...group("Konaklama & turizm", ["Otel", "Butik otel & pansiyon", "Tatil köyü", "Seyahat acentesi", "Tur & aktivite", "Araç kiralama"]),
  ...group("Sağlık & güzellik", ["Hastane & poliklinik", "Diş kliniği", "Estetik & medikal estetik", "Güzellik merkezi", "Kuaför & berber", "Spa & masaj", "Eczane", "Veteriner kliniği", "Psikolojik danışmanlık", "Fizyoterapi"]),
  ...group("Hizmet", ["Spor salonu & fitness", "Oto servis & bakım", "Oto yıkama", "Temizlik hizmetleri", "Tadilat & dekorasyon", "Nakliyat & lojistik", "Emlak ofisi", "Eğitim & kurs", "Anaokulu & kreş", "Hukuk bürosu", "Muhasebe & danışmanlık", "Sigorta", "Bankacılık & finans", "Etkinlik & düğün"]),
  ...group("Teknoloji & diğer", ["Yazılım & SaaS", "Telekomünikasyon", "Otomotiv satış", "Enerji & altyapı", "Kamu & belediye", "Sivil toplum"]),
];

export const POSITIONS: ComboboxOption[] = [
  "İşletme sahibi / Kurucu", "Genel müdür / CEO", "Operasyon müdürü", "Şube müdürü", "Pazarlama müdürü", "Dijital pazarlama uzmanı",
  "Sosyal medya uzmanı", "Müşteri deneyimi (CX) yöneticisi", "Müşteri hizmetleri temsilcisi", "Marka yöneticisi", "Ürün yöneticisi",
  "Satış müdürü", "Ajans yöneticisi", "Danışman", "Stajyer",
].map((value) => ({ value }));

export const WORK_TYPES = [
  { value: "own", label: "Kendi işim", hint: "İşletmenin sahibi veya ortağıyım" },
  { value: "employee", label: "Bir şirkette çalışıyorum", hint: "Şirket adına itibar yönetiyorum" },
  { value: "agency", label: "Ajans / danışman", hint: "Müşterilerimin markalarını yönetiyorum" },
  { value: "freelance", label: "Serbest çalışıyorum", hint: "Bağımsız profesyonelim" },
] as const;

export const TEAM_SIZES = ["Yalnızca ben", "2–5 kişi", "6–20 kişi", "21–50 kişi", "51–200 kişi", "200+ kişi"].map((value) => ({ value, label: value }));

export const EMPLOYEE_COUNTS = ["1–10", "11–50", "51–250", "251–1000", "1000+"].map((value) => ({ value, label: `${value} çalışan` }));

export const BRANCH_COUNTS = ["1", "2–5", "6–20", "21–50", "50+"].map((value) => ({ value, label: value === "1" ? "Tek lokasyon" : `${value} lokasyon` }));

export const HEARD_FROM: ComboboxOption[] = [
  "Google araması", "Instagram", "LinkedIn", "YouTube", "TikTok", "X (Twitter)", "Arkadaş / meslektaş tavsiyesi", "Ajansımız önerdi",
  "Etkinlik / fuar", "Webinar", "Blog / makale", "Podcast", "Reklam", "E-posta bülteni",
].map((value) => ({ value }));

/** Önce bugün bağlanabilen platformlar (lib/platforms.ts), ardından ilgi ölçmek için diğerleri. */
export const REVIEW_PLATFORMS = ["Google", "Booking.com", "TripAdvisor", "Trustpilot", "Expedia", "Trendyol", "Hepsiburada", "Yemeksepeti", "Getir", "Amazon", "Şikayetvar", "App Store", "Google Play"];

export const GOALS = ["Yorumları tek yerde toplamak", "AI ile daha hızlı yanıtlamak", "Olumsuz yorumları erken yakalamak", "Şube performansını karşılaştırmak", "Yanıt oranını yükseltmek", "Müşteri içgörüsü çıkarmak", "Raporları otomatikleştirmek", "Ekip iş akışını düzenlemek"];
