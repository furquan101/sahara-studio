import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // PostHog's endpoints end in a slash (/ingest/i/v0/e/). Next's trailing-slash
  // redirect would 308 them before the /ingest rewrite in vercel.json runs, and
  // the event POSTs never reach PostHog.
  skipTrailingSlashRedirect: true,
  experimental: {
    // vinext applies this cap to every request body, not just server actions.
    // The default 1 MB rejected the session recordings sent to
    // /api/final-transcript and /api/tuner-call; each route sets its own limit.
    serverActions: { bodySizeLimit: "64mb" },
  },
};

export default nextConfig;
