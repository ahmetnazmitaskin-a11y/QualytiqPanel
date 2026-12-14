import type { Metadata } from "next";
import { localizeMetadata } from "@/lib/site/i18n/metadata";
import { ForgotPasswordScreen } from "../components/auth/password-recovery";

const METADATA: Metadata = {
  alternates: { canonical: "/forgot-password" },
  title: "Şifremi unuttum — Qualytiq",
  description: "Qualytiq hesabınız için şifre sıfırlama bağlantısı isteyin.",
};

/** Başlık seçili dilde sayfanın adıdır (lib/site/i18n/metadata.ts). */
export function generateMetadata() {
  return localizeMetadata("forgot-password", METADATA);
}

export default function ForgotPasswordRoute() {
  return <ForgotPasswordScreen />;
}
