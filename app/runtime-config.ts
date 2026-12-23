import "server-only";
import { getVercelOidcToken } from "@vercel/oidc";
import { ExternalAccountClient, type BaseExternalAccountClient } from "google-auth-library";
import { configFromEnv, createConfigLoader, parseConfigJson, type RuntimeConfig } from "./runtime-config-core";

export type { RuntimeConfig } from "./runtime-config-core";

// On Vercel, the function signs in to Google Cloud with its own short-lived
// OIDC token (no stored credential) and reads one JSON secret holding all
// server config. Vercel's own env holds none, so there is no fallback there.
// Locally it reads .env.local.

const CONFIG_TTL_MS = 10 * 60 * 1000;

type GcpSettings = {
  projectNumber: string;
  poolId: string;
  providerId: string;
  serviceAccountEmail: string;
  secretName: string;
};

// These identify where to look; they grant nothing without a Vercel token.
function readGcpSettings(): GcpSettings | null {
  const projectNumber = process.env.GCP_PROJECT_NUMBER?.trim();
  const poolId = process.env.GCP_WORKLOAD_IDENTITY_POOL_ID?.trim();
  const providerId = process.env.GCP_WORKLOAD_IDENTITY_POOL_PROVIDER_ID?.trim();
  const serviceAccountEmail = process.env.GCP_SERVICE_ACCOUNT_EMAIL?.trim();
  if (!projectNumber || !poolId || !providerId || !serviceAccountEmail) return null;
  const secretName = process.env.RUNTIME_CONFIG_SECRET?.trim()
    || `runtime-config-${process.env.VERCEL_ENV === "production" ? "production" : "preview"}`;
  return { projectNumber, poolId, providerId, serviceAccountEmail, secretName };
}

function shouldLoadFromGcp(settings: GcpSettings | null): settings is GcpSettings {
  if (!settings) return false;
  return process.env.VERCEL === "1" || process.env.RUNTIME_CONFIG_SOURCE === "gcp";
}

let authClient: BaseExternalAccountClient | null = null;

function getAuthClient(settings: GcpSettings) {
  if (authClient) return authClient;
  const client = ExternalAccountClient.fromJSON({
    type: "external_account",
    audience: `//iam.googleapis.com/projects/${settings.projectNumber}/locations/global/workloadIdentityPools/${settings.poolId}/providers/${settings.providerId}`,
    subject_token_type: "urn:ietf:params:oauth:token-type:jwt",
    token_url: "https://sts.googleapis.com/v1/token",
    service_account_impersonation_url: `https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/${settings.serviceAccountEmail}:generateAccessToken`,
    subject_token_supplier: { getSubjectToken: () => getVercelOidcToken() },
  });
  if (!client) throw new Error("Could not create the Google Cloud auth client.");
  authClient = client;
  return client;
}

async function loadFromGcp(settings: GcpSettings): Promise<RuntimeConfig> {
  const { token } = await getAuthClient(settings).getAccessToken();
  if (!token) throw new Error("Google Cloud returned no access token.");

  const url = `https://secretmanager.googleapis.com/v1/projects/${settings.projectNumber}/secrets/${settings.secretName}/versions/latest:access`;
  const response = await fetch(url, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
  if (!response.ok) {
    throw new Error(`Secret Manager returned ${response.status} for ${settings.secretName}.`);
  }
  const body = await response.json() as { payload?: { data?: string } };
  if (!body.payload?.data) throw new Error(`Secret ${settings.secretName} has no payload.`);
  return parseConfigJson(Buffer.from(body.payload.data, "base64").toString("utf8"));
}

// Only the Google Cloud path is cached; reading .env.local is free, and the
// local Gemini billing page can change a key at runtime.
const getGcpConfig = createConfigLoader({
  ttlMs: CONFIG_TTL_MS,
  load: () => {
    const settings = readGcpSettings();
    if (!settings) return Promise.reject(new Error("Google Cloud config settings are missing."));
    return loadFromGcp(settings);
  },
});

let loggedSource = false;

export async function getRuntimeConfig(): Promise<RuntimeConfig> {
  const settings = readGcpSettings();
  // Vercel holds no server config any more, so falling back to its env would
  // only hide a broken setup behind missing-key errors further down. Checked
  // on real deploys only: `vercel env pull` also writes VERCEL=1 and
  // VERCEL_ENV into .env.local, but VERCEL_REGION exists only at runtime.
  if (process.env.VERCEL_REGION && !settings) {
    throw new Error("[runtime-config] GCP_* settings are missing on Vercel; server config is only read from Google Cloud.");
  }
  const fromGcp = shouldLoadFromGcp(settings);
  if (!loggedSource) {
    loggedSource = true;
    // Never log values; the source and secret name are enough to debug.
    console.info(`[runtime-config] source=${fromGcp ? `gcp secret=${settings.secretName}` : "env"}`);
  }
  return fromGcp ? getGcpConfig() : configFromEnv(process.env);
}
