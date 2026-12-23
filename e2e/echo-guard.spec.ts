import { expect, test } from "@playwright/test";
import { EchoGuard, TUTOR_ECHO_TAIL_MS } from "../app/live/echo-guard";

const CHUNK_MS = 40;

function feed(guard: EchoGuard<number>, start: number, chunks: Array<{ tutor: boolean; level: number; speech: boolean }>) {
  return chunks.flatMap((c, index) => guard.process({
    now: start + index * CHUNK_MS,
    tutorAudible: c.tutor,
    level: c.level,
    detectedSpeech: c.speech,
    chunk: start + index * CHUNK_MS,
  }));
}

const repeat = <T,>(count: number, value: T) => Array.from({ length: count }, () => value);

test("drops the tutor's echo while it plays and through the tail", () => {
  const guard = new EchoGuard<number>();
  const echo = { tutor: true, level: 0.04, speech: true };
  expect(feed(guard, 0, repeat(20, echo))).toEqual([]);
  // Echo trails off after playback, then silence.
  const tail = feed(guard, 800, [{ tutor: false, level: 0.03, speech: true }, ...repeat(10, { tutor: false, level: 0.001, speech: false })]);
  expect(tail.filter((c) => c.isSpeech)).toEqual([]);
});

test("lets the learner barge in when clearly louder than the echo", () => {
  const guard = new EchoGuard<number>();
  feed(guard, 0, repeat(10, { tutor: true, level: 0.03, speech: true }));
  const released = feed(guard, 400, repeat(4, { tutor: true, level: 0.15, speech: true }));
  // Held until the third loud chunk confirms it, then sent in order.
  expect(released.map((c) => c.chunk)).toEqual([400, 440, 480, 520]);
  expect(released.every((c) => c.isSpeech)).toBe(true);
});

test("a single loud echo peak can't open the barge-in", () => {
  const guard = new EchoGuard<number>();
  const released = feed(guard, 0, [
    ...repeat(5, { tutor: true, level: 0.03, speech: true }),
    { tutor: true, level: 0.2, speech: true },
    { tutor: true, level: 0.2, speech: true },
    ...repeat(5, { tutor: true, level: 0.03, speech: true }),
  ]);
  expect(released).toEqual([]);
});

test("keeps a quick answer's first word that starts inside the tail", () => {
  const guard = new EchoGuard<number>();
  feed(guard, 0, repeat(5, { tutor: true, level: 0.03, speech: true }));
  // Playback ends at 160 ms; the learner answers straight away, quietly.
  const answer = feed(guard, 200, repeat(12, { tutor: false, level: 0.03, speech: true }));
  const firstAfterTail = 160 + TUTOR_ECHO_TAIL_MS;
  expect(answer[0].chunk).toBe(200);
  expect(answer.map((c) => c.chunk)).toEqual(Array.from({ length: 12 }, (_, i) => 200 + i * CHUNK_MS));
  expect(answer.every((c) => c.isSpeech)).toBe(true);
  expect(answer.some((c) => (c.chunk as number) >= firstAfterTail)).toBe(true);
});

test("passes everything straight through when the tutor is quiet", () => {
  const guard = new EchoGuard<number>();
  expect(feed(guard, 0, [{ tutor: false, level: 0.02, speech: true }, { tutor: false, level: 0, speech: false }])).toEqual([
    { chunk: 0, isSpeech: true },
    { chunk: 40, isSpeech: false },
  ]);
});
