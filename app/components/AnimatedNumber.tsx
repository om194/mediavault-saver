"use client";

import { useEffect, useState } from "react";
import { animate, useMotionValue } from "framer-motion";
import usePrefersReducedMotion from "@/app/lib/usePrefersReducedMotion";

type Props = {
  value: number;
  duration?: number;
};

export default function AnimatedNumber({ value, duration = 0.24 }: Props) {
  const reducedMotion = usePrefersReducedMotion();
  const count = useMotionValue(0);
  const [displayValue, setDisplayValue] = useState(reducedMotion ? value : 0);

  useEffect(() => {
    if (reducedMotion) {
      count.set(value);
      setDisplayValue(value);
      return;
    }

    const unsubscribe = count.on("change", (latest) => setDisplayValue(Math.round(latest)));
    const animation = animate(count, value, { duration, ease: "linear" });
    return () => {
      unsubscribe();
      animation.stop();
    };
  }, [count, duration, reducedMotion, value]);

  return <span>{displayValue}</span>;
}
