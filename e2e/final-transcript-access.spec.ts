import { expect, test } from "@playwright/test";
import { FINAL_TRANSCRIPT_SESSION_ERROR, gateFinalTranscriptPart, type FinalTranscriptClaim } from "../app/final-transcript-access";

/**
 * The final-transcript route only checks audio from a live session the
 * learner started, within 15 minutes of it ending and up to its length, so a
 * free account cannot use it as a transcription service. The database
 * (claim_sahra_final_transcript_part) makes the ownership, expiry and size
 * decisions; these tests cover how the route acts on them, and the route
 * itself for callers that need no Supabase session.
 */

const LEARNER_SESSION = "11111111-2222-4333-8444-555555555555";
const STRANGER_SESSION = "99999999-8888-4777-8666-555555555555";
const EXPIRED_SESSION = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";

/** Stands in for the database: the learner owns one live and one expired session. */
function fakeDatabase(maxBytes = 4 * 1024 * 1024) {
  const calls: Array<{ sessionId: string; bytes: number }> = [];
  let used = 0;
  const claim: FinalTranscriptClaim = async (sessionId, bytes) => {
    calls.push({ sessionId, bytes });
    if (sessionId === EXPIRED_SESSION) return { allowed: false, reason: "expired" };
    if (sessionId !== LEARNER_SESSION) return { allowed: false, reason: "unknown_session" };
    if (used + bytes > maxBytes) return { allowed: false, reason: "over_limit" };
    used += bytes;
    return { allowed: true, reason: null };
  };
  return { claim, calls };
}

async function expectForbidden(response: Response | null) {
  expect(response?.status).toBe(403);
  expect(await response?.json()).toEqual({ error: FINAL_TRANSCRIPT_SESSION_ERROR });
}

test("rejects a part that names no live session, without asking the database", async () => {
  const database = fakeDatabase();
  for (const sessionId of [null, "", "not-a-uuid", `${LEARNER_SESSION}' or true --`]) {
    await expectForbidden(await gateFinalTranscriptPart({ isLocalPreview: false, sessionId, bytes: 1_000, claim: database.claim }));
  }
  expect(database.calls).toEqual([]);
});

test("rejects another learner's session and an expired one", async () => {
  const database = fakeDatabase();
  await expectForbidden(await gateFinalTranscriptPart({ isLocalPreview: false, sessionId: STRANGER_SESSION, bytes: 1_000, claim: database.claim }));
  await expectForbidden(await gateFinalTranscriptPart({ isLocalPreview: false, sessionId: EXPIRED_SESSION, bytes: 1_000, claim: database.claim }));
  expect(database.calls.map((call) => call.sessionId)).toEqual([STRANGER_SESSION, EXPIRED_SESSION]);
});

test("accepts the learner's own session until its audio allowance is used", async () => {
  const database = fakeDatabase(3_000);
  const part = () => gateFinalTranscriptPart({ isLocalPreview: false, sessionId: LEARNER_SESSION, bytes: 1_000, claim: database.claim });
  expect(await part()).toBeNull();
  expect(await part()).toBeNull();
  expect(await part()).toBeNull();
  await expectForbidden(await part());
});

test("fails closed when the session check is unavailable", async () => {
  const response = await gateFinalTranscriptPart({
    isLocalPreview: false,
    sessionId: LEARNER_SESSION,
    bytes: 1_000,
    claim: async () => { throw new Error("database down"); },
  });
  expect(response?.status).toBe(503);
});

test("the local preview learner needs no session", async () => {
  const database = fakeDatabase();
  expect(await gateFinalTranscriptPart({ isLocalPreview: true, sessionId: null, bytes: 1_000, claim: database.claim })).toBeNull();
  expect(database.calls).toEqual([]);
});

function wavUpload(sessionId?: string) {
  return {
    audio: { name: "part.wav", mimeType: "audio/wav", buffer: Buffer.alloc(1_024) },
    // Unknown on purpose: a request that gets past the session check stops
    // here, before anything is sent to Gemini.
    scenarioId: "no-such-scenario",
    ...(sessionId ? { sessionId } : {}),
  };
}

test("the route refuses signed-out callers, with or without a session id", async ({ request }) => {
  for (const sessionId of [undefined, LEARNER_SESSION]) {
    const response = await request.post("/api/final-transcript", { multipart: wavUpload(sessionId) });
    expect(response.status()).toBe(401);
  }
});

test("the route still serves the local preview learner without a session id", async ({ request }) => {
  const response = await request.post("/api/final-transcript", {
    multipart: wavUpload(),
    headers: { cookie: "sahra_local_preview=1" },
  });
  expect(response.status()).toBe(400);
  expect((await response.json()).error).toBe("Unknown scenario.");
});
