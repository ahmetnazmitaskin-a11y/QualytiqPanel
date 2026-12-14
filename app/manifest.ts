import type { MetadataRoute } from "next";

// Ana ekrana ekleme ve tarayıcı kabuğu için uygulama bildirimi. Renkler açık tema kanvasıyla aynıdır.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Qualytiq — Yorum yönetimi",
    short_name: "Qualytiq",
    description: "Bütün yorumlarınız tek panelde. Yanıtları Qualytiq AI hazırlar; karar sizindir.",
    start_url: "/dashboard",
    scope: "/",
    display: "standalone",
    background_color: "#f5f5f6",
    theme_color: "#f5f5f6",
    lang: "tr",
    icons: [
      { src: "/brand/logo/icon/svg/icon-master.svg", type: "image/svg+xml", sizes: "any" },
      { src: "/brand/logo/icon/png/512x512/icon-master.png", type: "image/png", sizes: "512x512", purpose: "any" },
      { src: "/brand/logo/icon/png/maskable-192.png", type: "image/png", sizes: "192x192", purpose: "maskable" },
      { src: "/brand/logo/icon/png/maskable-512.png", type: "image/png", sizes: "512x512", purpose: "maskable" },
    ],
  };
}
