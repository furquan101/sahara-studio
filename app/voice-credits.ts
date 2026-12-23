import { createServerClient } from "@supabase/ssr";
import { isPlanId } from "./plans";
import { getSupabaseConfig } from "./supabase-auth";

function requestCookies(request: Request) {
  return request.headers.get("cookie")?.split(";").map((entry) => {
    const [name, ...value] = entry.trim().split("=");
    return { name, value: value.join("=") };
  }).filter((cookie) => cookie.name) ?? [];
}

export function supabaseForRequest(request: Request) {
  const config = getSupabaseConfig();
  if (!config) {
    throw new Error("Supabase is not configured for voice credits.");
  }

  return createServerClient(config.url, config.publishableKey, {
    cookies: {
      getAll: () => requestCookies(request),
      setAll: () => {
        // Auth cookie refreshes are handled by the callback/session routes.
      },
    },
  });
}

type LiveSessionStart = {
  session_id?: unknown;
  granted_seconds?: unknown;
  remaining_credits?: unknown;
  plan?: unknown;
};

/**
 * Reserves up to `maxSeconds` of the learner's balance before a live token is
 * issued. The database decrements atomically under auth.uid, so parallel
 * requests cannot over-issue. The token is then made to expire with the
 * reservation, so a conversation can never run past what was paid for.
 */
export async function startLiveSessionCredits(request: Request, maxSeconds: number) {
  const { data, error } = await supabaseForRequest(request).rpc("start_sahra_live_session", {
    p_max_seconds: maxSeconds,
  });
  if (error) {
    throw new Error("Voice credits are unavailable right now.");
  }

  const result = Array.isArray(data) ? data[0] as LiveSessionStart | undefined : undefined;
  const grantedSeconds = Number(result?.granted_seconds ?? 0);
  const remainingCredits = Number(result?.remaining_credits ?? 0);
  const plan = isPlanId(result?.plan) ? result.plan : "free";
  const sessionId = typeof result?.session_id === "string" ? result.session_id : null;
  if (!sessionId || !Number.isFinite(grantedSeconds) || grantedSeconds < 60) {
    return { ok: false as const, remainingCredits: Number.isFinite(remainingCredits) ? remainingCredits : 0, plan };
  }

  return { ok: true as const, sessionId, grantedSeconds, remainingCredits, plan };
}

/**
 * Charges the seconds the session actually lasted (on the database clock)
 * and refunds the rest of its reservation. Finishing twice is a no-op.
 */
export async function finishLiveSessionCredits(request: Request, sessionId: string) {
  const { data, error } = await supabaseForRequest(request).rpc("finish_sahra_live_session", {
    p_session_id: sessionId,
  });
  if (error) {
    throw new Error("Could not settle the practice session.");
  }

  const result = Array.isArray(data) ? data[0] as { charged_seconds?: unknown; refunded_seconds?: unknown; remaining_credits?: unknown } | undefined : undefined;
  return {
    chargedSeconds: Number(result?.charged_seconds ?? 0),
    refundedSeconds: Number(result?.refunded_seconds ?? 0),
    remainingCredits: Number(result?.remaining_credits ?? 0),
  };
}

/**
 * Marks a live session as still in use. Sessions that stop checking in are
 * settled at their last check-in, so a crashed tab does not keep its whole
 * reservation.
 */
export async function heartbeatLiveSession(request: Request, sessionId: string) {
  const { error } = await supabaseForRequest(request).rpc("heartbeat_sahra_live_session", {
    p_session_id: sessionId,
  });
  if (error) {
    throw new Error("Could not record the practice session heartbeat.");
  }
}

/**
 * Counts one final-transcript part against a live session the caller
 * started. The database refuses sessions that are someone else's, ended more
 * than 15 minutes ago, or have already sent the audio their length allows.
 */
export async function claimFinalTranscriptPart(request: Request, sessionId: string, bytes: number) {
  const { data, error } = await supabaseForRequest(request).rpc("claim_sahra_final_transcript_part", {
    p_session_id: sessionId,
    p_bytes: bytes,
  });
  if (error) {
    throw new Error("Could not check the practice session.");
  }

  const result = Array.isArray(data) ? data[0] as { allowed?: unknown; reason?: unknown } | undefined : undefined;
  return {
    allowed: result?.allowed === true,
    reason: typeof result?.reason === "string" ? result.reason : null,
  };
}
