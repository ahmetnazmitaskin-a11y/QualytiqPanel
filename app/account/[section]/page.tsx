import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import AccountPage, { type AccountSectionKey } from "../../components/account-page";

const accountSectionKeys: AccountSectionKey[] = ["profile", "workspaces", "support", "security", "activity", "notifications", "language", "appearance", "privacy"];
/* Şirkete ait bölümler kişisel hesaptan çıktı; eski adresler yeni yerine gider. */
const movedSections: Record<string, string> = { sharing: "/account/workspaces", billing: "/dashboard/billing" };

export const metadata: Metadata = {
  title: "Hesabım — Qualytiq",
  description: "Qualytiq kişisel hesabınızı, işletmelerinizi, güvenlik ve tercihlerinizi yönetin.",
};

export default async function AccountSectionRoute({ params }: { params: Promise<{ section: string }> }) {
  const { section } = await params;
  if (movedSections[section]) redirect(movedSections[section]);
  if (!accountSectionKeys.includes(section as AccountSectionKey)) notFound();
  return <AccountPage section={section as AccountSectionKey} />;
}
