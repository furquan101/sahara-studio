"use client";

/**
 * Product analytics, error tracking and session replay through PostHog (EU).
 *
 * Off unless NEXT_PUBLIC_POSTHOG_KEY is set.
 *
 * Nothing is sent from localhost, so local development and the Playwright
 * suite never reach PostHog. Every helper is a no-op until init has run.
 */
import posthog from "posthog-js";

// A project API key is public by design: it can only send events.
const POSTHOG_KEY = process.env.NEXT_PUBLIC_POSTHOG_KEY;

let isReady = false;

export function initAnalytics() {
  if (isReady || !POSTHOG_KEY || typeof window === "undefined") return;
  if (["localhost", "127.0.0.1", "::1", "[::1]"].includes(window.location.hostname)) return;
  posthog.init(POSTHOG_KEY, {
    // Proxied through this site (see vercel.json) so ad blockers do not drop events.
    api_host: "/ingest",
    ui_host: "https://eu.posthog.com",
    defaults: "2025-05-24",
    person_profiles: "identified_only",
    capture_exceptions: true,
    // Replays mask everything typed into inputs, including email addresses.
    session_recording: { maskAllInputs: true },
  });
  posthog.register({ app: "sahara" });
  isReady = true;
}

export function identifyLearner(userId: string, email: string) {
  if (!isReady) return;
  posthog.identify(userId, { email });
}

export function resetAnalytics() {
  if (!isReady) return;
  posthog.reset();
}

export function track(event: string, properties?: Record<string, unknown>) {
  if (!isReady) return;
  posthog.capture(event, properties);
}

export function captureError(error: unknown, properties?: Record<string, unknown>) {
  if (!isReady) return;
  posthog.captureException(error instanceof Error ? error : new Error(String(error)), properties);
}
