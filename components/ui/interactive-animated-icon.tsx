"use client";

import {
  type ComponentType,
  type ForwardRefExoticComponent,
  type HTMLAttributes,
  type RefAttributes,
  useEffect,
  useRef,
} from "react";
import { cn } from "@/lib/utils";
import styles from "./shared-primitives.module.css";

export type AnimatedIconHandle = {
  startAnimation: () => void;
  stopAnimation: () => void;
};

export type AnimatedIconGlyphProps = Omit<
  HTMLAttributes<HTMLDivElement>,
  "color" | "onDrag" | "onDragStart" | "onDragEnd" | "onAnimationStart" | "onAnimationEnd" | "onAnimationIteration"
> & {
  size?: number;
  duration?: number;
  isAnimated?: boolean;
  color?: string;
};

export type AnimatedIconComponent = ForwardRefExoticComponent<
  AnimatedIconGlyphProps & RefAttributes<AnimatedIconHandle>
>;

export type InteractiveAnimatedIconProps = {
  icon: AnimatedIconComponent | ComponentType<AnimatedIconGlyphProps & RefAttributes<AnimatedIconHandle>>;
  size?: number;
  duration?: number;
  className?: string;
  iconClassName?: string;
  triggerSelector?: string;
};

const DEFAULT_TRIGGER_SELECTOR = "[data-icon-trigger], button, a, label, [role='button'], [role='menuitem'], [role='tab']";

export function InteractiveAnimatedIcon({
  icon: Icon,
  size = 18,
  duration = 0.65,
  className,
  iconClassName,
  triggerSelector = DEFAULT_TRIGGER_SELECTOR,
}: InteractiveAnimatedIconProps) {
  const frameRef = useRef<HTMLSpanElement>(null);
  const iconRef = useRef<AnimatedIconHandle>(null);

  useEffect(() => {
    const frame = frameRef.current;
    const trigger = frame?.closest<HTMLElement>(triggerSelector);
    if (!trigger) return;

    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    const start = () => {
      if (!motionQuery.matches) iconRef.current?.startAnimation();
    };
    const stop = () => iconRef.current?.stopAnimation();

    trigger.addEventListener("pointerenter", start);
    trigger.addEventListener("pointerleave", stop);
    trigger.addEventListener("focusin", start);
    trigger.addEventListener("focusout", stop);

    return () => {
      stop();
      trigger.removeEventListener("pointerenter", start);
      trigger.removeEventListener("pointerleave", stop);
      trigger.removeEventListener("focusin", start);
      trigger.removeEventListener("focusout", stop);
    };
  }, [triggerSelector]);

  return (
    <span
      ref={frameRef}
      aria-hidden="true"
      className={cn(styles.iconFrame, className)}
      style={{ width: size, height: size }}
    >
      <Icon
        ref={iconRef}
        className={iconClassName}
        size={size}
        duration={duration}
        isAnimated={false}
        aria-hidden="true"
      />
    </span>
  );
}
