import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { AnimatedNumber, type AnimatedNumberProps } from "./animated-number";
import styles from "./shared-primitives.module.css";

export type MetricCardTone = "default" | "info" | "warning" | "danger" | "ai" | "slate";

const toneClass: Record<MetricCardTone, string> = {
  default: styles.metricDefault,
  info: styles.metricInfo,
  warning: styles.metricWarning,
  danger: styles.metricDanger,
  ai: styles.metricAi,
  slate: styles.metricSlate,
};

export type MetricCardProps = Pick<
  AnimatedNumberProps,
  "value" | "decimals" | "prefix" | "suffix" | "format" | "locale" | "animateOnMount"
> & {
  label: ReactNode;
  detail?: ReactNode;
  icon?: ReactNode;
  tone?: MetricCardTone;
  className?: string;
};

export function MetricCard({
  label,
  value,
  detail,
  icon,
  tone = "default",
  className,
  ...numberProps
}: MetricCardProps) {
  return (
    <article data-slot="metric-card" className={cn(styles.metricCard, toneClass[tone], className)}>
      <div className={styles.metricTopline}>
        <span className={styles.metricLabel}>{label}</span>
        {icon ? <span className={styles.metricIcon}>{icon}</span> : null}
      </div>
      <strong className={styles.metricValue}>
        <AnimatedNumber value={value} {...numberProps} />
      </strong>
      {detail ? <span className={styles.metricDetail}>{detail}</span> : null}
    </article>
  );
}
