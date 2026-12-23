import { getLocalPreviewUser } from "../../../local-preview";
import { heartbeatLiveSession } from "../../../voice-credits";

export const dynamic = "force-dynamic";

const SESSION_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Called every 30 seconds while a conversation is live. A session that stops
 * checking in is settled at its last check-in instead of keeping its whole
 * reservation.
 */
export async function POST(request: Request) {
  if (getLocalPreviewUser(request)) return new Response(null, { status: 204 });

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
    await heartbeatLiveSession(request, sessionId);
    return new Response(null, { status: 204 });
  } catch (error) {
    console.error("[live-session/heartbeat]", error);
    return Response.json({ error: "Could not record the practice session heartbeat." }, { status: 502 });
  }
}
