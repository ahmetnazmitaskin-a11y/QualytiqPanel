import type { Metadata } from "next";
import "@fontsource-variable/dm-sans";
import { QUALYTIQ_THEME_BOOTSTRAP_SCRIPT } from "@/lib/theme";
import { MotionProvider } from "@/components/ui/motion-provider";
// Site yalnız panel stillerinin kullandığı alt kümesini yükler (scripts/split-site-css.mjs); panel rotaları app/panel.css yükler.
import "./site-base.css";
import "./palette.css";

import { SITE_URL as siteUrl } from "@/lib/site/url";

export const metadata: Metadata = {
    metadataBase: new URL(siteUrl),
    title: "Qualytiq — Yorum yönetimi ve Qualytiq AI yanıt motoru",
    description: "Google, Trustpilot, Tripadvisor, Booking.com ve Hotels.com yorumlarını tek panelde toplayın. Qualytiq AI riskini tartar, markanızın sesiyle yanıtı yazar; karar sizindir.",
    applicationName: "Qualytiq",
    icons: {
      icon: [
        { url: "/brand/logo/icon/svg/icon-master.svg", type: "image/svg+xml" },
        { url: "/brand/logo/icon/png/32x32/icon-master.png", sizes: "32x32", type: "image/png" },
      ],
      apple: { url: "/brand/logo/icon/png/apple-touch-icon-180.png", sizes: "180x180" },
    },
    openGraph: {
      title: "Qualytiq — Yorum yönetimi ve Qualytiq AI",
      description: "Bütün yorumlarınız tek panelde. Yanıtları Qualytiq AI hazırlar; karar sizindir.",
      siteName: "Qualytiq",
      images: [{ url: "/og/home.png", width: 1200, height: 630, alt: "Qualytiq — yorum yönetimi ve Qualytiq AI" }],
      locale: "tr_TR",
      type: "website",
    },
    twitter: {
      card: "summary_large_image",
      title: "Qualytiq — Yorum yönetimi ve Qualytiq AI",
      description: "Bütün yorumlarınız tek panelde. Yanıtları Qualytiq AI hazırlar; karar sizindir.",
      images: ["/og/home.png"],
    },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="tr" data-theme="light" suppressHydrationWarning>
      <head>
        <script
          id="qualytiq-theme-bootstrap"
          dangerouslySetInnerHTML={{ __html: QUALYTIQ_THEME_BOOTSTRAP_SCRIPT }}
        />
      </head>
      <body>
        <MotionProvider>{children}</MotionProvider>
      </body>
    </html>
  );
}
