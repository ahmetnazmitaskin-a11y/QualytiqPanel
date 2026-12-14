import { BUSINESSES } from "@/lib/site/businesses";
import { HELP_ARTICLES } from "@/lib/help/articles";
import { HELP_TOPICS } from "@/lib/help/topics";
import { LEGAL_DOCUMENTS } from "@/lib/legal/documents";

/*
 * Tanıtım sitesinin herkese açık sayfaları — tek kaynak. Site haritası (app/sitemap.ts), ziyaret sayacının kabul ettiği yollar
 * (app/api/public/visit) ve /admin › Site › Sayfalar aynı listeyi okur. Panel, giriş sonrası ve yönetim sayfaları burada yoktur.
 */

export type SitePageGroup = "main" | "auth" | "sector" | "help" | "legal";
export type SitePage = { path: string; title: string; group: SitePageGroup; priority: number; indexed: boolean };

export const SITE_PAGE_GROUP_LABELS: Record<SitePageGroup, string> = { main: "Ana sayfalar", auth: "Giriş ve kayıt", sector: "Sektörler", help: "Yardım merkezi", legal: "Yasal" };

const MAIN: [path: string, title: string, priority: number][] = [
  ["/", "Ana sayfa", 1], ["/qualytiq-ai", "Qualytiq AI", 0.9], ["/fiyatlandirma", "Fiyatlandırma", 0.9], ["/ozellikler", "Özellikler", 0.8],
  ["/analiz-ve-raporlar", "Analiz ve raporlar", 0.7], ["/entegrasyonlar", "Entegrasyonlar", 0.7], ["/guvenlik", "Güvenlik", 0.7],
  ["/yanit-standardi", "Yanıt standardı", 0.7], ["/sektorler", "Sektörler", 0.6], ["/sektorler/tum-isletmeler", "Tüm işletmeler", 0.6],
  ["/sss", "Sık sorulan sorular", 0.6], ["/hakkimizda", "Hakkımızda", 0.5], ["/iletisim", "İletişim", 0.5], ["/status", "Sistem durumu", 0.3],
];

export const SITE_PAGES: SitePage[] = [
  ...MAIN.map(([path, title, priority]): SitePage => ({ path, title, group: "main", priority, indexed: true })),
  { path: "/signup", title: "Kayıt", group: "auth", priority: 0.6, indexed: true },
  { path: "/giris", title: "Giriş", group: "auth", priority: 0, indexed: false },
  { path: "/forgot-password", title: "Şifremi unuttum", group: "auth", priority: 0, indexed: false },
  ...BUSINESSES.map((item): SitePage => ({ path: `/sektorler/${item.slug}`, title: item.name, group: "sector", priority: 0.5, indexed: true })),
  { path: "/help", title: "Yardım merkezi", group: "help", priority: 0.5, indexed: true },
  ...HELP_TOPICS.map((topic): SitePage => ({ path: `/help/konu/${topic.id}`, title: topic.title, group: "help", priority: 0.5, indexed: true })),
  ...HELP_ARTICLES.map((article): SitePage => ({ path: `/help/${article.slug}`, title: article.title, group: "help", priority: 0.4, indexed: true })),
  { path: "/legal", title: "Yasal belgeler", group: "legal", priority: 0.3, indexed: true },
  ...LEGAL_DOCUMENTS.map((document): SitePage => ({ path: `/legal/${document.slug}`, title: document.title, group: "legal", priority: 0.2, indexed: true })),
];

const BY_PATH = new Map(SITE_PAGES.map((page) => [page.path, page]));

/** Yolu sorgu ve sondaki eğik çizgiden arındırır; listede yoksa null (ziyaret sayacı yalnız bilinen sayfaları kaydeder). */
export function knownSitePath(raw: unknown): string | null {
  if (typeof raw !== "string" || raw.length > 300 || !raw.startsWith("/")) return null;
  const path = raw.split(/[?#]/)[0].replace(/\/+$/, "") || "/";
  return BY_PATH.has(path) ? path : null;
}

export const sitePage = (path: string) => BY_PATH.get(path) ?? null;
