import type { Metadata } from "next";
import { AccessClaimScreen } from "../../components/auth/access-claim";

export const metadata: Metadata = { title: "Giriş bağlantısı — Qualytiq", robots: { index: false } };

export default async function AccessRoute({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return <AccessClaimScreen code={code} />;
}
