import { DashboardRoute } from "../../components/dashboard-app";

type RouteProps = { searchParams: Promise<{ branch?: string | string[] }> };

export default async function BranchesRoute({ searchParams }: RouteProps) {
  const params = await searchParams;
  const branch = Array.isArray(params.branch) ? params.branch[0] : params.branch;
  return <DashboardRoute activePage="branches" initialBranchName={branch} />;
}
