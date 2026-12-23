import type { Scenario } from "../scenarios";
import type { SessionRecordingResult } from "./session-recording";

const TUNER_CALL_PATH = "/api/tuner-call";

// Off unless set, so learners' browsers neither hold nor upload a session
// recording that nobody will review. The server also needs the TUNER_* keys.
export const TUNER_ENABLED = process.env.NEXT_PUBLIC_TUNER_ENABLED === "1";

// Fire-and-forget: the server route does nothing unless Tuner is configured,
// and a failure here must never affect the learner's recap.
export function sendSessionToTuner(recording: SessionRecordingResult | null, scenario: Scenario) {
  if (!TUNER_ENABLED || !recording?.turns.length) return;
  const formData = new FormData();
  formData.append("payload", JSON.stringify({
    callId: crypto.randomUUID(),
    scenarioId: scenario.id,
    customPrompt: scenario.customPrompt,
    startedAt: recording.startedAt,
    endedAt: recording.endedAt,
    turns: recording.turns,
    safetyBlocks: recording.safetyBlocks,
  }));
  if (recording.wav) formData.append("recording", recording.wav, "sahra-session.wav");
  void fetch(TUNER_CALL_PATH, { method: "POST", body: formData })
    .then(async (response) => {
      if (response.status !== 204 && !response.ok) console.warn("[tuner] session was not sent", response.status, await response.text());
    })
    .catch(() => undefined);
}
