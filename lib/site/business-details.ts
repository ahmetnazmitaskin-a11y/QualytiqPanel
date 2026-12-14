/*
 * Öne çıkan üç işletme türünün (Otel, Restoran, Kafe) ayrıntılı sayfa içeriği (2026-12-05). /sektorler/[slug] şablonu
 * bu kayıt varsa ek bölümleri çizer: misafir yolculuğu, konuya göre yanıt örnekleri, risk senaryoları, analiz, SSS.
 * Kurallar: yorum ve yanıtlar temsilîdir; uydurma müşteri, rakam veya sonuç yoktur. Otomatik yayın varsayılan olarak
 * kapalıdır (Growth ve üzeri, açık rızayla); platform yayın davranışı lib/platforms.ts ile aynıdır.
 */
import type { PlatformId } from "./businesses";

export type Scenario = {
  id: string;
  topic: string;
  platform: PlatformId;
  author: string;
  stars: number;
  language: string;
  text: string;
  reply: string;
  decision: "auto" | "review";
  note: string;
};

export type BusinessDetail = {
  journeyTitle: string;
  journey: { stage: string; text: string; topics: string[] }[];
  scenarios: Scenario[];
  risks: { title: string; text: string; action: string }[];
  insights: { title: string; text: string }[];
  faq: { q: string; a: string }[];
};

export const BUSINESS_DETAILS: Record<string, BusinessDetail> = {
  otel: {
    journeyTitle: "Konaklamanın her anı yorumda bir konu olur",
    journey: [
      { stage: "Rezervasyon", text: "Fiyat, iptal koşulu ve ilk iletişim.", topics: ["Fiyat ve değer", "Rezervasyon iletişimi"] },
      { stage: "Varış ve giriş", text: "Karşılama, bekleme ve odanın hazır olması.", topics: ["Check-in süresi", "Resepsiyon"] },
      { stage: "Konaklama", text: "Oda, temizlik, kahvaltı, havuz ve gürültü.", topics: ["Oda temizliği", "Kahvaltı", "Gürültü"] },
      { stage: "Ayrılış ve sonrası", text: "Çıkış, fatura ve unutulan eşya.", topics: ["Check-out", "Fatura", "Kayıp eşya"] },
    ],
    scenarios: [
      { id: "kahvalti", topic: "Kahvaltı", platform: "booking", author: "Clara M.", stars: 5, language: "Almanca",
        text: "Sehr freundliches Personal und ein tolles Frühstück mit Meerblick.",
        reply: "Liebe Clara, vielen Dank für Ihre herzlichen Worte! Es freut uns sehr, dass Ihnen das Frühstück mit Meerblick gefallen hat. Wir freuen uns auf Ihren nächsten Besuch.",
        decision: "auto", note: "Kısa 5 yıldız teşekkür: otomatik yayın açıksa onay beklemez. Booking.com’da yanıt, platformun kendi onayından sonra görünür." },
      { id: "temizlik", topic: "Oda temizliği", platform: "google", author: "Emre Y.", stars: 3, language: "Türkçe",
        text: "Konum harika ama banyo yeterince temiz değildi, havlular da eskiydi.",
        reply: "Emre Bey, konumumuzu beğenmenize sevindik. Banyo temizliği ve havlularla ilgili yazdıklarınızı kat hizmetleri ekibimizle paylaştık. Bir sonraki konaklamanızda sizi daha iyi ağırlamak isteriz.",
        decision: "review", note: "3 yıldız ve şikâyet: taslak hazır, yayın sizin onayınızla. Google’da onayladığınız an yayınlanır." },
      { id: "gurultu", topic: "Gürültü", platform: "tripadvisor", author: "James W.", stars: 4, language: "İngilizce",
        text: "Lovely staff and a great location, but the street noise kept us up at night.",
        reply: "Dear James, thank you for staying with us and for your kind words about our team. We are sorry the street noise disturbed your nights; we have shared your feedback with our front office so we can suggest quieter rooms when booking.",
        decision: "review", note: "Öneri içeren 4 yıldız: onayınıza gelir. Tripadvisor yanıt API’si sunmadığı için taslağı kopyalar, platformda yayınlarsınız." },
      { id: "personel", topic: "Personel", platform: "hotels", author: "Ayşe K.", stars: 5, language: "Türkçe",
        text: "Resepsiyondaki Mert Bey gece geç saatte bile çok yardımcı oldu.",
        reply: "Ayşe Hanım, güzel sözleriniz için çok teşekkür ederiz; teşekkürünüzü Mert Bey’e de ilettik. Sizi yeniden ağırlamayı dört gözle bekliyoruz.",
        decision: "auto", note: "Kısa övgü: otomatik yayın açıksa onay beklemez. Hotels.com’da platform onayından sonra görünür." },
    ],
    risks: [
      { title: "Hırsızlık ve güvenlik", text: "“Odamdan para ve saat çalındı, resepsiyon ilgilenmedi.”", action: "Kayıt Kritik olarak işaretlenir ve kuyruğun başına gelir. Otomatik yanıt yazılmaz; kamuya açık yanıt için yalnız önceden onayladığınız sabit metin önerilir." },
      { title: "Misafir verisi", text: "“412 numaralı odada 3–6 Temmuz arası kaldık…”", action: "Taslak oda numarası, tarih ve rezervasyon bilgisini tekrarlamaz; misafirin kaydı yanıtta teyit edilmez." },
      { title: "İade ve tazminat", text: "“Klima çalışmadı, paramın yarısını geri istiyorum.”", action: "İade veya ücretsiz konaklama sözü verilmez. Yanıt özür diler ve misafir ilişkileri iletişim kanalını paylaşır; karar sizindir." },
    ],
    insights: [
      { title: "Konu analizi", text: "Temizlik, kahvaltı ve personel yorumlarının haftalık eğilimi. Puanı hangi konunun düşürdüğünü kanıt yorumlarıyla görürsünüz." },
      { title: "Platformlar yan yana", text: "Booking.com, Hotels.com, Tripadvisor ve Google yorumları tek kuyrukta; her yorumun yayın durumu platform kuralına göre izlenir." },
      { title: "Yönetime A4 rapor", text: "Dönem raporunu tek tıkla PDF olarak alır, tesis yönetimiyle paylaşırsınız." },
    ],
    faq: [
      { q: "Booking.com yanıtları neden hemen görünmüyor?", a: "Booking.com ve Hotels.com yanıtları platformun kendi onayından geçer. Qualytiq yanıtı gönderir; platform onayladığında yorumun altında görünür." },
      { q: "Misafir hangi dilde yazarsa o dilde mi yanıt verilir?", a: "Evet. Qualytiq AI yorumun dilini tanır ve yanıtı o dilde hazırlar. Panel ve onay ekranı Türkçe kalır." },
      { q: "Tripadvisor yorumlarına nasıl yanıt veriliyor?", a: "Tripadvisor yanıt API’si sunmuyor. Qualytiq taslağı hazırlar; siz tek tıkla kopyalayıp Tripadvisor’da yayınlarsınız." },
      { q: "Birden fazla tesisim var, ayrı yönetebilir miyim?", a: "Evet. Her tesis ayrı şube olarak eklenir; şube müdürleri yalnız kendi tesislerini görür. Ayrıntılar Zincir ve franchise sayfasında." },
    ],
  },

  restoran: {
    journeyTitle: "Kapıdan hesaba, her an bir yorum konusu",
    journey: [
      { stage: "Rezervasyon ve karşılama", text: "Masa, bekleme ve ilk izlenim.", topics: ["Rezervasyon", "Bekleme süresi"] },
      { stage: "Sipariş ve servis", text: "Garsonun ilgisi ve servis hızı.", topics: ["Garson ilgisi", "Servis hızı"] },
      { stage: "Yemek", text: "Lezzet, porsiyon ve sıcaklık.", topics: ["Lezzet ve porsiyon", "Sıcaklık"] },
      { stage: "Hesap ve ayrılış", text: "Fiyat, hesap ve genel değer.", topics: ["Fiyat ve hesap", "Genel değer"] },
    ],
    scenarios: [
      { id: "lezzet", topic: "Lezzet", platform: "google", author: "Deniz A.", stars: 5, language: "Türkçe",
        text: "Mantı ev yapımı gibiydi, porsiyonlar da çok doyurucu.",
        reply: "Deniz Hanım, mantımızı ev yapımı gibi bulmanıza çok sevindik; mutfak ekibimiz de çok mutlu oldu. Sizi yeniden ağırlamayı dört gözle bekliyoruz.",
        decision: "auto", note: "Kısa 5 yıldız övgü: otomatik yayın açıksa onay beklemez; Google’da hemen yayınlanır." },
      { id: "bekleme", topic: "Servis hızı", platform: "google", author: "Selin A.", stars: 2, language: "Türkçe",
        text: "Rezervasyonumuz olmasına rağmen 25 dakika bekledik, kimse bilgi vermedi.",
        reply: "Selin Hanım, rezervasyonunuza rağmen beklemeniz ve bilgilendirilmemeniz bizi üzdü. Yazdıklarınızı salon ekibimizle paylaştık. Dilerseniz yaşadıklarınızı iletişim adresimizden bize ayrıntılı yazabilirsiniz.",
        decision: "review", note: "2 yıldız ve şikâyet: taslak hazır, yayın onayınızla. Yanıt telafi sözü vermez, iletişim kanalını paylaşır." },
      { id: "turist", topic: "Garson ilgisi", platform: "tripadvisor", author: "Marco R.", stars: 5, language: "İngilizce",
        text: "Best meze we had in Istanbul, and our waiter recommended everything perfectly.",
        reply: "Dear Marco, thank you so much! We are delighted you enjoyed our meze and our waiter’s recommendations. We hope to welcome you back on your next visit to Istanbul.",
        decision: "review", note: "Tripadvisor yanıtı elle yayınlanır: taslağı kopyalar, platformda paylaşırsınız." },
      { id: "fiyat", topic: "Fiyat", platform: "google", author: "Hakan T.", stars: 3, language: "Türkçe",
        text: "Yemekler güzel ama fiyatlar porsiyona göre biraz yüksek.",
        reply: "Hakan Bey, yemeklerimizi beğenmenize sevindik. Fiyat ve porsiyon dengesiyle ilgili görüşünüzü yönetimimizle paylaştık; geri bildiriminiz için teşekkür ederiz.",
        decision: "review", note: "3 yıldız ve eleştiri: onayınıza gelir. Fiyat indirimi veya kampanya sözü verilmez." },
    ],
    risks: [
      { title: "Gıda güvenliği", text: "“Yemekten sonra ikimiz de rahatsızlandık, mutfağınız temiz mi?”", action: "Kayıt Kritik olarak işaretlenir. Otomatik yanıt yazılmaz; ne söyleneceğine siz karar verirsiniz." },
      { title: "Alerjen", text: "“Fıstık alerjim olduğunu söyledim ama tabakta vardı.”", action: "Sağlık iddiası olduğu için onaya gelir. Taslak suçu kabul etmez, reddetmez; sakin bir dille iletişim kanalı önerir." },
      { title: "Personel suçlaması", text: "“Garson Ali bize çok kaba davrandı.”", action: "Yanıt çalışanın adını tekrarlamaz ve kamuya açık tartışmaya girmez; özür diler ve geri bildirimin iletildiğini söyler." },
    ],
    insights: [
      { title: "Konu analizi", text: "Lezzet, servis ve fiyat yorumlarının haftalık eğilimi; yükselen şikâyeti kanıt yorumlarıyla görürsünüz." },
      { title: "Şube karşılaştırması", text: "Birden fazla şubeniz varsa her şubenin puanını ve öne çıkan konularını yan yana izlersiniz." },
      { title: "Yönetime A4 rapor", text: "Dönem raporunu tek tıkla PDF olarak alır, ekibinizle paylaşırsınız." },
    ],
    faq: [
      { q: "Gıda zehirlenmesi iddiası olan yoruma ne olur?", a: "Otomatik yanıt hiçbir modda yazılmaz. Yorum Kritik olarak işaretlenir ve kuyruğun başına gelir; ne yanıt verileceğine siz karar verirsiniz." },
      { q: "Kısa “harikaydı” yorumlarına hep aynı yanıt mı gider?", a: "Hayır. Qualytiq AI yorumdaki ayrıntıya değinir ve aynı müşteriye daha önce yazdığı yanıtları tekrar etmez." },
      { q: "Yabancı turistlerin yorumlarına ne olur?", a: "Yorum hangi dildeyse yanıt o dilde hazırlanır; panel ve onay ekranı Türkçe kalır." },
      { q: "Birden fazla şubem var, ayrı yönetebilir miyim?", a: "Evet. Her şube kendi kuyruğunda yönetilir; şube müdürleri yalnız kendi şubelerini görür." },
    ],
  },

  kafe: {
    journeyTitle: "Kasadan masaya, küçük anlar büyük yorumlar",
    journey: [
      { stage: "Sipariş", text: "Kasa kuyruğu ve siparişin doğruluğu.", topics: ["Kasa kuyruğu", "Sipariş doğruluğu"] },
      { stage: "Kahve ve tatlı", text: "Lezzet, tazelik ve sunum.", topics: ["Kahve kalitesi", "Tatlı tazeliği"] },
      { stage: "Ortam", text: "Müzik, oturma alanı, priz ve Wi-Fi.", topics: ["Ortam ve müzik", "Çalışma alanı"] },
      { stage: "Paket ve tekrar ziyaret", text: "Paket sipariş ve düzenli müşteriler.", topics: ["Paket sipariş", "Sadık müşteri"] },
    ],
    scenarios: [
      { id: "kahve", topic: "Kahve kalitesi", platform: "google", author: "Selin K.", stars: 5, language: "Türkçe",
        text: "Filtre kahve çeşitleri çok iyi, barista her seferinde yeni bir öneri yapıyor.",
        reply: "Selin Hanım, filtre kahvelerimizi beğenmenize çok sevindik! Baristamız bir sonraki ziyaretinizde de yeni bir çekirdekle sizi bekliyor.",
        decision: "auto", note: "Kısa 5 yıldız övgü: otomatik yayın açıksa onay beklemez; aynı müşteriye önceki yanıtı tekrar etmez." },
      { id: "calisma", topic: "Çalışma alanı", platform: "google", author: "Berk A.", stars: 4, language: "Türkçe",
        text: "Çalışmak için güzel bir yer ama priz sayısı çok az.",
        reply: "Berk Bey, mekânımızı çalışmak için tercih etmenize sevindik. Prizlerle ilgili önerinizi ekibimizle paylaştık; geri bildiriminiz için teşekkür ederiz.",
        decision: "review", note: "4 yıldız ama öneri içeriyor: otomatik değil, onayınıza gelir. Yanıt somut bir değişiklik sözü vermez." },
      { id: "tatli", topic: "Tatlı tazeliği", platform: "google", author: "Ece D.", stars: 2, language: "Türkçe",
        text: "Cheesecake bayattı, fiyatına göre hayal kırıklığı oldu.",
        reply: "Ece Hanım, cheesecake’imizin beklentinizi karşılamaması bizi üzdü. Tazelikle ilgili yazdıklarınızı mutfak ekibimize ilettik. Dilerseniz yaşadıklarınızı iletişim adresimizden bize yazabilirsiniz.",
        decision: "review", note: "2 yıldız: taslak hazır, yayın onayınızla. Ücretsiz ürün veya indirim sözü verilmez." },
      { id: "turist", topic: "Ortam", platform: "tripadvisor", author: "Sophie L.", stars: 5, language: "Fransızca",
        text: "Un café charmant avec une vue magnifique, et le personnel est adorable.",
        reply: "Chère Sophie, merci beaucoup pour votre gentil message ! Nous sommes ravis que la vue et notre équipe vous aient plu. Au plaisir de vous revoir bientôt.",
        decision: "review", note: "Tripadvisor yanıtı elle yayınlanır: taslağı kopyalar, platformda paylaşırsınız." },
    ],
    risks: [
      { title: "Yabancı madde", text: "“Kurabiyenin içinden plastik parça çıktı.”", action: "Kayıt Kritik olarak işaretlenir. Otomatik yanıt yazılmaz; ürün kontrolü ve yanıt kararı sizindir." },
      { title: "Alerjen ve süt", text: "“Laktozsuz dedim, normal süt koydular, rahatsızlandım.”", action: "Sağlık iddiası olduğu için onaya gelir; taslak suç kabul etmeden, sakin bir dille iletişim kanalı önerir." },
      { title: "İndirim beklentisi", text: "“Bu kadar şikâyetten sonra bir sonraki kahvem bedava mı?”", action: "Yanıtta indirim, ücretsiz ürün veya kampanya sözü yer almaz; geri bildirimin iletildiği söylenir." },
    ],
    insights: [
      { title: "Konu analizi", text: "Kahve, tatlı ve ortam yorumlarının haftalık eğilimi; hangi konunun yükseldiğini kanıt yorumlarıyla görürsünüz." },
      { title: "Yeni ürün tepkisi", text: "Menüye eklediğiniz ürünün yorumlarda nasıl karşılandığını konu olarak izlersiniz." },
      { title: "Yönetime A4 rapor", text: "Dönem raporunu tek tıkla PDF olarak alır, ortaklarınızla paylaşırsınız." },
    ],
    faq: [
      { q: "Aynı müşteri her hafta yorum yazıyor, hep aynı yanıtı mı alır?", a: "Hayır. Qualytiq AI aynı müşteriye daha önce yazdığı yanıtları tekrar etmez; her seferinde yorumdaki ayrıntıya değinir." },
      { q: "Düşük puanlı yoruma otomatik yanıt gider mi?", a: "Hayır. Otomatik yayın açık olsa bile yalnız kısa 4–5 yıldız teşekkürleri kapsar; şikâyet ve öneri içeren yorumlar onayınıza gelir." },
      { q: "Paket servis uygulamalarındaki yorumlar da gelir mi?", a: "Kafeler için Google ve Tripadvisor önerilir; desteklenen bütün platformları Entegrasyonlar sayfasında görebilirsiniz. Paket servis uygulamaları şu an listede yok." },
      { q: "Birden fazla kafem var, ayrı yönetebilir miyim?", a: "Evet. Her kafe ayrı şube olarak eklenir ve kendi kuyruğunda yönetilir." },
    ],
  },
};
