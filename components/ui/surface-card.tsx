import type { HTMLAttributes } from "react";
import { cn } from "@/lib/utils";
import styles from "./shared-primitives.module.css";

export type SurfaceCardProps = HTMLAttributes<HTMLDivElement> & {
  padded?: boolean;
  subtle?: boolean;
};

export function SurfaceCard({ padded = true, subtle = false, className, ...props }: SurfaceCardProps) {
  return (
    <div
      data-slot="surface-card"
      className={cn(styles.surface, padded && styles.surfacePadded, subtle && styles.surfaceSubtle, className)}
      {...props}
    />
  );
}
