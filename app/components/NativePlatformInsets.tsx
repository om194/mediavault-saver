"use client";

import { Capacitor } from "@capacitor/core";
import { useEffect } from "react";

export default function NativePlatformInsets() {
  useEffect(() => {
    const root = document.documentElement;
    const isAndroidApp = Capacitor.isNativePlatform() && Capacitor.getPlatform() === "android";
    root.classList.toggle("native-android", isAndroidApp);
    return () => root.classList.remove("native-android");
  }, []);

  return null;
}
