import { createServerClient } from "@supabase/ssr";
import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { getSupabaseConfig } from "../../supabase-auth";

const EMAIL_OTP_TYPES = new Set<EmailOtpType>(["email", "signup", "magiclink", "invite", "recovery", "email_change"]);

function safeNext(value: string | null, origin: string) {
  if (!value) return "/";
  try {
    const target = new URL(value, origin);
    return target.origin === origin ? `${target.pathname}${target.search}${target.hash}` : "/";
  } catch {
    return "/";
  }
}

function failed(origin: string, reason: "expired" | "failed" | "unavailable" | "google") {
  return NextResponse.redirect(new URL(`/?auth=${reason}`, origin), 303);
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" })[c]!);
}

function supabaseFor(request: Request, response: NextResponse) {
  const config = getSupabaseConfig();
  if (!config) return null;
  return createServerClient(config.url, config.publishableKey, {
    cookies: {
      getAll: () => request.headers.get("cookie")?.split(";").map((entry) => {
        const [name, ...value] = entry.trim().split("=");
        return { name, value: value.join("=") };
      }) ?? [],
      setAll: (entries) => entries.forEach(({ name, value, options }) => response.cookies.set(name, value, options)),
    },
  });
}

/**
 * The emailed link lands here.
 *
 * Opening the link does not sign anyone in by itself. Outlook, Hotmail and
 * many work mail systems open every link in an email to scan it, and a
 * one-time token used up by that scan would leave the learner with an
 * "expired" link. So a GET with a token_hash returns a small page that posts
 * the token back from the learner's own browser, which scanners do not do.
 * The token is verified on the server, so the link works in any browser,
 * including the Gmail app's. Older ?code= (PKCE) links are still accepted.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  if (!getSupabaseConfig()) return failed(url.origin, "unavailable");

  // "Continue with Google" returns here with ?via=google: a code on success,
  // or error= when the learner cancelled or Google refused.
  const viaGoogle = url.searchParams.get("via") === "google";
  if (viaGoogle && (url.searchParams.get("error") || url.searchParams.get("error_code"))) return failed(url.origin, "google");

  // Supabase sends people back with error_code when a link was already used or timed out.
  const errorCode = url.searchParams.get("error_code");
  if (errorCode) return failed(url.origin, errorCode === "otp_expired" ? "expired" : "failed");

  const tokenHash = url.searchParams.get("token_hash");
  const type = url.searchParams.get("type") ?? "email";
  if (tokenHash) {
    const next = safeNext(url.searchParams.get("next"), url.origin);
    const fields = [["token_hash", tokenHash], ["type", type], ["next", next]]
      .map(([name, value]) => `<input type="hidden" name="${name}" value="${escapeHtml(value)}">`).join("");
    const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Signing you in · Sahara Studio</title>
<style>html,body{margin:0;height:100%;background:#0b0b0c;color:#f1f1f1;font:15px/1.5 -apple-system,BlinkMacSystemFont,"Helvetica Neue",Arial,sans-serif}main{display:grid;place-items:center;min-height:100%;padding:24px;text-align:center}p{margin:0 0 18px;color:#b2b2b2}button{padding:13px 22px;border:0;border-radius:8px;color:#111;background:#f1f1f1;font:inherit;font-weight:600;cursor:pointer}</style></head>
<body><main><form id="signin" method="post" action="/auth/callback">${fields}<p>Signing you in to Sahara Studio…</p><noscript><button type="submit">Continue to Sahara Studio</button></noscript></form></main>
<script>document.getElementById("signin").submit();</script></body></html>`;
    return new NextResponse(html, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "referrer-policy": "no-referrer" } });
  }

  const code = url.searchParams.get("code");
  if (!code) return failed(url.origin, viaGoogle ? "google" : "failed");
  const response = NextResponse.redirect(new URL(safeNext(url.searchParams.get("next"), url.origin), url.origin));
  const supabase = supabaseFor(request, response);
  if (!supabase) return failed(url.origin, "unavailable");
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) return failed(url.origin, viaGoogle ? "google" : "failed");
  return response;
}

/** Verifies the emailed token from the learner's own browser and signs them in. */
export async function POST(request: Request) {
  const url = new URL(request.url);
  const form = await request.formData().catch(() => null);
  const tokenHash = form?.get("token_hash");
  const type = form?.get("type");
  if (typeof tokenHash !== "string" || typeof type !== "string" || !EMAIL_OTP_TYPES.has(type as EmailOtpType)) {
    return failed(url.origin, "failed");
  }

  const next = safeNext(typeof form?.get("next") === "string" ? form!.get("next") as string : null, url.origin);
  // 303 so the browser follows with a GET to the page, not a repeat POST.
  const response = NextResponse.redirect(new URL(next, url.origin), 303);
  const supabase = supabaseFor(request, response);
  if (!supabase) return failed(url.origin, "unavailable");
  const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: type as EmailOtpType });
  if (error) return failed(url.origin, error.code === "otp_expired" ? "expired" : "failed");
  return response;
}
