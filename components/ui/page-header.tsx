import type { HTMLAttributes, ReactNode } from "react";
import { cn } from "@/lib/utils";
import styles from "./shared-primitives.module.css";

export type PageHeaderProps = HTMLAttributes<HTMLElement> & {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
};

export function PageHeader({ title, description, actions, className, ...props }: PageHeaderProps) {
  return (
    <header data-slot="page-header" className={cn(styles.pageHeader, className)} {...props}>
      <div className={styles.pageHeaderCopy}>
        <h1 data-slot="page-title" className={styles.pageTitle}>{title}</h1>
        {description ? <div data-slot="page-description" className={styles.pageDescription}>{description}</div> : null}
      </div>
      {actions ? <div className={styles.pageActions}>{actions}</div> : null}
    </header>
  );
}
