"use client";

import { useEffect } from "react";
import { initAnalytics } from "./analytics";

/** Starts PostHog once on every page. Renders nothing. */
export function AnalyticsInit() {
  useEffect(() => {
    initAnalytics();
  }, []);
  return null;
}
