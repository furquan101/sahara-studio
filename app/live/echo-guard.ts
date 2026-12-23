// On laptop speakers the tutor's own voice reaches the microphone, and
// Gemini answered it as if the learner had spoken, jumping to its next
// question. So while the tutor is audible, and for a short tail after (room
// echo and the browser's output latency), mic speech is held back unless it is
// clearly the learner:
// - Barge-in: speech well above the loudest recent echo, sustained for a few
//   chunks, goes through, so the learner can still interrupt the tutor.
// - Tail: speech heard in the tail is held, not dropped. If it carries on
//   past the tail it was the learner answering quickly, and the held chunks are
//   sent first so their first word isn't cut. If it stops, it was echo.

export const TUTOR_ECHO_TAIL_MS = 350;
// Browser echo cancellation leaves residual echo well below near-end speech.
const BARGE_IN_ECHO_RATIO = 2.5;
const BARGE_IN_MIN_RMS = 0.05;
// Three 40 ms chunks: long enough that an echo peak can't open it.
const BARGE_IN_FRAMES = 3;
// Per chunk; the echo estimate halves in about a second.
const ECHO_LEVEL_DECAY = 0.97;
// About 0.8 s of 40 ms chunks; more than the tail can produce.
const MAX_HELD_FRAMES = 20;

export type EchoGuardInput<T> = {
  now: number;
  tutorAudible: boolean;
  /** RMS of the chunk. */
  level: number;
  /** Whether the noise gate heard speech in the chunk. */
  detectedSpeech: boolean;
  chunk: T;
};

export type ReleasedChunk<T> = { chunk: T; isSpeech: boolean };

export class EchoGuard<T> {
  private guardUntil = 0;
  private echoLevel = 0;
  private loudFrames = 0;
  private bargedIn = false;
  private held: ReleasedChunk<T>[] = [];

  /** Returns the chunks to treat as learner audio now, oldest first. */
  process({ now, tutorAudible, level, detectedSpeech, chunk }: EchoGuardInput<T>): ReleasedChunk<T>[] {
    if (tutorAudible) this.guardUntil = now + TUTOR_ECHO_TAIL_MS;

    if (now >= this.guardUntil) {
      const held = detectedSpeech ? this.held : [];
      this.reset();
      return [...held, { chunk, isSpeech: detectedSpeech }];
    }

    if (this.bargedIn) return [{ chunk, isSpeech: detectedSpeech }];

    const loud = detectedSpeech && level >= Math.max(BARGE_IN_MIN_RMS, this.echoLevel * BARGE_IN_ECHO_RATIO);
    if (loud) {
      this.loudFrames += 1;
      this.hold({ chunk, isSpeech: true });
      if (this.loudFrames < BARGE_IN_FRAMES) return [];
      this.bargedIn = true;
      const released = this.held;
      this.held = [];
      return released;
    }

    this.loudFrames = 0;
    this.echoLevel = Math.max(level, this.echoLevel * ECHO_LEVEL_DECAY);
    if (tutorAudible || !detectedSpeech) {
      // Echo while the tutor plays, or silence: nothing worth keeping.
      this.held = [];
    } else {
      this.hold({ chunk, isSpeech: true });
    }
    return [];
  }

  private hold(entry: ReleasedChunk<T>) {
    this.held.push(entry);
    if (this.held.length > MAX_HELD_FRAMES) this.held.shift();
  }

  private reset() {
    this.held = [];
    this.loudFrames = 0;
    this.bargedIn = false;
  }
}
