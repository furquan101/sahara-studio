// Local vinext development provides these bindings at runtime. Keep this
// compact declaration in source control so `tsc` can validate the Worker
// entry point without requiring a separate Wrangler configuration file.
interface Fetcher {
  fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response>;
}

interface D1Database {
  prepare(query: string): unknown;
}

declare module "cloudflare:workers" {
  export const env: {
    DB?: D1Database;
  };
}
