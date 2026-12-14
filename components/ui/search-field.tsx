import { SearchIcon } from "@animateicons/react/lucide";
import type { InputHTMLAttributes } from "react";
import { cn } from "@/lib/utils";
import { InteractiveAnimatedIcon } from "./interactive-animated-icon";
import styles from "./shared-primitives.module.css";

export type SearchFieldProps = Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "size"> & {
  label?: string;
  containerClassName?: string;
};

export function SearchField({
  label = "Ara",
  containerClassName,
  className,
  "aria-label": ariaLabel,
  ...props
}: SearchFieldProps) {
  return (
    <label className={cn(styles.searchField, containerClassName)}>
      <span className={styles.visuallyHidden}>{label}</span>
      <InteractiveAnimatedIcon icon={SearchIcon} size={17} />
      <input
        {...props}
        type="search"
        className={className}
        aria-label={ariaLabel ?? label}
      />
    </label>
  );
}
