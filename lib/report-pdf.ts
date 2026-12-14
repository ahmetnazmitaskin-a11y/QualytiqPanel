"use client";

import { reportHtml, type ReportContent } from "@/lib/report-print";

/*
 * Rapor PDF'i tarayıcıda üretilir ve doğrudan indirilir (yeni pencere ya da yazdırma penceresi açılmaz).
 * Akış: rapor HTML'i gizli bir çerçevede A4 içerik genişliğinde dizilir; sayfa sonları blok sınırlarından seçilir
 * (satır ortadan bölünmez); tüm içerik SVG foreignObject ile tuvale çizilir, her A4 sayfa JPEG olarak kesilir ve
 * dış bağımlılık olmadan yazılan küçük bir PDF dosyasına (her sayfa bir görsel) yerleştirilir.
 */

const PAGE_W = 794; // A4, 96 dpi
const PAGE_H = 1123;
const MARGIN = 48;
const CONTENT_W = PAGE_W - MARGIN * 2;
const CONTENT_H = PAGE_H - MARGIN * 2;
const SCALE = 2; // keskin metin için 2x tuval

const fileName = (title: string) => `${title.replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "").toLocaleLowerCase("tr-TR") || "rapor"}.pdf`;

/** Rapor HTML'ini gizli çerçevede dizer; yükseklik ve güvenli sayfa sonlarını döner. */
async function layout(html: string) {
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.tabIndex = -1;
  frame.style.cssText = `position:fixed;left:-10000px;top:0;width:${CONTENT_W}px;height:1px;border:0;visibility:hidden;`; // 1 px: kaydırma yüksekliği yalnız içeriği ölçer
  document.body.appendChild(frame);
  try {
    await new Promise<void>((resolve) => { frame.onload = () => resolve(); frame.srcdoc = html; });
    const doc = frame.contentDocument!;
    const height = Math.ceil(Math.max(doc.body.scrollHeight, doc.body.getBoundingClientRect().height));
    // Bölünebilecek yerler: üst düzey blokların, tablo satırlarının ve liste öğelerinin alt kenarları.
    const edges = new Set<number>([height]);
    doc.querySelectorAll("body > *, tr, li, .kpis, .summary, h2").forEach((node) => {
      const box = (node as HTMLElement).getBoundingClientRect();
      edges.add(Math.ceil(box.bottom));
      if (node.tagName === "H2") edges.add(Math.floor(box.top)); // başlıktan önce bölmek tercih edilir
    });
    const sorted = [...edges].filter((value) => value > 0).sort((a, b) => a - b);
    const breaks: number[] = [0];
    while (breaks[breaks.length - 1] + CONTENT_H < height) {
      const start = breaks[breaks.length - 1];
      const fit = sorted.filter((edge) => edge > start + CONTENT_H * 0.5 && edge <= start + CONTENT_H).pop();
      breaks.push(fit ?? start + CONTENT_H);
    }
    breaks.push(height);
    const markup = new XMLSerializer().serializeToString(doc.documentElement);
    return { height, breaks, markup };
  } finally {
    frame.remove();
  }
}

/** Dizilmiş içeriği tek uzun tuvale çizer (SVG foreignObject). */
async function rasterize(markup: string, height: number) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${CONTENT_W}" height="${height}"><foreignObject x="0" y="0" width="100%" height="100%">${markup}</foreignObject></svg>`;
  const image = new Image();
  image.decoding = "async";
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await image.decode();
  const canvas = document.createElement("canvas");
  canvas.width = CONTENT_W * SCALE;
  canvas.height = height * SCALE;
  const context = canvas.getContext("2d")!;
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas;
}

/** Uzun tuvali A4 sayfalara keser; her sayfa beyaz kenar boşluklu bir JPEG olur. */
function slice(source: HTMLCanvasElement, breaks: number[]) {
  const pages: Uint8Array[] = [];
  for (let index = 0; index < breaks.length - 1; index += 1) {
    const top = breaks[index];
    const part = breaks[index + 1] - top;
    const page = document.createElement("canvas");
    page.width = PAGE_W * SCALE;
    page.height = PAGE_H * SCALE;
    const context = page.getContext("2d")!;
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, page.width, page.height);
    context.drawImage(source, 0, top * SCALE, CONTENT_W * SCALE, part * SCALE, MARGIN * SCALE, MARGIN * SCALE, CONTENT_W * SCALE, part * SCALE);
    context.fillStyle = "#8a8a94";
    context.font = `${11 * SCALE}px system-ui, sans-serif`;
    context.textAlign = "right";
    context.fillText(`${index + 1} / ${breaks.length - 1}`, (PAGE_W - MARGIN) * SCALE, (PAGE_H - MARGIN / 2) * SCALE);
    const base64 = page.toDataURL("image/jpeg", 0.9).split(",")[1];
    pages.push(Uint8Array.from(atob(base64), (char) => char.charCodeAt(0)));
  }
  return pages;
}

/** Her sayfası bir JPEG olan en küçük geçerli PDF (1.4) dosyasını yazar. */
function writePdf(pages: Uint8Array[], title: string) {
  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [];
  let length = 0;
  const push = (part: string | Uint8Array) => { const bytes = typeof part === "string" ? encoder.encode(part) : part; chunks.push(bytes); length += bytes.length; };
  const object = (id: number, body: string | (string | Uint8Array)[]) => { offsets[id] = length; push(`${id} 0 obj\n`); (Array.isArray(body) ? body : [body]).forEach(push); push("\nendobj\n"); };
  const width = 595.28; // A4, pt
  const height = 841.89;
  const count = pages.length;
  // 1 katalog, 2 sayfa ağacı, 3 bilgi; her sayfa için: sayfa, görsel, içerik akışı.
  push("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n");
  object(1, "<< /Type /Catalog /Pages 2 0 R >>");
  object(2, `<< /Type /Pages /Count ${count} /Kids [${pages.map((_, index) => `${4 + index * 3} 0 R`).join(" ")}] >>`);
  const safeTitle = title.replace(/[()\\]/g, "").replace(/[^\x20-\x7E]/g, (char) => ({ "ç": "c", "Ç": "C", "ğ": "g", "Ğ": "G", "ı": "i", "İ": "I", "ö": "o", "Ö": "O", "ş": "s", "Ş": "S", "ü": "u", "Ü": "U" })[char] ?? "");
  object(3, `<< /Title (${safeTitle}) /Producer (Qualytiq) >>`);
  pages.forEach((jpeg, index) => {
    const pageId = 4 + index * 3;
    const draw = `q ${width} 0 0 ${height} 0 0 cm /Im0 Do Q`;
    object(pageId, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${width} ${height}] /Resources << /XObject << /Im0 ${pageId + 1} 0 R >> >> /Contents ${pageId + 2} 0 R >>`);
    object(pageId + 1, [`<< /Type /XObject /Subtype /Image /Width ${PAGE_W * SCALE} /Height ${PAGE_H * SCALE} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`, jpeg, "\nendstream"]);
    object(pageId + 2, `<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`);
  });
  const xref = length;
  const total = 4 + count * 3;
  push(`xref\n0 ${total}\n0000000000 65535 f \n`);
  for (let id = 1; id < total; id += 1) push(`${String(offsets[id]).padStart(10, "0")} 00000 n \n`);
  push(`trailer\n<< /Size ${total} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${xref}\n%%EOF`);
  return new Blob(chunks as BlobPart[], { type: "application/pdf" });
}

/** Raporu PDF olarak üretir ve bilgisayara indirir. */
export async function downloadReportPdf(content: ReportContent) {
  await downloadHtmlPdf(reportHtml(content), content.title);
}

/** Herhangi bir yazdırma HTML'ini (rapor, fatura) aynı yolla A4 PDF'e çevirip indirir. */
export async function downloadHtmlPdf(source: string, title: string, name = fileName(title)) {
  // Yazdırma kuralları (@page) PDF'te kullanılmaz; kenar boşluğu sayfa kesiminde verilir.
  const html = source.replace(/@page \{[^}]*\}/, "").replace("<body>", "<body style=\"margin:0;background:#fff\">");
  const { height, breaks, markup } = await layout(html);
  const canvas = await rasterize(markup, height);
  const blob = writePdf(slice(canvas, breaks), title);
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
}
