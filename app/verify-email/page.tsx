import type { Metadata } from "next";
import { VerifyEmailScreen } from "../components/auth/verify-email";

export const metadata: Metadata = { title: "E-posta doğrulama — Qualytiq", robots: { index: false, follow: false }, referrer: "no-referrer" };

export default function VerifyEmailRoute() {
  return <VerifyEmailScreen />;
}
