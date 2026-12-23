"use client";

import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";

let client: SupabaseClient | null = null;

/**
 * Returns a single long-lived client for the page.
 *
 * This has to be a singleton: @supabase/ssr only refreshes the access token
 * while an instance is alive, and it writes the refreshed session back to the
 * auth cookies. Creating a throwaway client per call — as this used to —
 * meant nothing was running the refresh timer, so the token quietly expired
 * an hour in and the next page load came back signed out.
 */
export function createSupabaseBrowserClient() {
  if (client) return client;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const publishableKey = (process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY)?.trim();
  if (!url || !publishableKey) throw new Error("Supabase is not configured yet.");
  client = createBrowserClient(url, publishableKey);
  return client;
}

/** True when Supabase env vars are present, so callers can skip auth wiring. */
export function hasSupabaseConfig() {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL?.trim()
    && (process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY)?.trim(),
  );
}
