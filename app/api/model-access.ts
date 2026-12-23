import { getSupabaseUser } from "../supabase-auth";
import { getLocalPreviewUser } from "../local-preview";
import { supabaseForRequest } from "../voice-credits";

const MAX_JSON_BYTES = 16 * 1024;
const MAX_RATE_LIMIT_BUCKETS = 10_000;

type RateLimit = {
  bucket: string;
  maxRequests: number;
  windowMs: number;
};

type RateLimitBucket = {
  count: number;
  resetAt: number;
};

type AccessResult =
  | { ok: true; userId: string; userKey: string }
  | { ok: false; response: Response };

const rateLimitBuckets = new Map<string, RateLimitBucket>();

export class RequestBodyError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

export async function authorizeModelRequest(request: Request, rateLimit: RateLimit): Promise<AccessResult> {
  const supabaseUser = await getSupabaseUser();
  const user = supabaseUser ?? getLocalPreviewUser(request);
  if (!user) {
    return {
      ok: false,
      response: Response.json({ error: "Sign in is required to use AI practice features." }, { status: 401 }),
    };
  }

  const userKey = user.email.toLowerCase();
  const key = `${rateLimit.bucket}:${userKey}`;
  // The shared database counter holds across every Worker instance. The
  // in-memory one covers the local preview learner (no Supabase session)
  // and keeps limits on if the database call fails.
  const result = (supabaseUser ? await consumeSharedRateLimit(request, rateLimit) : null)
    ?? consumeRateLimit(key, rateLimit);
  if (!result.allowed) {
    return {
      ok: false,
      response: Response.json(
        { error: "Too many requests. Please try again shortly." },
        { status: 429, headers: { "Retry-After": String(result.retryAfterSeconds) } },
      ),
    };
  }

  return { ok: true, userId: user.id, userKey };
}

export async function readJsonBody<T>(request: Request): Promise<T> {
  const declaredLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(declaredLength) && declaredLength > MAX_JSON_BYTES) {
    throw new RequestBodyError("Request body is too large.", 413);
  }

  const body = await request.text();
  if (new TextEncoder().encode(body).byteLength > MAX_JSON_BYTES) {
    throw new RequestBodyError("Request body is too large.", 413);
  }

  try {
    return JSON.parse(body) as T;
  } catch {
    throw new RequestBodyError("Request body must be valid JSON.", 400);
  }
}

export function requireShortText(value: unknown, field: string, maxLength: number): string {
  if (typeof value !== "string") {
    throw new RequestBodyError(`${field} is required.`, 400);
  }
  const text = value.trim();
  if (!text) {
    throw new RequestBodyError(`${field} is required.`, 400);
  }
  if (text.length > maxLength) {
    throw new RequestBodyError(`${field} is too long.`, 413);
  }
  return text;
}

async function consumeSharedRateLimit(request: Request, { bucket, maxRequests, windowMs }: RateLimit) {
  try {
    const { data, error } = await supabaseForRequest(request).rpc("consume_sahra_rate_limit", {
      p_bucket: bucket,
      p_max_requests: maxRequests,
      p_window_seconds: Math.ceil(windowMs / 1000),
    });
    const row = Array.isArray(data) ? data[0] as { allowed?: unknown; retry_after_seconds?: unknown } | undefined : undefined;
    if (error || typeof row?.allowed !== "boolean") {
      console.warn("Shared rate limit unavailable; using this instance's counter.", { bucket, message: error?.message });
      return null;
    }
    return { allowed: row.allowed, retryAfterSeconds: Math.max(0, Number(row.retry_after_seconds) || 0) };
  } catch (error) {
    console.warn("Shared rate limit unavailable; using this instance's counter.", { bucket, message: error instanceof Error ? error.message : "unknown" });
    return null;
  }
}

function consumeRateLimit(key: string, { maxRequests, windowMs }: RateLimit) {
  const now = Date.now();
  if (rateLimitBuckets.size > MAX_RATE_LIMIT_BUCKETS) {
    for (const [bucketKey, bucket] of rateLimitBuckets) {
      if (bucket.resetAt <= now) rateLimitBuckets.delete(bucketKey);
    }
  }

  const current = rateLimitBuckets.get(key);
  if (!current || current.resetAt <= now) {
    rateLimitBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, retryAfterSeconds: 0 };
  }
  if (current.count >= maxRequests) {
    return { allowed: false, retryAfterSeconds: Math.max(1, Math.ceil((current.resetAt - now) / 1000)) };
  }

  current.count += 1;
  return { allowed: true, retryAfterSeconds: 0 };
}
