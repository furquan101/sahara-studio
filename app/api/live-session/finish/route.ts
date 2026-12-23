import { getLocalPreviewUser } from "../../../local-preview";
import { finishLiveSessionCredits } from "../../../voice-credits";

export const dynamic = "force-dynamic";

const SESSION_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Settles a live session: charges the time it lasted and refunds the rest of
 * its reservation. Called when the learner ends the conversation, when it
 * runs out of time, and (via sendBeacon) when the tab closes.
 */
export async function POST(request: Request) {
  if (getLocalPreviewUser(request)) return Response.json({ ok: true, unmetered: true });

  let sessionId: unknown;
  try {
    ({ sessionId } = await request.json() as { sessionId?: unknown });
  } catch {
    return Response.json({ error: "Invalid JSON body." }, { status: 400 });
  }
  if (typeof sessionId !== "string" || !SESSION_ID_PATTERN.test(sessionId)) {
    return Response.json({ error: "Unknown practice session." }, { status: 400 });
  }

  try {
    const result = await finishLiveSessionCredits(request, sessionId);
    return Response.json({ ok: true, ...result }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[live-session/finish]", error);
    return Response.json({ error: "Could not settle the practice session." }, { status: 502 });
  }
}
