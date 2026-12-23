import { canUseLocalPreview, LOCAL_PREVIEW_COOKIE } from "../../local-preview";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!canUseLocalPreview(request)) {
    return Response.json({ error: "Local preview is only available from this computer during development." }, { status: 403 });
  }

  const response = Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  // Long-lived so local development does not need re-authorising every day.
  // canUseLocalPreview still gates this to NODE_ENV=development on a local
  // host, so the cookie grants nothing on a deployed environment.
  response.headers.append(
    "Set-Cookie",
    `${LOCAL_PREVIEW_COOKIE}=1; Path=/; HttpOnly; SameSite=Lax; Max-Age=${30 * 24 * 60 * 60}`,
  );
  return response;
}

export async function DELETE(request: Request) {
  if (!canUseLocalPreview(request)) {
    return Response.json({ error: "Local preview is only available from this computer during development." }, { status: 403 });
  }

  const response = Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  response.headers.append(
    "Set-Cookie",
    `${LOCAL_PREVIEW_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`,
  );
  return response;
}
