import { DashboardRoute } from "../../components/dashboard-app";

type RouteProps = { searchParams: Promise<{ review?: string | string[] }> };

export default async function AIResponsesRoute({ searchParams }: RouteProps) {
  const params = await searchParams;
  const value = Array.isArray(params.review) ? params.review[0] : params.review;
  const reviewId = Number(value);
  return <DashboardRoute activePage="ai" initialReviewId={Number.isInteger(reviewId) && reviewId > 0 ? reviewId : undefined} />;
}
