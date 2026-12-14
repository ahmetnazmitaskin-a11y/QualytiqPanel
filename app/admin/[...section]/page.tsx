import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AdminApp } from "../../components/admin/admin-app";
import { isAdminSection } from "../../components/admin/admin-sections";

export const metadata: Metadata = { title: "Qualytiq Yönetim", robots: { index: false, follow: false } };

export default async function AdminSectionRoute({ params }: { params: Promise<{ section: string[] }> }) {
  const { section } = await params;
  // Bilinmeyen bölüm sessizce Genel bakış'a düşmez; ayrıntı adresleri en fazla iki parçadır (/admin/<bölüm>/<kimlik>).
  if (!isAdminSection(section[0]) || section.length > 2) notFound();
  return <AdminApp />;
}
