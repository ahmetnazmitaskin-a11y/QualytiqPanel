"use client";

import NumberFlow, { type NumberFlowProps, usePrefersReducedMotion } from "@number-flow/react";
import { useEffect, useMemo, useRef, useState } from "react";

const NUMBER_EASING = "cubic-bezier(0.23, 1, 0.32, 1)";

export type AnimatedNumberProps = Omit<
  NumberFlowProps,
  "value" | "locales" | "format" | "transformTiming" | "spinTiming" | "opacityTiming" | "animated"
> & {
  value: number;
  locale?: Intl.LocalesArgument;
  decimals?: number;
  format?: NumberFlowProps["format"];
  animateOnMount?: boolean;
};

export function AnimatedNumber({
  value,
  locale = "tr-TR",
  decimals = 0,
  format,
  animateOnMount = true,
  respectMotionPreference = true,
  ...props
}: AnimatedNumberProps) {
  const prefersReducedMotion = usePrefersReducedMotion();
  const shouldAnimate = respectMotionPreference ? !prefersReducedMotion : true;
  const firstUpdate = useRef(true);
  const [displayValue, setDisplayValue] = useState(() => (animateOnMount ? 0 : value));

  useEffect(() => {
    if (firstUpdate.current) {
      firstUpdate.current = false;
      if (animateOnMount && shouldAnimate) {
        const frame = window.requestAnimationFrame(() => setDisplayValue(value));
        return () => window.cancelAnimationFrame(frame);
      }
    }

    setDisplayValue(value);
  }, [animateOnMount, shouldAnimate, value]);

  const resolvedFormat = useMemo<NumberFlowProps["format"]>(() => ({
    ...format,
    minimumFractionDigits: format?.minimumFractionDigits ?? decimals,
    maximumFractionDigits: format?.maximumFractionDigits ?? decimals,
  }), [decimals, format]);

  return (
    <NumberFlow
      {...props}
      value={displayValue}
      locales={locale}
      format={resolvedFormat}
      animated={shouldAnimate}
      respectMotionPreference={respectMotionPreference}
      transformTiming={{ duration: 280, easing: NUMBER_EASING }}
      spinTiming={{ duration: 280, easing: NUMBER_EASING }}
      opacityTiming={{ duration: 160, easing: NUMBER_EASING }}
    />
  );
}
