import { newId, nowIso, readSecret, type D1Like } from "@/lib/admin/server/runtime";

/*
 * E-posta gönderimi (yalnız sunucu, Resend HTTP API). Anahtar `RESEND_API_KEY`, gönderen `EMAIL_FROM`
 * (ör. "Qualytiq <bildirim@qualytiq.com>", alan adı Resend'de doğrulanmış olmalı). Şablonlar /admin › E-posta şablonları
 * ekranındaki email_templates tablosundandır; {{değişken}} yer tutucuları burada doldurulur. Her gönderim email_log'a yazılır.
 * Anahtar yoksa gönderim "skipped" olarak kaydedilir ve çağıran akış hata vermeden devam eder.
 */

export type EmailResult = { sent: boolean; id?: string; error?: string };
export type EmailMessage = { to: string | string[]; subject: string; text: string; orgId?: string | null; template: string; replyTo?: string };

const escapeHtml = (value: string) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Düz metni sade, markalı bir HTML gövdesine çevirir; bağlantılar tıklanabilir olur. */
export function textToHtml(text: string) {
  const body = escapeHtml(text)
    .replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" style="color:#5a5dc4">$1</a>')
    .split(/\n{2,}/).map((paragraph) => `<p style="margin:0 0 14px">${paragraph.replace(/\n/g, "<br>")}</p>`).join("");
  return `<!doctype html><html lang="tr"><body style="margin:0;background:#f5f5f6;font-family:'DM Sans',-apple-system,'Segoe UI',sans-serif;color:#18181b">
<div style="max-width:560px;margin:0 auto;padding:32px 16px"><div style="font-weight:600;font-size:16px;color:#5a5dc4;margin-bottom:16px">Qualytiq</div>
<div style="background:#fff;border:1px solid #e4e4e7;border-radius:14px;padding:24px;font-size:14px;line-height:20px">${body}</div>
<p style="font-size:12px;line-height:16px;color:#6b6b74;margin:16px 0 0">Bu e-posta Qualytiq hesabınızla ilgili olduğu için gönderildi.</p></div></body></html>`;
}

/* Bağlantı yalnız sunucunun ürettiği `*_url` değişkenlerinden gelir. Ad, işletme adı, yorum alıntısı gibi kullanıcı değerlerindeki
 * http(s):// öneki kaldırılır: davet e-postası başkasına gider, gönderenin adına yazılmış adres Qualytiq e-postasında tıklanabilir olmaz. */
const defang = (name: string, value: string | number) => (name.endsWith("_url") ? String(value) : String(value).replace(/\bhttps?:\/\//gi, ""));

export const fillTemplate = (template: string, vars: Record<string, string | number>) =>
  template.replace(/\{\{\s*([a-z_]+)\s*\}\}/g, (_, name: string) => (vars[name] === undefined ? "" : defang(name, vars[name])));

async function log(d1: D1Like, message: EmailMessage, to: string, result: EmailResult & { status: "sent" | "failed" | "skipped" }) {
  try {
    await d1.prepare("INSERT INTO email_log (id, org_id, to_email, template, subject, status, error, provider_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .bind(newId("eml"), message.orgId ?? null, to.slice(0, 160), message.template.slice(0, 80), message.subject.slice(0, 200), result.status, result.error?.slice(0, 300) ?? null, result.id ?? null, nowIso()).run();
  } catch (error) {
    console.error("[email] log", error);
  }
}

export async function emailConfigured() {
  return Boolean(await readSecret("RESEND_API_KEY"));
}

export async function sendEmail(d1: D1Like, message: EmailMessage): Promise<EmailResult> {
  const recipients = (Array.isArray(message.to) ? message.to : [message.to]).map((item) => item.trim().toLocaleLowerCase("en-US")).filter((item) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(item));
  if (!recipients.length) return { sent: false, error: "Alıcı yok." };
  const key = await readSecret("RESEND_API_KEY");
  if (!key) {
    for (const to of recipients) await log(d1, message, to, { sent: false, status: "skipped", error: "RESEND_API_KEY tanımlı değil" });
    return { sent: false, error: "E-posta servisi yapılandırılmadı." };
  }
  const from = (await readSecret("EMAIL_FROM")) || "Qualytiq <bildirim@qualytiq.com>";
  const support = await d1.prepare("SELECT value FROM system_settings WHERE key = 'support_email'").first<{ value: string }>().catch(() => null);
  const replyTo = message.replyTo || support?.value || undefined;
  // Her alıcıya ayrı ileti: alıcılar birbirinin adresini görmez.
  let last: EmailResult = { sent: false };
  for (const to of recipients) {
    try {
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
        body: JSON.stringify({ from, to: [to], subject: message.subject, text: message.text, html: textToHtml(message.text), ...(replyTo ? { reply_to: replyTo } : {}) }),
        signal: AbortSignal.timeout(15_000),
      });
      const data = await response.json().catch(() => ({})) as { id?: string; message?: string };
      last = response.ok ? { sent: true, id: data.id } : { sent: false, error: `Resend ${response.status}: ${data.message ?? "gönderilemedi"}` };
    } catch (error) {
      last = { sent: false, error: error instanceof Error ? error.message : "Ağ hatası" };
    }
    await log(d1, message, to, { ...last, status: last.sent ? "sent" : "failed" });
  }
  return last;
}

/** /admin'de düzenlenen şablonla gönderir; şablon yoksa verilen yedek metin kullanılır. */
export async function sendTemplate(d1: D1Like, key: string, to: string | string[], vars: Record<string, string | number>, options: { orgId?: string | null; fallback?: { subject: string; body: string } } = {}) {
  const row = await d1.prepare("SELECT subject, body FROM email_templates WHERE key = ?").bind(key).first<{ subject: string; body: string }>().catch(() => null);
  const source = row ?? options.fallback;
  if (!source) return { sent: false, error: `Şablon bulunamadı: ${key}` } satisfies EmailResult;
  return sendEmail(d1, { to, subject: fillTemplate(source.subject, vars), text: fillTemplate(source.body, vars), orgId: options.orgId, template: key });
}

export const firstName = (name: string | null | undefined) => (name ?? "").trim().split(/\s+/)[0] || "";

/** Hesap güvenliği uyarısı (şifre/2FA/e-posta değişikliği): hesap sahibine düz metin bildirim; gönderilemezse akış sürer. */
export function sendSecurityAlert(d1: D1Like, input: { to: string; orgId: string; name: string; subject: string; change: string }) {
  if (!input.to) return Promise.resolve({ sent: false } as EmailResult);
  return sendEmail(d1, {
    to: input.to, orgId: input.orgId, template: "security:alert", subject: input.subject,
    text: `Merhaba ${firstName(input.name)},\n\n${input.change}\n\nBu değişikliği siz yaptıysanız bir şey yapmanıza gerek yok. Siz yapmadıysanız bu e-postayı yanıtlayarak hemen destek ekibimize yazın; hesabınızı birlikte güvenceye alalım.`,
  }).catch(() => ({ sent: false } as EmailResult));
}
