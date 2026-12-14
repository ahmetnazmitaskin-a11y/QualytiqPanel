import { notFound, redirect } from "next/navigation";
import { DashboardRoute } from "../../components/dashboard-app";
import { resolveWorkspaceAlias, resolveWorkspaceRoute } from "@/lib/workspace-navigation";

type WorkspaceRouteProps = {
  params: Promise<{ workspace: string[] }>;
};

export default async function WorkspaceRoute({ params }: WorkspaceRouteProps) {
  const { workspace } = await params;
  const alias = resolveWorkspaceAlias(workspace);
  if (alias) redirect(alias);
  const route = resolveWorkspaceRoute(workspace);

  if (!route) notFound();

  return <DashboardRoute activePage={route.menu.key} initialWorkspaceView={route.view.id} />;
}
