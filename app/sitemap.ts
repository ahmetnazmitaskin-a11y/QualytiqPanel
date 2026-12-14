import type { MetadataRoute } from "next";
import { SITE_PAGES } from "@/lib/site/pages";
import { SITE_URL } from "@/lib/site/url";

/* Tanıtım sitesinin dizine açık sayfaları (lib/site/pages.ts). Panel, giriş ve yönetim sayfaları dizine eklenmez (robots.ts). */

export default function sitemap(): MetadataRoute.Sitemap {
  return SITE_PAGES.filter((page) => page.indexed).map((page) => ({ url: new URL(page.path, SITE_URL).toString(), changeFrequency: "weekly", priority: page.priority }));
}
