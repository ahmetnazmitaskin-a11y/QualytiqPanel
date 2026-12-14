import { AdminHttpError, newId, nowIso } from "@/lib/admin/server/runtime";
import { clientIpHash } from "@/lib/security/request";
import { sendEmail } from "@/lib/email/server";
import { reviewDb } from "@/lib/reviews/server";
import { cachedSiteSettings } from "./settings";

/*
 * Site iletişim formu (/iletisim). Talep `site_leads` tablosuna yazılır ve destek adresine (system_settings › support_email)
 * yanıtlama adresi talep sahibi olacak şekilde e-postayla bildirilir. /admin › İletişim › Site talepleri'nde izlenir.
 * Kötüye kullanım: gizli tuzak alanı, aynı IP özetinden saatte 5 talep. Form /admin › Site › Site ayarları'ndan kapatılabilir.
 */

export const LEAD_TOPICS = { sales: "Satış ve paketler", enterprise: "Enterprise teklifi", integration: "Entegrasyon talebi", partnership: "İş ortaklığı", other: "Diğer" } as const;
export type LeadTopic = keyof typeof LEAD_TOPICS;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const HOURLY = 5;

// Satır sonu ve sekme dışındaki denetim karakterleri atılır.
const text = (value: unknown, max: number) => (typeof value === "string" ? [...value].filter((char) => char >= " " || char === "\n" || char === "\t").join("").trim().slice(0, max) : "");

export async function createLead(request: Request, body: Record<string, unknown>) {
  // Tuzak alanı doluysa bot: başarılı gibi yanıtla, kaydetme.
  if (text(body.website, 200)) return { ok: true };
  const d1 = await reviewDb();
  // /admin › Site › Site ayarları'ndan kapatılabilir; form yerine e-posta adresi önerilir.
  if ((await cachedSiteSettings(d1)).site_contact_enabled === "false") throw new AdminHttpError(503, "İletişim formu şu an kapalı. Bize destek@qualytiq.com adresinden yazabilirsiniz.");
  const name = text(body.name, 120);
  const email = text(body.email, 160).toLowerCase();
  const company = text(body.company, 160);
  const phone = text(body.phone, 40);
  const branches = text(body.branches, 40);
  const message = text(body.message, 4000);
  const topic = (typeof body.topic === "string" && body.topic in LEAD_TOPICS ? body.topic : "other") as LeadTopic;
  if (name.length < 2) throw new AdminHttpError(400, "Adınızı yazın.");
  if (!EMAIL.test(email)) throw new AdminHttpError(400, "Geçerli bir e-posta adresi yazın.");
  if (message.length < 10) throw new AdminHttpError(400, "Mesajınızı biraz daha ayrıntılı yazın (en az 10 karakter).");
  if (body.consent !== true) throw new AdminHttpError(400, "Devam etmek için aydınlatma metnini onaylayın.");

  // Tuzlu özet (ham IP ve tuzsuz özet saklanmaz; tuzsuz IPv4 özeti kaba kuvvetle geri çevrilebilir).
  const ipHash = await clientIpHash(request, "lead");
  // Saatlik sınır kayıtla aynı sorguda denetlenir: eşzamanlı istekler sınırı aşıp destek kutusunu dolduramaz.
  const id = newId("lead");
  const inserted = await d1.prepare("INSERT INTO site_leads (id, name, email, company, phone, topic, branches, message, status, ip_hash, created_at) SELECT ?, ?, ?, ?, ?, ?, ?, ?, 'new', ?, ? WHERE (SELECT COUNT(*) FROM site_leads WHERE ip_hash = ? AND created_at >= ?) < ?")
    .bind(id, name, email, company, phone, topic, branches, message, ipHash, nowIso(), ipHash, new Date(Date.now() - 3_600_000).toISOString(), HOURLY).run() as { meta?: { changes?: number } };
  if (inserted?.meta?.changes === 0) throw new AdminHttpError(429, "Çok fazla talep gönderildi. Lütfen bir saat sonra tekrar deneyin ya da doğrudan e-posta gönderin.");

  const support = await d1.prepare("SELECT value FROM system_settings WHERE key = 'support_email'").first<{ value: string }>().catch(() => null);
  if (support?.value) {
    await sendEmail(d1, {
      to: support.value,
      replyTo: email,
      template: "site_lead",
      subject: `Site talebi: ${LEAD_TOPICS[topic]} — ${company || name}`,
      text: [`${LEAD_TOPICS[topic]}`, "", `Ad: ${name}`, `E-posta: ${email}`, company ? `Şirket: ${company}` : "", phone ? `Telefon: ${phone}` : "", branches ? `Şube sayısı: ${branches}` : "", "", message, "", "/admin › İletişim › Site talepleri"].filter((line, index, lines) => line || lines[index - 1]).join("\n"),
    }).catch((error) => console.error("[leads] e-posta", error));
  }
  return { ok: true };
}
