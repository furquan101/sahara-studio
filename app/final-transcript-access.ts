/**
 * Decides whether a final-transcript part may reach Gemini. Every part must
 * name a live session the learner started; `claim` asks the database to
 * count it against that session (see claim_sahra_final_transcript_part).
 * Only the local preview learner, which has no Supabase session, skips this.
 */

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const FINAL_TRANSCRIPT_SESSION_ERROR = "This recording is not linked to a recent practice session.";

export type FinalTranscriptClaim = (sessionId: string, bytes: number) => Promise<{ allowed: boolean; reason: string | null }>;

function rejected(status: number, error: string) {
  return Response.json({ error }, { status, headers: { "Cache-Control": "no-store" } });
}

/** Returns null when the part may be transcribed, otherwise the response to send. */
export async function gateFinalTranscriptPart({ isLocalPreview, sessionId, bytes, claim }: {
  isLocalPreview: boolean;
  sessionId: FormDataEntryValue | null;
  bytes: number;
  claim: FinalTranscriptClaim;
}): Promise<Response | null> {
  if (isLocalPreview) return null;
  if (typeof sessionId !== "string" || !UUID_PATTERN.test(sessionId)) {
    return rejected(403, FINAL_TRANSCRIPT_SESSION_ERROR);
  }

  try {
    const result = await claim(sessionId, bytes);
    return result.allowed ? null : rejected(403, FINAL_TRANSCRIPT_SESSION_ERROR);
  } catch (error) {
    console.error("Final transcript session check failed.", { message: error instanceof Error ? error.message : "unknown" });
    return rejected(503, "The transcript check is unavailable right now.");
  }
}
