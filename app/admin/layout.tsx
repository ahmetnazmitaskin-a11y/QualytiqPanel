import type { ReactNode } from "react";
import "../panel.css";

/** Yönetim alanı panel stillerini kullanır; tanıtım sitesi bu ağır dosyayı yüklemez. */
export default function AdminLayout({ children }: { children: ReactNode }) {
  return children;
}
