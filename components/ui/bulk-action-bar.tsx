import type { HTMLAttributes, ReactNode } from "react";
import { cn } from "@/lib/utils";
import styles from "./shared-primitives.module.css";

export type BulkActionBarProps = Omit<HTMLAttributes<HTMLDivElement>, "children"> & {
  selectedCount: number;
  children: ReactNode;
  summary?: ReactNode;
};

export function BulkActionBar({
  selectedCount,
  children,
  summary,
  className,
  "aria-label": ariaLabel = "Toplu işlemler",
  ...props
}: BulkActionBarProps) {
  return (
    <div role="toolbar" aria-label={ariaLabel} className={cn(styles.bulkBar, className)} {...props}>
      <span className={styles.bulkSummary}>{summary ?? `${selectedCount} yorum seçildi`}</span>
      <div className={styles.bulkActions}>{children}</div>
    </div>
  );
}
