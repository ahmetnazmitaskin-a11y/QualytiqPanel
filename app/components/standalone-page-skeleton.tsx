import { PageSkeleton } from "@/components/page-skeleton";

export default function StandalonePageSkeleton({ label = "Sayfa" }: { label?: string }) {
  return <PageSkeleton label={label} variant="standalone" />;
}
