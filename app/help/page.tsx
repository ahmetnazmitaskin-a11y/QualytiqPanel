import type { Metadata } from "next";
import { localizeMetadata } from "@/lib/site/i18n/metadata";
import HelpHome from "../components/help/help-home";

const METADATA: Metadata = {
  alternates: { canonical: "/help" },
  title: "Yardım Merkezi — Qualytiq",
  description: "Qualytiq kurulumu, Google bağlantısı, AI yanıtları, abonelik, ekip ve veri güvenliği rehberleri.",
};

/** Başlık seçili dilde sayfanın adıdır (lib/site/i18n/metadata.ts). */
export function generateMetadata() {
  return localizeMetadata("help", METADATA);
}

export default function HelpRoute() {
  return <HelpHome />;
}
