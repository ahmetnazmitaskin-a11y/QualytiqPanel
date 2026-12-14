import type { Metadata } from "next";
import AccountPage from "../components/account-page";

export const metadata: Metadata = {
  title: "Hesabım — Qualytiq",
  description: "Qualytiq profil, güvenlik, çalışma alanı ve bildirim tercihlerinizi yönetin.",
};

export default function AccountRoute() {
  return <AccountPage />;
}
