import { authorizeModelRequest, readJsonBody, RequestBodyError } from "../model-access";

export const dynamic = "force-dynamic";

const METRICS = new Set([
  "startup_microphone_ms",
  "startup_token_ms",
  "startup_sdk_ms",
  "startup_socket_ms",
  "startup_worklet_ms",
  "startup_worklet_after_socket_ms",
  "opening_greeting_send_ms",
  "opening_first_audio_ms",
  "opening_first_audio_after_greeting_ms",
  "turn_first_audio_ms",
  "speech_end_to_first_audio_ms",
]);
const MODEL_VARIANTS = new Set(["gemini-3.8"]);
const VAD_VARIANTS = new Set(["baseline", "balanced"]);

type LiveMetricPayload = {
  metric?: string;
  durationMs?: number;
  sessionId?: string;
  modelVariant?: string;
  vadVariant?: string;
};

export async function POST(request: Request) {
  try {
    const access = await authorizeModelRequest(request, {
      bucket: "live-metrics",
      maxRequests: 120,
      windowMs: 60 * 1000,
    });
    if (!access.ok) return access.response;

    const payload = await readJsonBody<LiveMetricPayload>(request);
    if (!METRICS.has(payload.metric ?? "") || !MODEL_VARIANTS.has(payload.modelVariant ?? "") || !VAD_VARIANTS.has(payload.vadVariant ?? "")) {
      return Response.json({ error: "Invalid live latency metric." }, { status: 400 });
    }
    if (!Number.isFinite(payload.durationMs) || payload.durationMs === undefined || payload.durationMs < 0 || payload.durationMs > 300_000) {
      return Response.json({ error: "Invalid live latency duration." }, { status: 400 });
    }
    if (typeof payload.sessionId !== "string" || payload.sessionId.length < 8 || payload.sessionId.length > 100) {
      return Response.json({ error: "Invalid live latency session." }, { status: 400 });
    }

    console.info("[live-latency]", JSON.stringify({
      metric: payload.metric,
      durationMs: Math.round(payload.durationMs),
      modelVariant: payload.modelVariant,
      vadVariant: payload.vadVariant,
      sessionId: payload.sessionId,
    }));
    return new Response(null, { status: 204 });
  } catch (error) {
    if (error instanceof RequestBodyError) {
      return Response.json({ error: error.message }, { status: error.status });
    }
    return Response.json({ error: "Could not record live latency." }, { status: 502 });
  }
}
