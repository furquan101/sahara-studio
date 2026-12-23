/**
 * Homepage voice previews are reviewed static files in
 * /public/audio/voice-previews. Keeping this endpoint disabled prevents an
 * unauthenticated request from turning into paid TTS generation.
 */
export async function POST() {
  return Response.json(
    { error: "Voice previews are provided as static audio files." },
    { status: 410, headers: { "Cache-Control": "no-store" } },
  );
}
