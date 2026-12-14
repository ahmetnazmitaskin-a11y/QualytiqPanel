import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site/url";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ["/dashboard", "/admin", "/account", "/api/", "/giris", "/access", "/forgot-password", "/reset-password", "/verify-email"] }],
    sitemap: new URL("/sitemap.xml", SITE_URL).toString(),
  };
}
