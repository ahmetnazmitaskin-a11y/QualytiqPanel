import type { Metadata } from "next";
import { localizeMetadata } from "@/lib/site/i18n/metadata";
import { AuthScreen } from "../components/auth/auth-screen";

const METADATA: Metadata = {
  alternates: { canonical: "/giris" },
  title: "Giriş yap — Qualytiq",
  description: "Qualytiq hesabınıza giriş yapın; yorum kuyruğunuz, AI yanıt taslaklarınız ve raporlarınız sizi bekliyor.",
  robots: { index: false },
};

/** Başlık seçili dilde sayfanın adıdır (lib/site/i18n/metadata.ts). */
export function generateMetadata() {
  return localizeMetadata("giris", METADATA);
}

export default function LoginRoute() {
  return <AuthScreen initial="login" />;
}
