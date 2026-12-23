import { getSupabaseUser } from "../../../supabase-auth";
import { getLocalPreviewUser } from "../../../local-preview";

export const dynamic = "force-dynamic";

/**
 * Deliberately exposes only the account details needed for the signed-in UI.
 * Every model route still checks access on the server; local preview is a
 * development-only exception for testing the full voice flow.
 */
export async function GET(request: Request) {
  const user = await getSupabaseUser() ?? getLocalPreviewUser(request);
  const canStartPractice = Boolean(user);

  return Response.json(
    {
      user,
      canStartPractice,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
