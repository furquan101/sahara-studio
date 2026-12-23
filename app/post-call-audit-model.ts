import type { RuntimeConfig } from "./runtime-config-core";

const DEFAULT_POST_CALL_AUDIT_MODEL = "deepseek/deepseek-r1-0528";

function readModelId(value: string | undefined, fallback: string) {
  const model = value?.trim();
  return model && /^[a-z0-9][a-z0-9._-]*\/[a-z0-9][a-z0-9._:-]*$/i.test(model)
    ? model
    : fallback;
}

// This runs only after a session ends. The route returns structured feedback,
// never a model reasoning trace.
export function getPostCallAuditModel(config: Pick<RuntimeConfig, "POST_CALL_AUDIT_MODEL">) {
  return readModelId(config.POST_CALL_AUDIT_MODEL, DEFAULT_POST_CALL_AUDIT_MODEL);
}
