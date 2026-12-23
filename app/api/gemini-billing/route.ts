import { join } from "node:path";
import { authorizeModelRequest, readJsonBody, RequestBodyError } from "../model-access";
import { getRuntimeConfig } from "../../runtime-config";

export const dynamic = "force-dynamic";

const GEMINI_KEY_NAME = "GEMINI_API_KEY";
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1"]);
const GOOGLE_BILLING_URL = "https://console.cloud.google.com/billing";

function isLocalDevelopmentRequest(request: Request) {
  return process.env.NODE_ENV !== "production" && LOCAL_HOSTS.has(new URL(request.url).hostname);
}

function maskKey(value?: string) {
  if (!value) return null;
  return `••••••••${value.slice(-4)}`;
}

async function billingStatus(request: Request) {
  const apiKey = (await getRuntimeConfig()).GEMINI_API_KEY;
  const editableLocally = isLocalDevelopmentRequest(request);
  return {
    configured: Boolean(apiKey),
    maskedKey: maskKey(apiKey),
    editableLocally,
    billingUrl: GOOGLE_BILLING_URL,
    spendNote: "Google owns the authoritative Gemini charge data. Open Cloud Billing to see the current spend for this project.",
    keyNote: editableLocally
      ? "On this local app, saving updates .dev.vars and takes effect straight away."
      : "This deployed app reads its key from server secrets. Update the deployment secret to change it.",
  };
}

async function saveLocalGeminiKey(value: string) {
  const { readFile, rename, writeFile } = await import("node:fs/promises");
  const filePath = join(process.cwd(), ".dev.vars");
  let existing = "";
  try {
    existing = await readFile(filePath, "utf8");
  } catch (error) {
    if (!(error instanceof Error) || !("code" in error) || error.code !== "ENOENT") {
      throw error;
    }
  }

  const nextLine = `${GEMINI_KEY_NAME}=${value}`;
  const keyLine = new RegExp(`^${GEMINI_KEY_NAME}=.*$`, "m");
  const next = keyLine.test(existing)
    ? existing.replace(keyLine, nextLine)
    : `${existing.trimEnd()}${existing.trim() ? "\n" : ""}${nextLine}\n`;
  const temporaryPath = `${filePath}.next`;
  await writeFile(temporaryPath, next, { encoding: "utf8", mode: 0o600 });
  await rename(temporaryPath, filePath);
  // Local development only (see isLocalDevelopmentRequest): the env-backed
  // runtime config is read fresh on each request, so this applies at once.
  // eslint-disable-next-line no-restricted-syntax
  process.env[GEMINI_KEY_NAME] = value;
}

export async function GET(request: Request) {
  try {
    const access = await authorizeModelRequest(request, {
      bucket: "gemini-billing",
      maxRequests: 30,
      windowMs: 60 * 1000,
    });
    if (!access.ok) return access.response;
    // A developer tool: even the masked key and billing link stay off the
    // deployed site, where any signed-in learner could otherwise read them.
    if (!isLocalDevelopmentRequest(request)) {
      return Response.json({ error: "Not found." }, { status: 404 });
    }
    return Response.json(await billingStatus(request), { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ error: "Could not load Gemini billing settings." }, { status: 502 });
  }
}

export async function POST(request: Request) {
  try {
    const access = await authorizeModelRequest(request, {
      bucket: "gemini-billing-update",
      maxRequests: 8,
      windowMs: 60 * 1000,
    });
    if (!access.ok) return access.response;
    if (!isLocalDevelopmentRequest(request)) {
      return Response.json({ error: "Update the Gemini key in your deployment's server secrets." }, { status: 403 });
    }

    const payload = await readJsonBody<{ apiKey?: unknown }>(request);
    const apiKey = typeof payload.apiKey === "string" ? payload.apiKey.trim() : "";
    if (apiKey.length < 16 || apiKey.length > 512 || /\s/.test(apiKey)) {
      return Response.json({ error: "Enter a valid Gemini API key." }, { status: 400 });
    }

    await saveLocalGeminiKey(apiKey);
    return Response.json({ ...(await billingStatus(request)), saved: true });
  } catch (error) {
    if (error instanceof RequestBodyError) {
      return Response.json({ error: error.message }, { status: error.status });
    }
    return Response.json({ error: "Could not save the Gemini API key." }, { status: 502 });
  }
}
