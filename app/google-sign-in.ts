// "Continue with Google" signs in through Supabase's Google provider (OIDC).
// It stays hidden until the Google OAuth client and the Supabase provider are
// set up (see README.md), so it can ship before then.
export const GOOGLE_SIGN_IN_ENABLED = process.env.NEXT_PUBLIC_GOOGLE_SIGNIN_ENABLED === "1";

/**
 * Where Supabase sends the learner after Google. The existing /auth/callback
 * exchanges the returned code; via=google lets it explain a cancelled or
 * failed Google sign-in instead of blaming an emailed link.
 */
export function googleSignInRedirectUrl(origin: string, next = "/") {
  const url = new URL("/auth/callback", origin);
  url.searchParams.set("next", next);
  url.searchParams.set("via", "google");
  return url.toString();
}
