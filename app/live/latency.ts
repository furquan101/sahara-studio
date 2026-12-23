import type { LiveModelVariant, LiveVadVariant } from "../tutor";

export type LiveLatencyMetric =
  | "startup_microphone_ms"
  | "startup_token_ms"
  | "startup_sdk_ms"
  | "startup_socket_ms"
  | "startup_worklet_ms"
  | "startup_worklet_after_socket_ms"
  | "opening_greeting_send_ms"
  | "opening_first_audio_ms"
  | "opening_first_audio_after_greeting_ms"
  | "turn_first_audio_ms"
  | "speech_end_to_first_audio_ms";

type LatencyEvent = {
  metric: LiveLatencyMetric;
  durationMs: number;
  sessionId: string;
  modelVariant: LiveModelVariant;
  vadVariant: LiveVadVariant;
};

type PendingLatencyEvent = Omit<LatencyEvent, "modelVariant" | "vadVariant">;

const METRIC_ENDPOINT = "/api/live-metrics";
export const LIVE_LATENCY_STORAGE_KEY = "sahra-live-latency";
const MAX_STORED_LATENCY_EVENTS = 160;

function newSessionId() {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `live-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function send(event: LatencyEvent) {
  const body = JSON.stringify(event);
  try {
    const previous = JSON.parse(window.localStorage.getItem(LIVE_LATENCY_STORAGE_KEY) ?? "[]") as Array<LatencyEvent & { recordedAt?: number }>;
    const stored = [...previous, { ...event, recordedAt: Date.now() }].slice(-MAX_STORED_LATENCY_EVENTS);
    window.localStorage.setItem(LIVE_LATENCY_STORAGE_KEY, JSON.stringify(stored));
  } catch {
    // Performance tracking must never interfere with a live conversation.
  }
  window.dispatchEvent(new CustomEvent("sahra-live-latency", { detail: event }));

  if (navigator.sendBeacon) {
    navigator.sendBeacon(METRIC_ENDPOINT, new Blob([body], { type: "application/json" }));
    return;
  }

  void fetch(METRIC_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body,
    keepalive: true,
  }).catch(() => undefined);
}

function emit(event: LatencyEvent) {
  performance.mark(`sahra-live:${event.metric}`, {
    detail: {
      durationMs: event.durationMs,
      modelVariant: event.modelVariant,
      vadVariant: event.vadVariant,
    },
  });
  send(event);
}

export function createLiveLatencyTracker() {
  const startedAt = performance.now();
  const marks = new Map<string, number>([["start", startedAt]]);
  const reported = new Set<LiveLatencyMetric>();
  const sessionId = newSessionId();
  let modelVariant: LiveModelVariant = "gemini-3.8";
  let vadVariant: LiveVadVariant = "baseline";
  let variantsReady = false;
  const pending: PendingLatencyEvent[] = [];

  return {
    mark(name: string) {
      marks.set(name, performance.now());
    },
    setVariants(nextModelVariant: LiveModelVariant, nextVadVariant: LiveVadVariant) {
      modelVariant = nextModelVariant;
      vadVariant = nextVadVariant;
      variantsReady = true;
      pending.splice(0).forEach((event) => emit({ ...event, modelVariant, vadVariant }));
    },
    report(metric: LiveLatencyMetric, from: string, to?: string, once = true) {
      if (once && reported.has(metric)) {
        return;
      }
      const started = marks.get(from);
      const ended = to ? marks.get(to) : performance.now();
      if (started === undefined || ended === undefined) {
        return;
      }
      const durationMs = Math.max(0, Math.round(ended - started));
      if (once) {
        reported.add(metric);
      }
      const event = { metric, durationMs, sessionId };
      if (variantsReady) {
        emit({ ...event, modelVariant, vadVariant });
      } else {
        pending.push(event);
      }
    },
  };
}
