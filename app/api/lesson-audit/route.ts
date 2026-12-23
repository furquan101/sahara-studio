import { authorizeModelRequest, readJsonBody, RequestBodyError } from "../model-access";
import { createCustomPracticeScenario, CUSTOM_PRACTICE_ID } from "../../custom-practice";
import { getPostCallAuditModel } from "../../post-call-audit-model";
import { buildPedagogicalAuditMessages, parsePedagogicalAudit, validateAuditTranscript, validateVerifiedLearnerTranscript } from "../../pedagogy-audit";
import { getScenario } from "../../scenarios";
import { getRuntimeConfig } from "../../runtime-config";

export const dynamic = "force-dynamic";

// This deliberately has more room than an interactive turn: it only starts
// after Finish and is allowed to reason carefully over the completed dialogue.
const AUDIT_TIMEOUT_MS = 45_000;

type AuditRequest = {
  scenarioId?: string;
  customPrompt?: unknown;
  transcript?: unknown;
  verifiedLearnerTranscript?: unknown;
};

type OpenRouterResponse = {
  choices?: Array<{
    message?: { content?: string | null };
  }>;
};

export async function POST(request: Request) {
  try {
    const access = await authorizeModelRequest(request, {
      bucket: "lesson-audit",
      maxRequests: 6,
      windowMs: 10 * 60 * 1000,
    });
    if (!access.ok) return access.response;

    const config = await getRuntimeConfig();
    const apiKey = config.OPENROUTER_API_KEY;
    if (!apiKey) {
      return Response.json({ error: "The post-call audit is not configured yet." }, { status: 503 });
    }

    const payload = await readJsonBody<AuditRequest>(request);
    const scenario = payload.scenarioId === CUSTOM_PRACTICE_ID
      ? createCustomPracticeScenario(payload.customPrompt)
      : payload.scenarioId ? getScenario(payload.scenarioId) : undefined;
    const transcript = validateAuditTranscript(payload.transcript);
    const verifiedLearnerTranscript = validateVerifiedLearnerTranscript(payload.verifiedLearnerTranscript);
    if (!scenario || !transcript) {
      return Response.json({ error: "A completed, valid transcript is required for the lesson audit." }, { status: 400 });
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), AUDIT_TIMEOUT_MS);
    let response: Response;
    try {
      response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: getPostCallAuditModel(config),
          messages: buildPedagogicalAuditMessages({ scenario, transcript, verifiedLearnerTranscript }),
          temperature: 0.2,
          max_tokens: 1_200,
          reasoning: { exclude: true },
          response_format: {
            type: "json_schema",
            json_schema: {
              name: "pedagogical_audit",
              strict: true,
              schema: {
                type: "object",
                properties: {
                  lessonWordsUnderstood: { type: "array", items: { type: "string" }, maxItems: 3 },
                  likelyMisconceptions: { type: "array", items: { type: "string" }, maxItems: 3 },
                  gentleNextPractice: { type: "array", items: { type: "string" }, maxItems: 3 },
                  reviewDue: { type: "array", items: { type: "string" }, maxItems: 3 },
                  confidence: { type: "number", minimum: 0, maximum: 1 },
                  conversationConfidence: { type: "number", minimum: 0, maximum: 1 },
                  missionProgress: { type: "string", enum: ["complete", "partial", "insufficient_evidence"] },
                },
                required: ["lessonWordsUnderstood", "likelyMisconceptions", "gentleNextPractice", "reviewDue", "confidence", "conversationConfidence", "missionProgress"],
                additionalProperties: false,
              },
            },
          },
        }),
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timeout);
    }

    if (!response.ok) {
      console.error("OpenRouter lesson audit failed.", { status: response.status });
      return Response.json({ error: "The post-call audit could not be completed." }, { status: 502 });
    }

    const body = await response.json() as OpenRouterResponse;
    const content = body.choices?.[0]?.message?.content;
    const audit = typeof content === "string" ? parsePedagogicalAudit(content) : null;
    if (!audit) {
      console.error("OpenRouter lesson audit returned an invalid structured response.");
      return Response.json({ error: "The post-call audit returned an invalid result." }, { status: 502 });
    }
    return Response.json({ audit }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof RequestBodyError) {
      return Response.json({ error: error.message }, { status: error.status });
    }
    console.error("Post-call lesson audit failed.", { message: error instanceof Error ? error.message : "unknown" });
    return Response.json({ error: "The post-call audit could not be completed." }, { status: 502 });
  }
}
