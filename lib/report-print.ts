"use client";

import { DEFAULT_ORG_LOCALE, formatOrgDate, formatOrgNumber, type OrgLocale } from "@/lib/org-format";

/*
 * Rapor çıktısı: oluşturma anındaki veriler ve AI yönetici özeti (effort high) arşive kaydedilir; "PDF" eylemi
 * raporu marka biçiminde yeni pencerede açar ve tarayıcının PDF olarak kaydet/yazdır penceresini başlatır.
 */

export type ReportContent = {
  title: string;
  business: string;
  period: string;
  scope: string;
  generatedAt: string;
  model?: string;
  summary: string;
  highlights: string[];
  recommendations: string[];
  kpis: { label: string; value: string }[];
  platforms: { name: string; score: number; volume: number; response: number; positive: number; negative: number }[];
  branches: { name: string; score: number; volume: number; responseMinutes: number; risk: number; issue: string }[];
  topics: { praise: string[]; complaints: string[] };
  sections: string[];
  /** İşletmenin biçim tercihleri (Şirket ayarları › Dil ve bölge); eski raporlarda yoksa Türkçe varsayılan. */
  locale?: OrgLocale;
  /** İşletme logosu (Şirket ayarları › Kimlik; küçük PNG/JPEG data URL). */
  logo?: string;
};

const escape = (value: unknown) => String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" })[char] ?? char);
let activeLocale: OrgLocale = DEFAULT_ORG_LOCALE;
/* Rapor içeriği istemcide üretilip saklanır ve başka ekip üyesince yazdırılabilir: her değer kaçışlanır, sayılar sayıya zorlanır,
 * logo yalnız tam biçimli küçük resim data URL'si olarak kabul edilir (aynı kökenli yazdırma penceresinde betik çalışamaz). */
const number = (value: unknown, digits = 0) => escape(formatOrgNumber(Number(value) || 0, activeLocale, digits));
const LOGO_PATTERN = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;

export function reportHtml(content: ReportContent) {
  activeLocale = content.locale ?? DEFAULT_ORG_LOCALE;
  const list = (items: string[]) => items.length ? `<ol>${items.map((item) => `<li>${escape(item)}</li>`).join("")}</ol>` : "<p class=\"muted\">—</p>";
  return `<!doctype html><html lang="tr"><head><meta charset="utf-8"><title>${escape(content.title)}</title>
<style>
  @page { size: A4; margin: 16mm; }
  * { box-sizing: border-box; }
  body { margin: 0; color: #111214; font: 13px/1.55 "DM Sans", system-ui, sans-serif; }
  header { padding: 28px 30px; border-radius: 18px; background: linear-gradient(135deg, #5a5dc4, #4f52b3); color: #fff; }
  header small { opacity: .8; letter-spacing: .04em; text-transform: uppercase; font-size: 11px; }
  header h1 { margin: 6px 0 4px; font-size: 24px; }
  header p { margin: 0; opacity: .85; }
  h2 { margin: 26px 0 10px; font-size: 15px; color: #4f52b3; }
  .kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-top: 18px; }
  .kpi { border: 1px solid #e4e4ea; border-radius: 12px; padding: 12px; }
  .kpi b { display: block; font-size: 20px; }
  .kpi span { color: #6b6b76; font-size: 11px; }
  .summary { border-left: 3px solid #5a5dc4; padding: 4px 0 4px 14px; }
  table { width: 100%; border-collapse: collapse; font-size: 12px; }
  th, td { padding: 8px 6px; border-bottom: 1px solid #ececf1; text-align: left; }
  th { color: #6b6b76; font-weight: 600; }
  td.n, th.n { text-align: right; }
  .cols { display: grid; grid-template-columns: 1fr 1fr; gap: 18px; }
  .muted { color: #6b6b76; }
  footer { margin-top: 28px; color: #8a8a94; font-size: 11px; }
  .org-logo { display: block; max-width: 120px; max-height: 48px; margin-bottom: 10px; object-fit: contain; }
</style></head><body>
<header>${typeof content.logo === "string" && LOGO_PATTERN.test(content.logo) ? `<img class="org-logo" src="${content.logo}" alt="">` : ""}<small>Qualytiq · ${escape(content.business)}</small><h1>${escape(content.title)}</h1><p>${escape(content.period)} · ${escape(content.scope)}</p></header>
<div class="kpis">${content.kpis.map((kpi) => `<div class="kpi"><b>${escape(kpi.value)}</b><span>${escape(kpi.label)}</span></div>`).join("")}</div>
<h2>Yönetici özeti</h2><div class="summary"><p>${escape(content.summary || "AI özeti üretilemedi.")}</p></div>
<div class="cols"><div><h2>Öne çıkan gelişmeler</h2>${list(content.highlights)}</div><div><h2>Öneriler</h2>${list(content.recommendations)}</div></div>
${content.platforms.length ? `<h2>Platformlar</h2><table><thead><tr><th>Platform</th><th class="n">Puan</th><th class="n">Yorum</th><th class="n">Yanıt</th><th class="n">Olumlu</th><th class="n">Olumsuz</th></tr></thead><tbody>${content.platforms.map((row) => `<tr><td>${escape(row.name)}</td><td class="n">${number(row.score, 2)}</td><td class="n">${number(row.volume)}</td><td class="n">%${number(row.response)}</td><td class="n">%${number(row.positive)}</td><td class="n">%${number(row.negative)}</td></tr>`).join("")}</tbody></table>` : ""}
${content.branches.length ? `<h2>Şubeler</h2><table><thead><tr><th>Şube</th><th class="n">Puan</th><th class="n">Yorum</th><th class="n">Yanıt (dk)</th><th class="n">Açık risk</th><th>Öne çıkan şikâyet</th></tr></thead><tbody>${content.branches.map((row) => `<tr><td>${escape(row.name)}</td><td class="n">${number(row.score, 2)}</td><td class="n">${number(row.volume)}</td><td class="n">${number(row.responseMinutes)}</td><td class="n">${number(row.risk)}</td><td>${escape(row.issue)}</td></tr>`).join("")}</tbody></table>` : ""}
<div class="cols"><div><h2>Övülen konular</h2>${list(content.topics.praise)}</div><div><h2>Şikâyet edilen konular</h2>${list(content.topics.complaints)}</div></div>
<footer>${escape(formatOrgDate(content.generatedAt, activeLocale, true))} tarihinde Qualytiq tarafından oluşturuldu${content.model ? ` · AI özeti: ${escape(content.model)}` : ""}.</footer>
</body></html>`;
}

/** Raporu yeni pencerede açar ve yazdır/PDF olarak kaydet penceresini başlatır. Açılır pencere engellenirse HTML dosyası indirilir. */
export function openReportPdf(content: ReportContent) {
  const html = reportHtml(content);
  const popup = window.open("", "_blank", "noopener=no,width=900,height=1100");
  if (popup) {
    popup.document.open();
    popup.document.write(html);
    popup.document.close();
    popup.focus();
    window.setTimeout(() => popup.print(), 350);
    return;
  }
  const url = URL.createObjectURL(new Blob([html], { type: "text/html;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `${content.title.replace(/[^\p{L}\p{N}]+/gu, "-").toLocaleLowerCase("tr-TR")}.html`;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
