import { redactSensitiveText } from "./pedagogy-audit";
import type { Scenario } from "./scenarios";
import { buildTutorInstruction, GEMINI_LIVE_MODEL, type Dialect } from "./tutor";
import type { RuntimeConfig } from "./runtime-config-core";

// Tuner (usetuner.ai) scores each finished practice session against
// plain-language evals, so we can see how the tutor behaves across many
// sessions rather than one at a time. It is off unless all three env vars
// are set. Create Call API: https://docs.usetuner.ai/api-reference/calls/create-call

const TUNER_CALL_ENDPOINT = "https://api.usetuner.ai/api/v1/public/call";
const MAX_TURNS = 200;
const MAX_TURN_TEXT = 1_000;
const MAX_SESSION_MS = 20 * 60 * 1000;
// Tuner requires a recording URL even when the audio is uploaded to its
// own storage instead, so this stands in for one.
const UPLOADED_RECORDING_PLACEHOLDER = "https://example.com/tuner-recording-uploaded";

export type TunerConfig = { apiKey: string; workspaceId: string; agentId: string };

export type TunerTurn = {
  role: "user" | "agent";
  text: string;
  start_ms: number;
  end_ms: number;
  metadata?: Record<string, string | boolean>;
};

export function readTunerConfig(env: Pick<RuntimeConfig, "TUNER_API_KEY" | "TUNER_WORKSPACE_ID" | "TUNER_AGENT_ID">): TunerConfig | null {
  const apiKey = env.TUNER_API_KEY?.trim();
  const workspaceId = env.TUNER_WORKSPACE_ID?.trim();
  const agentId = env.TUNER_AGENT_ID?.trim();
  if (!apiKey || !workspaceId || !/^\d+$/.test(workspaceId) || !agentId) return null;
  return { apiKey, workspaceId, agentId };
}

export function validateTunerTurns(value: unknown): TunerTurn[] | null {
  if (!Array.isArray(value) || !value.length || value.length > MAX_TURNS) return null;
  const turns: TunerTurn[] = [];
  for (const entry of value) {
    if (!entry || typeof entry !== "object") return null;
    const item = entry as Record<string, unknown>;
    if (item.role !== "user" && item.role !== "agent") return null;
    if (typeof item.text !== "string") return null;
    const text = item.text.trim();
    if (!text || text.length > MAX_TURN_TEXT) return null;
    const start = item.start_ms;
    const end = item.end_ms;
    if (typeof start !== "number" || typeof end !== "number" || !Number.isFinite(start) || !Number.isFinite(end)) return null;
    if (start < 0 || end < start || end > MAX_SESSION_MS) return null;
    const metadata: Record<string, string | boolean> = {};
    if (item.metadata && typeof item.metadata === "object") {
      for (const [key, raw] of Object.entries(item.metadata as Record<string, unknown>)) {
        if ((key === "input" || key === "safety_block") && typeof raw === "string" && raw.length <= 60) metadata[key] = raw;
      }
    }
    turns.push({
      role: item.role,
      text: redactSensitiveText(text),
      start_ms: Math.round(start),
      end_ms: Math.round(end),
      ...(Object.keys(metadata).length ? { metadata } : {}),
    });
  }
  return turns;
}

export function buildTunerCallRequest({
  callId,
  scenario,
  dialect,
  startedAt,
  endedAt,
  turns,
  safetyBlocks,
  hasRecording,
}: {
  callId: string;
  scenario: Scenario;
  dialect: Dialect;
  startedAt: number;
  endedAt: number;
  turns: TunerTurn[];
  safetyBlocks: string[];
  hasRecording: boolean;
}) {
  return {
    call_id: callId,
    call_type: "web_call",
    call_status: "call_ended",
    start_timestamp: Math.round(startedAt),
    end_timestamp: Math.max(Math.round(endedAt), Math.round(startedAt)),
    transcript_with_tool_calls: turns,
    recording_url: UPLOADED_RECORDING_PLACEHOLDER,
    ...(hasRecording ? {
      recording_file_extension: "wav",
      recording_s3_multi_channel: true,
      recording_s3_caller_channel: 0,
    } : {}),
    metadata: {
      // Evals can read this key to judge the tutor against what it was told.
      instructions: buildTutorInstruction(scenario, dialect),
      scenario_id: scenario.id,
      scenario_title: scenario.title,
      tutor_role: scenario.tutorRole,
      level: scenario.level,
      mission: scenario.mission,
      dialect,
      live_model: GEMINI_LIVE_MODEL,
      safety_blocks: safetyBlocks.join(",") || "none",
    },
  };
}

type RecordingUpload = { url: string; fields: Record<string, string>; content_type: string; max_bytes: number };
type CreateCallResponse = { id?: number; recording_upload?: RecordingUpload | null; detail?: unknown };

export async function sendCallToTuner(config: TunerConfig, body: ReturnType<typeof buildTunerCallRequest>, recording: Blob | null) {
  const url = new URL(TUNER_CALL_ENDPOINT);
  url.searchParams.set("workspace_id", config.workspaceId);
  url.searchParams.set("agent_remote_identifier", config.agentId);
  const response = await fetch(url, {
    method: "POST",
    headers: { Authorization: `Bearer ${config.apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const payload = await response.json().catch(() => ({})) as CreateCallResponse;
  if (!response.ok && response.status !== 409) {
    throw new Error(`Tuner rejected the call (${response.status}): ${JSON.stringify(payload.detail ?? payload).slice(0, 500)}`);
  }

  let recordingUploaded = false;
  const upload = payload.recording_upload;
  if (recording && upload) {
    if (recording.size > upload.max_bytes) {
      console.warn("[tuner] recording is larger than Tuner accepts; sent transcript only", { bytes: recording.size, max: upload.max_bytes });
    } else {
      const form = new FormData();
      for (const [key, value] of Object.entries(upload.fields)) form.append(key, value);
      form.append("file", new Blob([await recording.arrayBuffer()], { type: upload.content_type }), "session.wav");
      const uploadResponse = await fetch(upload.url, { method: "POST", body: form });
      recordingUploaded = uploadResponse.ok;
      if (!uploadResponse.ok) {
        console.warn("[tuner] recording upload failed", uploadResponse.status, (await uploadResponse.text()).slice(0, 300));
      }
    }
  }
  return { tunerCallId: payload.id ?? null, duplicate: response.status === 409, recordingUploaded };
}
