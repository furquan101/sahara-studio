import { GoogleGenAI, ThinkingLevel } from "@google/genai";
import { authorizeModelRequest, readJsonBody, requireShortText, RequestBodyError } from "../model-access";
import { getRuntimeConfig } from "../../runtime-config";

export const dynamic = "force-dynamic";

function parseGloss(raw: string, includeTransliteration: boolean) {
  const trimmed = raw.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  try {
    const parsed = JSON.parse(trimmed) as { transliteration?: unknown; english?: unknown };
    return {
      transliteration: includeTransliteration ? String(parsed.transliteration ?? "").trim() : "",
      english: String(parsed.english ?? "").trim(),
    };
  } catch {
    return { transliteration: "", english: "" };
  }
}

const englishGlossSchema = {
  type: "object",
  properties: {
    english: { type: "string" },
  },
  required: ["english"],
  additionalProperties: false,
};

const fullGlossSchema = {
  type: "object",
  properties: {
    transliteration: { type: "string" },
    english: { type: "string" },
  },
  required: ["transliteration", "english"],
  additionalProperties: false,
};

export async function POST(request: Request) {
  try {
    const access = await authorizeModelRequest(request, {
      bucket: "translate-turn",
      maxRequests: 60,
      windowMs: 60 * 1000,
    });
    if (!access.ok) return access.response;

    const apiKey = (await getRuntimeConfig()).GEMINI_API_KEY;
    if (!apiKey) {
      return Response.json(
        { error: "GEMINI_API_KEY is not set. Add it to .dev.vars for local development." },
        { status: 500 },
      );
    }

    const payload = await readJsonBody<{ arabic?: string; text?: string; includeTransliteration?: boolean }>(request);
    const arabic = requireShortText(payload.arabic ?? payload.text, "arabic", 4_000);
    const includeTransliteration = payload.includeTransliteration === true;

    const client = new GoogleGenAI({ apiKey });
    const response = await client.models.generateContent({
      model: "gemini-3.6-flash",
      config: {
        maxOutputTokens: includeTransliteration ? 120 : 48,
        thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
        responseMimeType: "application/json",
        responseJsonSchema: includeTransliteration ? fullGlossSchema : englishGlossSchema,
      },
      contents: includeTransliteration
        ? `Help a beginner read this spoken Levantine Arabic.

Return JSON only, with no markdown, in this exact shape:
{"transliteration":"","english":""}

Rules:
- transliteration: a readable Levantine romanization a beginner can say aloud (use ī, ē, ā, ō, ū, ʿ, ḥ where helpful). Keep punctuation light.
- english: a natural, concise English translation.
- If the input is already English, set transliteration to "" and english to the original text.

Text:
${arabic}`
        : `Translate this spoken Levantine Arabic into concise, natural English.

Return JSON only, with no markdown, in this exact shape:
{"english":""}

If the input is already English, return it unchanged.

Text:
${arabic}`,
    });

    return Response.json(parseGloss(response.text?.trim() ?? "", includeTransliteration));
  } catch (error) {
    if (error instanceof RequestBodyError) {
      return Response.json({ error: error.message }, { status: error.status });
    }
    const message = error instanceof Error ? error.message : "Could not translate that turn.";
    return Response.json({ error: message }, { status: 502 });
  }
}
