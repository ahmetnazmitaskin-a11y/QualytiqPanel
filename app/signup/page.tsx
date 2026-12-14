import type { Metadata } from "next";
import { localizeMetadata } from "@/lib/site/i18n/metadata";
import { AuthScreen } from "../components/auth/auth-screen";

const METADATA: Metadata = {
  alternates: { canonical: "/signup" },
  title: "Kayıt ol — Qualytiq",
  description: "Qualytiq hesabınızı oluşturun, işletmenizi birkaç adımda bağlayın. 14 gün ücretsiz, kart gerekmez.",
};

/** Başlık seçili dilde sayfanın adıdır (lib/site/i18n/metadata.ts). */
export function generateMetadata() {
  return localizeMetadata("signup", METADATA);
}

export default function SignupRoute() {
  return <AuthScreen initial="signup" />;
}
