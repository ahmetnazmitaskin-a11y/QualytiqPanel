import { DashboardRoute, type SettingsTab } from "../../components/dashboard-app";

const settingsTabs = new Set<SettingsTab>(["profile", "billing", "business", "legal", "tone", "responses", "ai", "knowledge", "instructions", "localization", "notifications", "reports", "security", "api", "data"]);
type RouteProps = { searchParams: Promise<{ tab?: string | string[] }> };

export default async function SettingsRoute({ searchParams }: RouteProps) {
  const params = await searchParams;
  const tabValue = Array.isArray(params.tab) ? params.tab[0] : params.tab;
  const tab = tabValue && settingsTabs.has(tabValue as SettingsTab) ? tabValue as SettingsTab : "business";
  return <DashboardRoute activePage="settings" initialSettingsTab={tab} />;
}
