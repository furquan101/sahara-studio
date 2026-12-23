import { createServerClient } from "@supabase/ssr";
import { creditsToMinutes, isPlanId, PLAN_CREDITS } from "../../plans";
import { getSupabaseConfig } from "../../supabase-auth";

export const dynamic = "force-dynamic";

/**
 * Read-only view of the learner's plan and balance, for the credit meter.
 * Reads go through the row-level security policy on sahra_voice_entitlements,
 * so a learner can only ever see their own row.
 */
export async function GET(request: Request) {
  const config = getSupabaseConfig();
  if (!config) {
    return Response.json({ error: "Supabase is not configured." }, { status: 500 });
  }

  const cookies = request.headers.get("cookie")?.split(";").map((entry) => {
    const [name, ...value] = entry.trim().split("=");
    return { name, value: value.join("=") };
  }).filter((cookie) => cookie.name) ?? [];

  const supabase = createServerClient(config.url, config.publishableKey, {
    cookies: { getAll: () => cookies, setAll: () => undefined },
  });

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: "Not signed in." }, { status: 401 });

  // Gives back time held by abandoned conversations, and reports what a live
  // one is holding so the meter can show it as in use rather than spent.
  // Before that migration runs the RPC is missing, and nothing is held.
  const { data: settled } = await supabase.rpc("settle_my_sahra_live_sessions");
  const heldCredits = Number((Array.isArray(settled) ? settled[0]?.held_seconds : undefined) ?? 0) || 0;

  const { data, error } = await supabase
    .from("sahra_voice_entitlements")
    .select("plan, remaining_credits, period_start")
    .eq("user_id", user.id)
    .maybeSingle();

  if (error) {
    return Response.json({ error: "Could not read your credit balance." }, { status: 502 });
  }

  const plan = isPlanId(data?.plan) ? data.plan : "free";
  const remainingCredits = Number(data?.remaining_credits ?? 0);

  return Response.json({
    plan,
    remainingCredits,
    remainingMinutes: creditsToMinutes(remainingCredits),
    heldCredits,
    periodCredits: PLAN_CREDITS[plan],
    periodMinutes: creditsToMinutes(PLAN_CREDITS[plan]),
    periodStart: data?.period_start ?? null,
  }, { headers: { "Cache-Control": "no-store" } });
}
