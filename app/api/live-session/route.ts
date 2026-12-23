import { GoogleGenAI, Modality } from "@google/genai";
import { authorizeModelRequest, readJsonBody, RequestBodyError } from "../model-access";
import { createCustomPracticeScenario, CUSTOM_PRACTICE_ID } from "../../custom-practice";
import { getScenario } from "../../scenarios";
import { getLocalPreviewUser } from "../../local-preview";
import {
  buildLiveConnectConfig,
  GEMINI_LIVE_MODEL,
  type Dialect,
  type LiveVadVariant,
} from "../../tutor";
import { finishLiveSessionCredits, startLiveSessionCredits } from "../../voice-credits";
import { getRuntimeConfig, type RuntimeConfig } from "../../runtime-config";

export const dynamic = "force-dynamic";

// One conversation may run for at most this long. It also matches Gemini
// Live's own audio session length before it needs to resume.
const MAX_SESSION_SECONDS = 15 * 60;
// Covers connection setup, so a full reservation is still usable end to end.
const TOKEN_GRACE_SECONDS = 30;

function readApiKey(config: RuntimeConfig) {
  const apiKey = config.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not set. Add it to .dev.vars for local development.");
  }
  return apiKey;
}

function stableBucket(value: string) {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) % 10_000;
}

function selectVadVariant(userKey: string, config: RuntimeConfig): LiveVadVariant {
  if (config.GEMINI_LIVE_VAD_EXPERIMENT !== "1") {
    return "baseline";
  }

  return stableBucket(`${userKey}:gemini-live-vad`) % 2 === 0 ? "baseline" : "balanced";
}

export async function POST(request: Request) {
  try {
    const access = await authorizeModelRequest(request, {
      bucket: "live-session",
      // A token permits several socket connections, but each new token is a
      // normal learner retry. Twelve per ten minutes leaves room to restart a
      // lesson without weakening the provider-abuse guardrail.
      maxRequests: 12,
      windowMs: 10 * 60 * 1000,
    });
    if (!access.ok) return access.response;

    const runtimeConfig = await getRuntimeConfig();
    const apiKey = readApiKey(runtimeConfig);
    const payload = await readJsonBody<{
      scenarioId?: string;
      dialect?: string;
      level?: string;
      customPrompt?: unknown;
    }>(request);

    const scenario = payload.scenarioId === CUSTOM_PRACTICE_ID
      ? createCustomPracticeScenario(payload.customPrompt)
      : payload.scenarioId ? getScenario(payload.scenarioId) : undefined;
    if (!scenario) {
      return Response.json({ error: "Unknown scenario." }, { status: 400 });
    }

    const dialect: Dialect = "Palestinian Levantine";
    const vadVariant = selectVadVariant(access.userKey, runtimeConfig);
    const model = GEMINI_LIVE_MODEL;
    const config = buildLiveConnectConfig(scenario, dialect, vadVariant);
    // Reserve before minting. The token below expires with the reservation,
    // so the learner can never talk for longer than the minutes taken. Only
    // the local "Preview learner" goes unmetered; a real account signed in
    // on localhost is billed like production, so billing can be tested.
    const reservation = getLocalPreviewUser(request)
      ? { ok: true as const, sessionId: null, grantedSeconds: MAX_SESSION_SECONDS, remainingCredits: null, plan: "max" as const }
      : await startLiveSessionCredits(request, MAX_SESSION_SECONDS);
    if (!reservation.ok) {
      return Response.json({
        error: "You’re out of voice minutes for this month.",
        code: "out_of_minutes",
        remainingCredits: reservation.remainingCredits,
        plan: reservation.plan,
      }, { status: 402 });
    }

    const client = new GoogleGenAI({
      apiKey,
      httpOptions: { apiVersion: "v1alpha" },
    });
    const tokenExpiresAt = Date.now() + (reservation.grantedSeconds + TOKEN_GRACE_SECONDS) * 1000;
    let token: Awaited<ReturnType<typeof client.authTokens.create>>;
    try {
      token = await client.authTokens.create({
        config: {
          uses: 4,
          expireTime: new Date(tokenExpiresAt).toISOString(),
          newSessionExpireTime: new Date(Math.min(tokenExpiresAt, Date.now() + 5 * 60 * 1000)).toISOString(),
          liveConnectConstraints: {
            model,
            config: {
              ...config,
              responseModalities: [Modality.AUDIO],
              systemInstruction: {
                parts: [{ text: config.systemInstruction }],
              },
            },
          },
          // Leaving lockAdditionalFields out makes Gemini lock the whole
          // config above, so a modified browser cannot turn the safety
          // settings or tutor brief off. (An empty array also fails here:
          // SDK 2.23 turns the safetySettings list into an invalid field mask.)
          httpOptions: { apiVersion: "v1alpha" },
        },
      });
      if (!token.name) throw new Error("Gemini did not return a live session token.");
    } catch (error) {
      // No conversation happened, so hand the reservation straight back.
      if (reservation.sessionId) await finishLiveSessionCredits(request, reservation.sessionId).catch(() => undefined);
      throw error;
    }

    return Response.json({
      token: token.name,
      model,
      modelVariant: "gemini-3.8",
      vadVariant,
      config,
      sessionId: reservation.sessionId,
      grantedSeconds: reservation.grantedSeconds,
      remainingCredits: reservation.remainingCredits,
      plan: reservation.plan,
    });
  } catch (error) {
    if (error instanceof RequestBodyError) {
      return Response.json({ error: error.message }, { status: error.status });
    }
    const message = error instanceof Error ? error.message : "Could not start a live session.";
    const status = message.includes("GEMINI_API_KEY") ? 500 : 502;
    return Response.json({ error: message }, { status });
  }
}
