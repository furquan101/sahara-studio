/**
 * Voice allowance shared by the live-session route and the UI. Credits are
 * seconds of live tutoring; `sahra_plan_credits` in the database holds the
 * same numbers and is the authority for what a learner is granted.
 *
 * Everyone is on the free allowance, which refills each month. Pro and Max
 * are no longer sold, but stay in the type because old database rows (and
 * the database check constraint) still know about them.
 */

export type PlanId = "free" | "pro" | "max";

/**
 * The smallest balance that can start a conversation. Sessions reserve up to
 * 15 minutes and refund what they don't use, but under a minute isn't worth
 * starting. Matches start_sahra_live_session, so the credit meter warns at
 * the same threshold the server enforces.
 */
export const MIN_SESSION_CREDITS = 60;

export const PLAN_CREDITS: Record<PlanId, number> = {
  free: 600,
  pro: 6000,
  max: 18000,
};

export function isPlanId(value: unknown): value is PlanId {
  return value === "free" || value === "pro" || value === "max";
}

export function creditsToMinutes(credits: number) {
  return Math.floor(credits / 60);
}
