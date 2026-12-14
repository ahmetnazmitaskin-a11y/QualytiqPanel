/*
 * Qubi'nin kapsamı (2026-12-08): yalnız Qualytiq, kullanıcının işletmesi ve itibar yönetimi konusunda yardım eder.
 * Bariz kapsam dışı istekler (kod, tarif, şiir, hava durumu, borsa…) tarayıcıda yakalanır ve modele hiç gitmez
 * (maliyet yok, cevap tutarlı). Belirsiz mesajlar modele gider; sistem komutundaki kapsam kuralı uygulanır.
 */

export const OFF_TOPIC_REPLY = "Bu konuda yardımcı olamıyorum; Qualytiq paneli, yorumlarınız ve hesabınızla ilgili her şeyi sorabilirsiniz.";

const fold = (text: string) => text.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/ı/g, "i").replace(/İ/g, "i").toLowerCase();

/** Yalnız açıkça ürün dışı kalıplar; yanlış pozitif riskini düşük tutmak için dar tutulur. */
const OFF_TOPIC = /(hava durumu|hava nasil|fikra anlat|siir yaz|hikaye yaz|masal anlat|sarki sozu|yemek tarifi|tarifini ver|nasil pisirilir|denklem coz|odevim|odevimi|kod yaz|python kodu|javascript kodu|sql sorgusu yaz|ingilizceye cevir|turkceye cevir|bitcoin|kripto para|borsa|hisse senedi|dolar kuru|euro kuru|mac sonucu|burcum|fal bak|astroloji|baskenti neresi|en iyi film|dizi oner|film oner|tatil oner|ilac oner|diyet listesi|kime oy|tell me a joke|write a poem|write code|weather)/;
/** Bu sözcükler geçen mesaj ürünle ilgili sayılır ve asla yerelde reddedilmez. */
const PRODUCT_WORDS = /(qualytiq|qubi|yorum|yanit|puan|skor|sube|rapor|platform|google|trendyol|trustpilot|amazon|risk|musteri|isletme|paket|abonelik|fatura|ekip|entegrasyon|ayar|panel|itibar|marka)/;

export function isOffTopic(message: string) {
  const text = fold(message);
  return OFF_TOPIC.test(text) && !PRODUCT_WORDS.test(text);
}
