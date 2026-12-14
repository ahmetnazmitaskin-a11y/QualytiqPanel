"use client";

import { downloadHtmlPdf } from "@/lib/report-pdf";

/*
 * Qualytiq fatura PDF'i (2026-12-11): özel tasarımlı A4 belge tarayıcıda üretilir ve doğrudan iner (lib/report-pdf.ts ile aynı yol).
 * Yazı tipi gömülmez (SVG foreignObject dış yazı tipi yükleyemez); sistem sans-serif kullanılır. Satıcı adres/vergi bilgisi
 * uydurulmaz: kartla ödemelerde resmî vergi faturasını satıcı kayıtlı Paddle düzenler ve e-postayla gönderir.
 */

export type InvoicePdfData = {
  number: string;
  issuedAt: string;
  paidAt: string;
  status: string;
  description: string;
  plan: string;
  method: string;
  amount: number;
  lines: { label: string; amount: number }[];
  customer: { name: string; taxNumber?: string; taxOffice?: string; address?: string; city?: string; email?: string } | null;
};

const escape = (value: string) => value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" })[char]!);
const money = (value: number) => `${value < 0 ? "−" : ""}${Math.abs(value).toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} USD`;

export function invoiceHtml(data: InvoicePdfData) {
  const paid = data.status === "Ödendi";
  const customer = data.customer;
  const customerLines = customer ? [
    customer.taxNumber || customer.taxOffice ? `VKN/TCKN ${[customer.taxNumber, customer.taxOffice].filter(Boolean).join(" · ")}` : "",
    [customer.address, customer.city].filter(Boolean).join(", "),
    customer.email ?? "",
  ].filter(Boolean) : [];
  return `<!doctype html><html lang="tr"><head><meta charset="utf-8"><title>${escape(data.number)}</title>
<style>
  @page { size: A4; margin: 16mm; }
  * { box-sizing: border-box; }
  body { margin: 0; color: #18181b; font: 12.5px/1.55 "DM Sans", "Segoe UI", system-ui, sans-serif; }
  .top { display: flex; justify-content: space-between; align-items: flex-start; padding: 30px 32px; border-radius: 20px; background: linear-gradient(135deg, #1d1b3a 0%, #2b2766 55%, #4a3aa8 100%); color: #fff; }
  .brand { font-size: 26px; font-weight: 600; letter-spacing: -0.03em; }
  .brand small { display: block; margin-top: 4px; color: rgba(255,255,255,.7); font-size: 11px; font-weight: 400; letter-spacing: 0; }
  .doc { text-align: right; }
  .doc span { display: block; color: rgba(255,255,255,.7); font-size: 11px; letter-spacing: .12em; text-transform: uppercase; }
  .doc b { display: block; margin: 4px 0 10px; font-size: 20px; font-weight: 600; letter-spacing: -0.01em; }
  .chip { display: inline-block; font-style: normal; padding: 3px 12px; border-radius: 999px; font-size: 11px; font-weight: 600; letter-spacing: .06em; }
  .chip.paid { background: #dcfce7; color: #166534; }
  .chip.open { background: #fef3c7; color: #92400e; }
  .parties { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-top: 22px; }
  .party { padding: 16px 18px; border: 1px solid #e7e7ec; border-radius: 14px; }
  .party span { display: block; margin-bottom: 6px; color: #71717a; font-size: 10.5px; letter-spacing: .1em; text-transform: uppercase; }
  .party b { display: block; font-size: 14px; font-weight: 600; }
  .party p { margin: 2px 0 0; color: #52525b; }
  .meta { display: grid; grid-template-columns: repeat(4, 1fr); margin-top: 16px; border: 1px solid #e7e7ec; border-radius: 14px; }
  .meta div { padding: 12px 16px; }
  .meta div + div { border-left: 1px solid #e7e7ec; }
  .meta span { display: block; color: #71717a; font-size: 10.5px; }
  .meta b { font-size: 12.5px; font-weight: 600; }
  table { width: 100%; margin-top: 22px; border-collapse: collapse; }
  th { padding: 0 0 10px; border-bottom: 1px solid #18181b; color: #71717a; font-size: 10.5px; font-weight: 500; letter-spacing: .08em; text-align: left; text-transform: uppercase; }
  td { padding: 13px 0; border-bottom: 1px solid #ececf1; }
  .n { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .total { display: flex; justify-content: flex-end; margin-top: 18px; }
  .total div { min-width: 260px; padding: 16px 20px; border-radius: 14px; background: #f4f3ff; }
  .total p { display: flex; justify-content: space-between; margin: 0; color: #52525b; }
  .total p + p { margin-top: 8px; padding-top: 10px; border-top: 1px solid #dddcf5; color: #18181b; font-size: 17px; font-weight: 600; }
  footer { margin-top: 34px; padding-top: 14px; border-top: 1px solid #ececf1; color: #8a8a94; font-size: 10.5px; }
</style></head><body>
<section class="top">
  <div class="brand">Qualytiq<small>Yorum yönetimi ve AI yanıt platformu · qualytiq.com</small></div>
  <div class="doc"><span>Fatura</span><b>${escape(data.number)}</b><em class="chip ${paid ? "paid" : "open"}">${escape(data.status.toLocaleUpperCase("tr-TR"))}</em></div>
</section>
<section class="parties">
  <div class="party"><span>Düzenleyen</span><b>Qualytiq</b><p>qualytiq.com</p><p>destek@qualytiq.com</p></div>
  <div class="party"><span>Fatura edilen</span><b>${escape(customer?.name || "—")}</b>${customerLines.map((line) => `<p>${escape(line)}</p>`).join("")}</div>
</section>
<section class="meta">
  <div><span>Fatura tarihi</span><b>${escape(data.issuedAt)}</b></div>
  <div><span>Ödeme tarihi</span><b>${escape(data.paidAt || "—")}</b></div>
  <div><span>Ödeme yöntemi</span><b>${escape(data.method || "—")}</b></div>
  <div><span>Paket</span><b>${escape(data.plan || "—")}</b></div>
</section>
<table><thead><tr><th>Açıklama</th><th class="n">Tutar</th></tr></thead><tbody>
${data.lines.map((line) => `<tr><td>${escape(line.label)}</td><td class="n">${money(line.amount)}</td></tr>`).join("")}
</tbody></table>
<div class="total"><div><p><span>Ara toplam</span><span class="n">${money(data.amount)}</span></p><p><span>Toplam</span><span class="n">${money(data.amount)}</span></p></div></div>
<footer>${escape(data.description)} · Tutarlar USD'dir. Kartla yapılan ödemelerde vergiler ödeme sağlayıcısı Paddle tarafından eklenir ve resmî vergi faturası e-postanıza gönderilir. Bu belge Qualytiq tarafından oluşturuldu.</footer>
</body></html>`;
}

export async function downloadInvoicePdf(data: InvoicePdfData) {
  await downloadHtmlPdf(invoiceHtml(data), `Qualytiq fatura ${data.number}`, `qualytiq-fatura-${data.number.toLocaleLowerCase("en-US")}.pdf`);
}
