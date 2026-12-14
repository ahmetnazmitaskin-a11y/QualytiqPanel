import { PageSkeleton } from "@/components/page-skeleton";

type DashboardPageSkeletonProps = { label?: string };

export default function DashboardPageSkeleton({ label = "Sayfa" }: DashboardPageSkeletonProps) {
  return <PageSkeleton label={label} variant="dashboard" />;
}
