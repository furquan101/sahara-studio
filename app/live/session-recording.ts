import { base64ToUint8Array, downsample, pcm16ToFloat32, floatTo16BitPcm } from "./pcm";

// A timed, two-track copy of one practice session for Tuner (usetuner.ai),
// which scores the tutor's side of each conversation. It lives in browser
// memory only until Finish, like the learner buffer behind the transcript
// check, and is only built when the session is sent for review.

const SAMPLE_RATE = 16000;
const TUTOR_SAMPLE_RATE = 24000;
const SAMPLES_PER_MS = SAMPLE_RATE / 1000;
// Mic chunks arrive every ~40 ms; anything later than this is a real gap
// (muted, paused) rather than callback jitter.
const LEARNER_GAP_TOLERANCE_MS = 200;
const MAX_RECORDING_MS = 15 * 60 * 1000;
const MAX_SAMPLES = MAX_RECORDING_MS * SAMPLES_PER_MS;

export type SessionRecordingTurn = {
  role: "user" | "agent";
  text: string;
  start_ms: number;
  end_ms: number;
  metadata?: Record<string, string | boolean>;
};

export type SessionRecordingResult = {
  startedAt: number;
  endedAt: number;
  turns: SessionRecordingTurn[];
  safetyBlocks: string[];
  wav: Blob | null;
};

class Track {
  samples = new Int16Array(SAMPLE_RATE * 60);
  length = 0;

  write(offset: number, pcm: Int16Array) {
    const start = Math.max(0, Math.round(offset));
    const end = Math.min(MAX_SAMPLES, start + pcm.length);
    if (end <= start) return;
    if (end > this.samples.length) {
      const grown = new Int16Array(Math.min(MAX_SAMPLES, Math.max(end, this.samples.length * 2)));
      grown.set(this.samples);
      this.samples = grown;
    }
    this.samples.set(pcm.subarray(0, end - start), start);
    this.length = Math.max(this.length, end);
  }

  silenceFrom(offset: number) {
    const start = Math.max(0, Math.round(offset));
    if (start >= this.length) return;
    this.samples.fill(0, start, this.length);
    this.length = start;
  }
}

export class SessionRecording {
  private readonly startedAt = Date.now();
  private readonly origin = performance.now();
  private readonly learner = new Track();
  private readonly tutor = new Track();
  private readonly turns: SessionRecordingTurn[] = [];
  private readonly safetyBlocks: string[] = [];
  private learnerSpeech: { start: number; end: number } | null = null;
  private tutorTurn: { start: number; end: number; text: string; blockedRule?: string } | null = null;

  now() {
    return performance.now() - this.origin;
  }

  /** A 16 kHz mic chunk that was just sent to Gemini Live. */
  addLearnerAudio(base64: string, isSpeech: boolean) {
    const pcm = new Int16Array(base64ToUint8Array(base64).slice().buffer);
    const at = this.now();
    const chunkMs = pcm.length / SAMPLES_PER_MS;
    const cursorMs = this.learner.length / SAMPLES_PER_MS;
    const expectedStart = at - chunkMs;
    const startMs = expectedStart - cursorMs > LEARNER_GAP_TOLERANCE_MS ? expectedStart : cursorMs;
    this.learner.write(startMs * SAMPLES_PER_MS, pcm);
    if (isSpeech) {
      this.learnerSpeech = this.learnerSpeech
        ? { ...this.learnerSpeech, end: startMs + chunkMs }
        : { start: startMs, end: startMs + chunkMs };
    }
  }

  /** Gemini's final transcription of the learner's spoken turn. */
  finishLearnerTurn(text: string) {
    const speech = this.learnerSpeech ?? { start: this.now(), end: this.now() };
    this.learnerSpeech = null;
    this.pushTurn({ role: "user", text, start_ms: speech.start, end_ms: speech.end });
  }

  /** A phrase card tapped instead of spoken. */
  addLearnerTextTurn(text: string) {
    const at = this.now();
    this.pushTurn({ role: "user", text, start_ms: at, end_ms: at + 1, metadata: { input: "phrase_card" } });
  }

  /** A 24 kHz tutor chunk scheduled `delaySeconds` from now. */
  addTutorAudio(base64: string, delaySeconds: number) {
    const samples = pcm16ToFloat32(base64ToUint8Array(base64));
    if (!samples.length) return;
    const startMs = this.now() + Math.max(0, delaySeconds) * 1000;
    const pcm = floatTo16BitPcm(downsample(samples, TUTOR_SAMPLE_RATE, SAMPLE_RATE));
    this.tutor.write(startMs * SAMPLES_PER_MS, pcm);
    const endMs = startMs + (samples.length / TUTOR_SAMPLE_RATE) * 1000;
    this.tutorTurn = this.tutorTurn
      ? { ...this.tutorTurn, end: Math.max(this.tutorTurn.end, endMs) }
      : { start: startMs, end: endMs, text: "" };
  }

  setTutorText(text: string) {
    const at = this.now();
    this.tutorTurn = this.tutorTurn ? { ...this.tutorTurn, text } : { start: at, end: at, text };
  }

  /** The live safety guard cut the tutor off and showed a safe line instead. */
  blockTutorTurn(rule: string, fallbackText: string, fadeOutMs: number) {
    const cutAt = this.now() + fadeOutMs;
    this.tutor.silenceFrom(cutAt * SAMPLES_PER_MS);
    this.safetyBlocks.push(rule);
    const turn = this.tutorTurn ?? { start: cutAt, end: cutAt, text: "" };
    this.tutorTurn = { ...turn, end: Math.min(turn.end, cutAt), text: fallbackText, blockedRule: rule };
  }

  finishTutorTurn() {
    const turn = this.tutorTurn;
    this.tutorTurn = null;
    if (!turn || !turn.text.trim()) return;
    this.pushTurn({
      role: "agent",
      text: turn.text,
      start_ms: turn.start,
      end_ms: Math.max(turn.end, turn.start + 1),
      ...(turn.blockedRule ? { metadata: { safety_block: turn.blockedRule } } : {}),
    });
  }

  finish(): SessionRecordingResult {
    this.finishTutorTurn();
    const endedAt = Date.now();
    return {
      startedAt: this.startedAt,
      endedAt,
      turns: [...this.turns].sort((a, b) => a.start_ms - b.start_ms),
      safetyBlocks: [...this.safetyBlocks],
      wav: this.buildStereoWav(),
    };
  }

  private pushTurn(turn: SessionRecordingTurn) {
    const text = turn.text.trim();
    if (!text) return;
    this.turns.push({ ...turn, text, start_ms: Math.round(turn.start_ms), end_ms: Math.round(turn.end_ms) });
  }

  // Channel 0 is the learner (Tuner's "caller"), channel 1 the tutor.
  private buildStereoWav(): Blob | null {
    const frames = Math.max(this.learner.length, this.tutor.length);
    if (!frames) return null;
    const dataBytes = frames * 4;
    const wav = new ArrayBuffer(44 + dataBytes);
    const view = new DataView(wav);
    const writeAscii = (position: number, value: string) => {
      for (let index = 0; index < value.length; index += 1) view.setUint8(position + index, value.charCodeAt(index));
    };
    writeAscii(0, "RIFF");
    view.setUint32(4, 36 + dataBytes, true);
    writeAscii(8, "WAVE");
    writeAscii(12, "fmt ");
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 2, true);
    view.setUint32(24, SAMPLE_RATE, true);
    view.setUint32(28, SAMPLE_RATE * 4, true);
    view.setUint16(32, 4, true);
    view.setUint16(34, 16, true);
    writeAscii(36, "data");
    view.setUint32(40, dataBytes, true);
    const out = new Int16Array(wav, 44, frames * 2);
    for (let frame = 0; frame < frames; frame += 1) {
      out[frame * 2] = frame < this.learner.length ? this.learner.samples[frame] ?? 0 : 0;
      out[frame * 2 + 1] = frame < this.tutor.length ? this.tutor.samples[frame] ?? 0 : 0;
    }
    return new Blob([wav], { type: "audio/wav" });
  }
}
