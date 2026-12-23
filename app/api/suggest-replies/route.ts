import { authorizeModelRequest, readJsonBody, requireShortText, RequestBodyError } from "../model-access";
import { createCustomPracticeScenario, CUSTOM_PRACTICE_ID } from "../../custom-practice";
import { getScenario } from "../../scenarios";
import { buildLearnerSuggestionGrounding, type Dialect } from "../../tutor";
import { getRuntimeConfig } from "../../runtime-config";

export const dynamic = "force-dynamic";

// Luna keeps on-screen phrase suggestions current without adding reasoning
// latency to the learner's live conversation.
const SUGGEST_REPLY_MODEL = "openai/gpt-5.6-luna";
const SUGGEST_REPLY_TIMEOUT_MS = 12_000;

type SuggestedReply = {
  arabic: string;
  transliteration: string;
  english: string;
};

type SuggestPayload = {
  arabic?: string;
  english?: string;
  scenarioId?: string;
  customPrompt?: unknown;
  dialect?: string;
  recentTurns?: { role?: string; arabic?: string; english?: string }[];
};

const suggestedRepliesSchema = {
  type: "object",
  properties: {
    replies: {
      type: "array",
      minItems: 3,
      maxItems: 3,
      items: {
        type: "object",
        properties: {
          arabic: { type: "string" },
          transliteration: { type: "string" },
          english: { type: "string" },
        },
        required: ["arabic", "transliteration", "english"],
        additionalProperties: false,
      },
    },
  },
  required: ["replies"],
  additionalProperties: false,
};

type OpenRouterResponse = {
  choices?: Array<{
    message?: { content?: string | null };
  }>;
};

async function getSuggestReplyModel() {
  const configured = (await getRuntimeConfig()).OPENROUTER_SUGGEST_REPLY_MODEL;
  return configured && /^[a-z0-9][a-z0-9._-]*\/[a-z0-9][a-z0-9._:-]*$/i.test(configured)
    ? configured
    : SUGGEST_REPLY_MODEL;
}

function parseReplies(raw: string): SuggestedReply[] {
  const trimmed = raw.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  try {
    const parsed = JSON.parse(trimmed) as { replies?: unknown };
    if (!Array.isArray(parsed.replies)) {
      return [];
    }
    const replies = parsed.replies.flatMap((item) => {
      if (!item || typeof item !== "object") {
        return [];
      }
      const reply = item as Record<string, unknown>;
      const arabic = String(reply.arabic ?? "").trim();
      const transliteration = String(reply.transliteration ?? "").trim();
      const english = String(reply.english ?? "").trim();
      if (!arabic || !english) {
        return [];
      }
      return [{ arabic, transliteration, english }];
    }).slice(0, 3);
    return replies.length === 3 ? replies : [];
  } catch {
    return [];
  }
}

export async function POST(request: Request) {
  try {
    const access = await authorizeModelRequest(request, {
      bucket: "suggest-replies",
      maxRequests: 30,
      windowMs: 60 * 1000,
    });
    if (!access.ok) return access.response;

    const apiKey = (await getRuntimeConfig()).OPENROUTER_API_KEY;
    if (!apiKey) {
      return Response.json(
        { error: "The quick-reply service is not configured yet." },
        { status: 500 },
      );
    }

    const payload = await readJsonBody<SuggestPayload>(request);
    const arabic = requireShortText(payload.arabic, "arabic", 2_000);
    const english = payload.english?.trim() ?? "";
    if (english.length > 1_200) throw new RequestBodyError("english is too long.", 413);

    const scenario = payload.scenarioId === CUSTOM_PRACTICE_ID
      ? createCustomPracticeScenario(payload.customPrompt)
      : payload.scenarioId ? getScenario(payload.scenarioId) : undefined;
    const dialect: Dialect = "Palestinian Levantine";
    const scenarioGrounding = buildLearnerSuggestionGrounding(scenario ?? undefined);
    const level = scenario?.level ?? "A1";
    const levelRule = {
      A1: "Use one short, high-frequency spoken idea. Keep every reply under about eight words where possible.",
      A2: "Use one short sentence, or two short connected ideas. A simple follow-up question is welcome.",
      B1: "Use a natural two-part response with a reason, preference or useful connector when it fits the conversation.",
    }[level];
    const phrases = (scenario?.phrases ?? [])
      .map((phrase) => `- ${phrase.arabic} (${phrase.transliteration}) — ${phrase.english}`)
      .join("\n");
    const recentTurns = (payload.recentTurns ?? [])
      .slice(-6)
      .map((turn) => {
        const role = turn.role === "learner" ? "Learner" : "Tutor";
        const gloss = turn.english?.trim() ? ` [${turn.english.trim()}]` : "";
        return `${role}: ${(turn.arabic ?? "").trim()}${gloss}`;
      })
      .filter((line) => !line.endsWith(":"))
      .join("\n");

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), SUGGEST_REPLY_TIMEOUT_MS);
    let response: Response;
    try {
      response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          // This is an on-screen helper, so it deliberately uses a fast,
          // non-reasoning text model rather than the live audio model.
          model: await getSuggestReplyModel(),
          reasoning_effort: "none",
          max_tokens: 380,
          response_format: {
            type: "json_schema",
            json_schema: {
              name: "suggested_replies",
              strict: true,
              schema: suggestedRepliesSchema,
            },
          },
          messages: [
            {
              role: "system",
              content: `Help a ${level} learner continue a live ${dialect} Arabic conversation.

Return exactly three short spoken replies the learner can say next, in Palestinian Levantine Arabic, not MSA. The first should be natural, the second simpler/safer, and the third a short follow-up question.

Rules:
- ${levelRule}
- Each reply is something the learner would actually say aloud in this scene.
- Stay in the scene. Do not include English inside the arabic field.
- The learner should not invent operational details that belong to the tutor's role. Only reuse a price, time, availability, route, stock detail, or booking status if the tutor has already stated it in the recent conversation.
- If the tutor has just closed the conversation, suggest only a short polite closing rather than a new question or topic.
- Use spoken Palestinian forms such as بدي, شو, وين, إيمتى, هلّق, بكرا, مبارح, بقدّيش and بندورة when they fit. Never substitute forms such as أريد, ماذا, أين, متى, الآن, غداً, أمس, كم ثمنه, عايز or دلوقتي.
- When the scene makes it natural, one reply may use a short social good wish such as الله يسعدك after a friendly request or يعطيك العافية after someone’s work or help. Do not force a blessing into every option or treat it as a replacement for لو سمحت, ممكن or شكراً.
- transliteration: readable Levantine romanization a beginner can say aloud (use ī, ē, ā, ō, ū, ʿ, ḥ where helpful).
- english: a concise natural English meaning.`,
            },
            {
              role: "user",
              content: `Scene: ${scenario?.title ?? "Everyday conversation"} — ${scenario?.mission ?? "Keep the chat going."}
Tutor role: ${scenario?.tutorRole ?? "A friendly local"}
Scene delivery: ${scenario?.voiceBrief ?? "Keep the exchange natural and practical."}
Scene safety and role context:
${scenarioGrounding}
Useful phrases the learner already has:
${phrases || "- Keep replies short and everyday."}

The tutor just said:
Arabic: ${arabic}
English: ${english || "(not provided)"}

Recent turns:
${recentTurns || "Tutor just opened the scene."}`,
            },
          ],
        }),
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timeout);
    }

    if (!response.ok) {
      console.error("OpenRouter quick replies failed.", { status: response.status });
      return Response.json({ error: "Could not create quick replies." }, { status: 502 });
    }

    const body = await response.json() as OpenRouterResponse;
    const replies = parseReplies(body.choices?.[0]?.message?.content ?? "");
    if (!replies.length) {
      return Response.json({ error: "Could not create quick replies." }, { status: 502 });
    }
    return Response.json({ replies }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof RequestBodyError) {
      return Response.json({ error: error.message }, { status: error.status });
    }
    const message = error instanceof Error ? error.message : "Could not suggest replies.";
    return Response.json({ error: message }, { status: 502 });
  }
}
