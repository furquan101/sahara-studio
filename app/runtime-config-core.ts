// Server config (API keys, model names and voice settings) is fetched at
// runtime instead of living in Vercel environment variables. This file holds
// the parts that don't touch the network, so they can be tested directly;
// app/runtime-config.ts wires them to Google Cloud Secret Manager.

export const RUNTIME_CONFIG_KEYS = [
  "GEMINI_API_KEY",
  "GEMINI_LIVE_VAD_EXPERIMENT",
  "OPENROUTER_API_KEY",
  "OPENROUTER_PHRASE_TURN_MODEL",
  "OPENROUTER_SUGGEST_REPLY_MODEL",
  "POST_CALL_AUDIT_MODEL",
  "SUPABASE_SERVICE_ROLE_KEY",
  "GITHUB_FEEDBACK_TOKEN",
  "GITHUB_FEEDBACK_REPO",
  "TUNER_API_KEY",
  "TUNER_WORKSPACE_ID",
  "TUNER_AGENT_ID",
] as const;

export type RuntimeConfigKey = (typeof RUNTIME_CONFIG_KEYS)[number];

// Every value is optional, as the environment variables were: each route
// already answers "not configured" when the key it needs is missing.
export type RuntimeConfig = Partial<Record<RuntimeConfigKey, string>>;

function pickKnownKeys(source: Record<string, unknown>): RuntimeConfig {
  const config: RuntimeConfig = {};
  for (const key of RUNTIME_CONFIG_KEYS) {
    const value = source[key];
    if (typeof value === "string" && value.trim()) config[key] = value.trim();
  }
  return config;
}

/** Local development and tests keep reading .env.local. */
export function configFromEnv(env: Record<string, string | undefined>): RuntimeConfig {
  return pickKnownKeys(env);
}

/** The secret's payload: one flat JSON object of string values. */
export function parseConfigJson(text: string): RuntimeConfig {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error("Runtime config secret is not valid JSON.");
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Runtime config secret must be a JSON object.");
  }
  const entries = Object.entries(parsed as Record<string, unknown>);
  const nonString = entries.filter(([, value]) => typeof value !== "string").map(([key]) => key);
  if (nonString.length) {
    throw new Error(`Runtime config values must be strings: ${nonString.join(", ")}`);
  }
  const unknownKeys = entries.map(([key]) => key).filter((key) => !(RUNTIME_CONFIG_KEYS as readonly string[]).includes(key));
  if (unknownKeys.length) {
    // Usually a typo; the value would otherwise be silently ignored.
    console.warn("[runtime-config] ignoring unknown keys:", unknownKeys.join(", "));
  }
  return pickKnownKeys(parsed as Record<string, unknown>);
}

type LoaderOptions = {
  load: () => Promise<RuntimeConfig>;
  ttlMs: number;
  /** How long to keep serving the last good config before retrying a failed refresh. */
  retryMs?: number;
  now?: () => number;
};

/**
 * Caches the config per function instance. Callers that arrive while a load
 * is in flight share it, and a failed refresh keeps serving the last good
 * config so a brief outage at the secrets store doesn't take the site down.
 * It waits retryMs before trying again, so an outage doesn't add a failing
 * round trip to every request.
 */
export function createConfigLoader({ load, ttlMs, retryMs = 60_000, now = Date.now }: LoaderOptions) {
  let cached: { config: RuntimeConfig; loadedAt: number } | null = null;
  let inFlight: Promise<RuntimeConfig> | null = null;

  return function getConfig(): Promise<RuntimeConfig> {
    if (cached && now() - cached.loadedAt < ttlMs) return Promise.resolve(cached.config);
    if (inFlight) return inFlight;

    inFlight = load()
      .then((config) => {
        cached = { config, loadedAt: now() };
        return config;
      })
      .catch((error: unknown) => {
        if (cached) {
          console.error("[runtime-config] refresh failed; serving last good config", error);
          cached = { config: cached.config, loadedAt: now() - ttlMs + Math.min(retryMs, ttlMs) };
          return cached.config;
        }
        throw error;
      })
      .finally(() => {
        inFlight = null;
      });
    return inFlight;
  };
}
