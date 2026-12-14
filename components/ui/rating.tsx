import { Star } from "lucide-react";
import type { HTMLAttributes } from "react";
import { cn } from "@/lib/utils";
import styles from "./shared-primitives.module.css";

export type RatingProps = Omit<HTMLAttributes<HTMLSpanElement>, "children"> & {
  value: number;
  max?: number;
  size?: number;
};

export function Rating({ value, max = 5, size = 14, className, ...props }: RatingProps) {
  const normalizedValue = Math.max(0, Math.min(max, Math.round(value)));

  return (
    <span
      className={cn(styles.rating, className)}
      role="img"
      aria-label={`${normalizedValue} / ${max} yıldız`}
      {...props}
    >
      {Array.from({ length: max }, (_, index) => (
        <Star
          key={index}
          size={size}
          fill={index < normalizedValue ? "currentColor" : "none"}
          aria-hidden="true"
        />
      ))}
    </span>
  );
}
