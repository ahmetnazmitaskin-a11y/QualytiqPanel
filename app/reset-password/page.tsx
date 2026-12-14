import type { Metadata } from "next";
import { localizeMetadata } from "@/lib/site/i18n/metadata";
import { ResetPasswordScreen } from "../components/auth/password-recovery";

const METADATA: Metadata = {
  alternates: { canonical: "/reset-password" },
  title: "Yeni şifre — Qualytiq",
  description: "Qualytiq hesabınız için yeni bir şifre belirleyin.",
};

/** Başlık seçili dilde sayfanın adıdır (lib/site/i18n/metadata.ts). */
export function generateMetadata() {
  return localizeMetadata("reset-password", METADATA);
}

export default function ResetPasswordRoute() {
  return <ResetPasswordScreen />;
}
