import { DashboardRoute } from "../../components/dashboard-app";

// Filtreler (query, platform, branch, sentiment, sort, page) ReviewsCenter içinde adresten okunur ve adrese yazılır.
export default function ReviewsRoute() {
  return <DashboardRoute activePage="reviews" />;
}
