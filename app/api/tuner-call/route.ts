import { authorizeModelRequest, RequestBodyError } from "../model-access";
import { createCustomPracticeScenario, CUSTOM_PRACTICE_ID } from "../../custom-practice";
import { getScenario } from "../../scenarios";
import { buildTunerCallRequest, readTunerConfig, sendCallToTuner, validateTunerTurns } from "../../tuner";
import { getRuntimeConfig } from "../../runtime-config";

export const dynamic = "force-dynamic";

// 15 minutes of 16 kHz stereo 16-bit PCM is about 58 MB.
const MAX_RECORDING_BYTES = 60 * 1024 * 1024;
const MAX_PAYLOAD_CHARS = 300_000;
const CALL_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type SessionPayload = {
  callId?: unknown;
  scenarioId?: unknown;
  customPrompt?: unknown;
  startedAt?: unknown;
  endedAt?: unknown;
  turns?: unknown;
  safetyBlocks?: unknown;
};

/**
 * Sends a finished practice session to Tuner for scoring. A no-op (204)
 * unless TUNER_API_KEY, TUNER_WORKSPACE_ID and TUNER_AGENT_ID are set.
 */
export async function POST(request: Request) {
  const config = readTunerConfig(await getRuntimeConfig());
  if (!config) return new Response(null, { status: 204 });

  try {
    const access = await authorizeModelRequest(request, {
      bucket: "tuner-call",
      maxRequests: 10,
      windowMs: 10 * 60 * 1000,
    });
    if (!access.ok) return access.response;

    if (!(request.headers.get("content-type") ?? "").startsWith("multipart/form-data")) {
      throw new RequestBodyError("Sessions must be sent as a form upload.", 415);
    }
    const declaredLength = Number(request.headers.get("content-length"));
    if (Number.isFinite(declaredLength) && declaredLength > MAX_RECORDING_BYTES + MAX_PAYLOAD_CHARS * 4) {
      throw new RequestBodyError("The session is too large to send.", 413);
    }

    const formData = await request.formData();
    const rawPayload = formData.get("payload");
    if (typeof rawPayload !== "string" || rawPayload.length > MAX_PAYLOAD_CHARS) {
      throw new RequestBodyError("A session payload is required.", 400);
    }
    let payload: SessionPayload;
    try {
      payload = JSON.parse(rawPayload) as SessionPayload;
    } catch {
      throw new RequestBodyError("The session payload must be valid JSON.", 400);
    }

    const recording = formData.get("recording");
    if (recording !== null && (typeof recording === "string" || recording.type !== "audio/wav" || recording.size > MAX_RECORDING_BYTES)) {
      throw new RequestBodyError("The recording must be a WAV file under 60 MB.", 400);
    }

    if (typeof payload.callId !== "string" || !CALL_ID_PATTERN.test(payload.callId)) {
      throw new RequestBodyError("A valid session id is required.", 400);
    }
    const scenario = payload.scenarioId === CUSTOM_PRACTICE_ID
      ? createCustomPracticeScenario(payload.customPrompt)
      : typeof payload.scenarioId === "string" ? getScenario(payload.scenarioId) : undefined;
    if (!scenario) throw new RequestBodyError("Unknown scenario.", 400);

    const turns = validateTunerTurns(payload.turns);
    if (!turns) throw new RequestBodyError("A valid, timed transcript is required.", 400);

    const startedAt = payload.startedAt;
    const endedAt = payload.endedAt;
    if (typeof startedAt !== "number" || typeof endedAt !== "number" || !Number.isFinite(startedAt) || !Number.isFinite(endedAt) || endedAt < startedAt) {
      throw new RequestBodyError("Valid session timestamps are required.", 400);
    }
    const safetyBlocks = Array.isArray(payload.safetyBlocks)
      ? payload.safetyBlocks.filter((rule): rule is string => typeof rule === "string" && /^[a-z_]{1,60}$/.test(rule)).slice(0, 20)
      : [];

    const body = buildTunerCallRequest({
      callId: payload.callId,
      scenario,
      // The live tutor always runs in this dialect; see app/api/live-session.
      dialect: "Palestinian Levantine",
      startedAt,
      endedAt,
      turns,
      safetyBlocks,
      hasRecording: Boolean(recording),
    });
    const result = await sendCallToTuner(config, body, recording);
    console.info("[tuner] session sent", JSON.stringify({ callId: payload.callId, ...result, turns: turns.length }));
    return Response.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof RequestBodyError) {
      return Response.json({ error: error.message }, { status: error.status });
    }
    console.error("[tuner-call]", error);
    return Response.json({ error: "Could not send the session to Tuner." }, { status: 502 });
  }
}
