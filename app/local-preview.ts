import type { SahraUser } from "./supabase-auth";

export const LOCAL_PREVIEW_COOKIE = "sahra_local_preview";

const localPreviewUser: SahraUser = {
  id: "00000000-0000-4000-8000-000000000001",
  displayName: "Preview learner",
  email: "preview@local.sahra",
  fullName: "Preview learner",
};

function hostIsLocal(request: Request) {
  const host = request.headers.get("host") ?? new URL(request.url).host;
  const hostname = new URL(`http://${host}`).hostname.replace(/^\[|\]$/g, "");
  return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1";
}

/**
 * Local preview is deliberately a development-only convenience. The cookie
 * cannot grant access on deployed environments, even if someone recreates it.
 */
export function canUseLocalPreview(request: Request) {
  return process.env.NODE_ENV === "development" && hostIsLocal(request);
}

export function getLocalPreviewUser(request: Request): SahraUser | null {
  if (!canUseLocalPreview(request)) return null;
  const cookie = request.headers.get("cookie") ?? "";
  const hasPreviewCookie = cookie.split(";").some((entry) => entry.trim() === `${LOCAL_PREVIEW_COOKIE}=1`);
  return hasPreviewCookie ? localPreviewUser : null;
}
