import type { ReactNode } from "react";
import "../panel.css";
import { DashboardLayoutShell } from "../components/dashboard-app";

export default function DashboardLayout({ children }: { children: ReactNode }) {
  return <DashboardLayoutShell>{children}</DashboardLayoutShell>;
}
