import type { D1Like } from "./runtime";

/*
 * Sistem e-posta şablonları (ürün yapılandırması). email_templates boşsa bir kez yazılır; içerik
 * Yönetim › E-posta şablonları ekranından düzenlenir.
 */

const TEMPLATES: [key: string, name: string, description: string, subject: string, body: string, variables: string][] = [
  ["welcome", "Hoş geldiniz", "Kayıttan hemen sonra işletme sahibine", "{{business_name}} için Qualytiq hazır", "Merhaba {{first_name}},\n\nQualytiq hesabınız oluşturuldu. İlk adım olarak Google İşletme Profili'nizi bağlayın; yorumlarınız birkaç dakika içinde panele gelir.\n\nDeneme süreniz {{trial_days}} gün ve {{trial_ai_quota}} AI yanıt hakkı içerir.\n\nPanele git: {{dashboard_url}}\n\nQualytiq Ekibi", "first_name,business_name,trial_days,trial_ai_quota,dashboard_url"],
  ["trial_ending", "Deneme bitiyor", "Deneme bitişinden 3 gün önce", "Denemenizin bitmesine {{days_left}} gün kaldı", "Merhaba {{first_name}},\n\n{{business_name}} için Qualytiq denemeniz {{trial_end_date}} tarihinde bitiyor. Bu sürede {{reviews_answered}} yoruma yanıt hazırladınız.\n\nKesintisiz devam etmek için bir paket seçin: {{plans_url}}\n\nQualytiq Ekibi", "first_name,business_name,days_left,trial_end_date,reviews_answered,plans_url"],
  ["trial_ended", "Deneme bitti", "Deneme bittiği gün", "Qualytiq denemeniz sona erdi", "Merhaba {{first_name}},\n\nDeneme süreniz bitti; verileriniz 30 gün korunur. Paket seçtiğinizde kaldığınız yerden devam edersiniz: {{plans_url}}", "first_name,plans_url"],
  ["payment_failed", "Ödeme alınamadı", "Tahsilat başarısız olduğunda", "{{invoice_number}} numaralı fatura için ödeme alınamadı", "Merhaba {{first_name}},\n\n{{amount}} tutarındaki ödemeniz alınamadı. Hizmet {{grace_days}} gün daha devam eder. Ödeme yönteminizi güncelleyin: {{billing_url}}", "first_name,invoice_number,amount,grace_days,billing_url"],
  ["invoice_paid", "Fatura ödendi", "Başarılı tahsilat sonrası", "{{invoice_number}} ödemeniz alındı", "Merhaba {{first_name}},\n\n{{period}} dönemi için {{amount}} tutarındaki ödemeniz alındı. Faturayı indirmek için: {{invoice_url}}", "first_name,invoice_number,period,amount,invoice_url"],
  ["password_reset", "Şifre sıfırlama", "Kullanıcı şifre sıfırlama istediğinde", "Qualytiq şifre sıfırlama bağlantınız", "Merhaba {{first_name}},\n\nŞifrenizi sıfırlamak için bağlantı: {{reset_url}}\nBağlantı {{expires_minutes}} dakika geçerlidir. Bu isteği siz yapmadıysanız bu e-postayı yok sayın.", "first_name,reset_url,expires_minutes"],
  ["invite_user", "Ekip daveti", "İşletmeye yeni kullanıcı davet edildiğinde", "{{inviter_name}} sizi {{business_name}} ekibine davet etti", "Merhaba,\n\n{{inviter_name}} sizi Qualytiq'te {{business_name}} işletmesine {{role}} rolüyle davet etti. Daveti kabul etmek için: {{invite_url}}\nDavet 7 gün geçerlidir.", "inviter_name,business_name,role,invite_url"],
  ["weekly_digest", "Haftalık özet", "Her pazartesi 09:00", "{{business_name}} · haftalık itibar özeti", "Merhaba {{first_name}},\n\nBu hafta {{new_reviews}} yeni yorum geldi, ortalama puanınız {{rating}}. {{pending}} yorum yanıt bekliyor.\n\nÖne çıkan konu: {{top_topic}}\n\nRaporu aç: {{report_url}}", "first_name,business_name,new_reviews,rating,pending,top_topic,report_url"],
  ["critical_review", "Kritik yorum uyarısı", "Risk motoru kritik yorum işaretlediğinde", "Kritik yorum: {{branch_name}} · {{platform}}", "{{branch_name}} şubenize {{rating}} yıldızlı kritik bir yorum geldi:\n\n“{{review_excerpt}}”\n\nYanıt taslağı insan onayı bekliyor: {{review_url}}", "branch_name,platform,rating,review_excerpt,review_url"],
];

export async function seedExtensions(d1: D1Like) {
  const nowIso = new Date().toISOString();
  const statements = TEMPLATES.map(([key, name, description, subject, body, variables]) =>
    d1.prepare("INSERT OR IGNORE INTO email_templates (key, name, description, subject, body, variables, updated_at, updated_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?)").bind(key, name, description, subject, body, variables, nowIso, "system"));
  for (let offset = 0; offset < statements.length; offset += 90) await d1.batch(statements.slice(offset, offset + 90));
  return statements.length;
}
