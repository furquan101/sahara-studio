import { expect, test } from "@playwright/test";
import { configFromEnv, createConfigLoader, parseConfigJson, type RuntimeConfig } from "../app/runtime-config-core";

test("reads only known keys from env, trimmed, dropping empty values", () => {
  const config = configFromEnv({
    GEMINI_API_KEY: "  gem-key  ",
    TUNER_API_KEY: "",
    NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
    UNRELATED: "x",
  });
  expect(config).toEqual({ GEMINI_API_KEY: "gem-key" });
});

test("parses the secret's JSON and rejects malformed payloads", () => {
  expect(parseConfigJson('{"OPENROUTER_API_KEY":" or-key ","TUNER_AGENT_ID":"agent"}')).toEqual({
    OPENROUTER_API_KEY: "or-key",
    TUNER_AGENT_ID: "agent",
  });
  expect(() => parseConfigJson("not json")).toThrow("not valid JSON");
  expect(() => parseConfigJson("[]")).toThrow("JSON object");
  expect(() => parseConfigJson('{"GEMINI_API_KEY":123}')).toThrow("must be strings: GEMINI_API_KEY");
});

test("ignores unknown keys in the secret instead of failing", () => {
  expect(parseConfigJson('{"GEMINI_API_KEY":"k","GEMNI_TYPO":"x"}')).toEqual({ GEMINI_API_KEY: "k" });
});

test("caches the config for the TTL, then reloads", async () => {
  let clock = 0;
  let loads = 0;
  const getConfig = createConfigLoader({
    ttlMs: 1_000,
    now: () => clock,
    load: async () => ({ GEMINI_API_KEY: `key-${++loads}` }),
  });

  expect(await getConfig()).toEqual({ GEMINI_API_KEY: "key-1" });
  clock = 999;
  expect(await getConfig()).toEqual({ GEMINI_API_KEY: "key-1" });
  clock = 1_000;
  expect(await getConfig()).toEqual({ GEMINI_API_KEY: "key-2" });
  expect(loads).toBe(2);
});

test("shares one in-flight load between concurrent callers", async () => {
  let loads = 0;
  let release!: (config: RuntimeConfig) => void;
  const getConfig = createConfigLoader({
    ttlMs: 1_000,
    load: () => {
      loads += 1;
      return new Promise<RuntimeConfig>((resolve) => { release = resolve; });
    },
  });

  const first = getConfig();
  const second = getConfig();
  release({ TUNER_API_KEY: "sk" });
  expect(await first).toEqual({ TUNER_API_KEY: "sk" });
  expect(await second).toEqual({ TUNER_API_KEY: "sk" });
  expect(loads).toBe(1);
});

test("serves the last good config when a refresh fails, and throws with none", async () => {
  let clock = 0;
  let fail = false;
  const getConfig = createConfigLoader({
    ttlMs: 10,
    now: () => clock,
    load: async () => {
      if (fail) throw new Error("secret store down");
      return { GEMINI_API_KEY: "good" };
    },
  });

  expect(await getConfig()).toEqual({ GEMINI_API_KEY: "good" });
  fail = true;
  clock = 50;
  expect(await getConfig()).toEqual({ GEMINI_API_KEY: "good" });

  const coldStart = createConfigLoader({ ttlMs: 10, load: async () => { throw new Error("secret store down"); } });
  await expect(coldStart()).rejects.toThrow("secret store down");
});

test("waits before retrying a failed refresh", async () => {
  let clock = 0;
  let loads = 0;
  let fail = false;
  const getConfig = createConfigLoader({
    ttlMs: 1_000,
    retryMs: 100,
    now: () => clock,
    load: async () => {
      loads += 1;
      if (fail) throw new Error("secret store down");
      return { GEMINI_API_KEY: "good" };
    },
  });

  await getConfig();
  fail = true;
  clock = 1_000;
  expect(await getConfig()).toEqual({ GEMINI_API_KEY: "good" });
  expect(loads).toBe(2);
  clock = 1_099;
  expect(await getConfig()).toEqual({ GEMINI_API_KEY: "good" });
  expect(loads).toBe(2);
  fail = false;
  clock = 1_100;
  await getConfig();
  expect(loads).toBe(3);
});
