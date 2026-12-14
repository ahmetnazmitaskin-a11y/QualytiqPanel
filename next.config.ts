import type { NextConfig } from "next";
import { securityHeaders } from "./lib/security/headers";

const nextConfig: NextConfig = {
  // Başlık, açıklama, canonical ve og etiketleri her istemcide <head> içinde gelsin; akışla gövdeye
  // ertelenen metadata, JS çalıştırmayan okuyucularda (önizleme, SEO araçları) görünmüyordu.
  htmlLimitedBots: /./,
  // Bütün yanıtlarda güvenlik başlıkları (lib/security/headers.ts); API yanıtları ayrıca önbelleğe alınmaz.
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders(process.env.NODE_ENV === "production") },
      { source: "/api/:path*", headers: [{ key: "Cache-Control", value: "no-store" }] },
    ];
  },
};

export default nextConfig;
