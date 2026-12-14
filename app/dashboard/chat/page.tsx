import { DashboardRoute } from "../../components/dashboard-app";

type RouteProps = { searchParams: Promise<{ prompt?: string | string[] }> };

export default async function ChatRoute({ searchParams }: RouteProps) {
  const params = await searchParams;
  const prompt = Array.isArray(params.prompt) ? params.prompt[0] : params.prompt;
  return <DashboardRoute activePage="chat" initialChatPrompt={prompt ?? ""} />;
}
