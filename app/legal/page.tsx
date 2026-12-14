import type { Metadata } from "next";
import { localizeMetadata } from "@/lib/site/i18n/metadata";
import { LegalIndex } from "../components/legal/legal-layout";

const METADATA: Metadata = {
  alternates: { canonical: "/legal" },
  title: "Yasal metinler — Qualytiq",
  description: "Qualytiq kullanım koşulları, gizlilik politikası, KVKK aydınlatma metni ve diğer yasal metinler.",
};

/** Başlık seçili dilde sayfanın adıdır (lib/site/i18n/metadata.ts). */
export function generateMetadata() {
  return localizeMetadata("legal", METADATA);
}

export default function LegalRoute() {
  return <LegalIndex />;
}
