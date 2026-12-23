import { GoogleGenAI } from "@google/genai";
import { createCustomPracticeScenario, CUSTOM_PRACTICE_ID } from "../../custom-practice";
import { getScenario, type Scenario } from "../../scenarios";
import { authorizeModelRequest, RequestBodyError } from "../model-access";
import { getRuntimeConfig } from "../../runtime-config";
import { getLocalPreviewUser } from "../../local-preview";
import { claimFinalTranscriptPart } from "../../voice-credits";
import { gateFinalTranscriptPart } from "../../final-transcript-access";

export const dynamic = "force-dynamic";

const MAX_AUDIO_BYTES = 25 * 1024 * 1024;
const TRANSCRIPTION_MODEL = "gemini-3.5-transcribe";

function getScenarioVocabulary(scenario: Scenario) {
  const vocabulary = [
    scenario.title,
    scenario.tutorRole,
    scenario.mission,
    scenario.opening.arabic,
    scenario.opening.transliteration,
    ...scenario.phrases.flatMap((phrase) => [phrase.arabic, phrase.transliteration]),
  ];
  return [...new Set(vocabulary.map((entry) => entry.trim()).filter(Boolean))].slice(0, 120);
}

function responseError(message: string, status: number) {
  return Response.json({ error: message }, { status, headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  let uploadedFileName: string | undefined;
  let client: GoogleGenAI | undefined;
  try {
    const access = await authorizeModelRequest(request, {
      bucket: "final-transcript",
      // A long session is sent in several parts (FINAL_TRANSCRIPT_SEGMENT_BYTES).
      maxRequests: 24,
      windowMs: 10 * 60 * 1000,
    });
    if (!access.ok) return access.response;

    const contentType = request.headers.get("content-type") ?? "";
    if (!contentType.startsWith("multipart/form-data")) {
      throw new RequestBodyError("Audio must be sent as a form upload.", 415);
    }
    const declaredLength = Number(request.headers.get("content-length"));
    if (Number.isFinite(declaredLength) && declaredLength > MAX_AUDIO_BYTES + 256 * 1024) {
      throw new RequestBodyError("The recorded audio is too long to check in one go.", 413);
    }

    const formData = await request.formData();
    const audio = formData.get("audio");
    const scenarioId = formData.get("scenarioId");
    const customPrompt = formData.get("customPrompt");
    if (!audio || typeof audio === "string" || audio.type !== "audio/wav") {
      throw new RequestBodyError("A WAV recording is required.", 400);
    }
    if (!audio.size || audio.size > MAX_AUDIO_BYTES) {
      throw new RequestBodyError("The recorded audio is too long to check in one go.", 413);
    }
    // Only audio from a conversation the learner just had, up to its length,
    // so a free account cannot use this route as a transcription service.
    const sessionRejection = await gateFinalTranscriptPart({
      isLocalPreview: Boolean(getLocalPreviewUser(request)),
      sessionId: formData.get("sessionId"),
      bytes: audio.size,
      claim: (sessionId, bytes) => claimFinalTranscriptPart(request, sessionId, bytes),
    });
    if (sessionRejection) return sessionRejection;
    if (typeof scenarioId !== "string" || scenarioId.length > 120) {
      throw new RequestBodyError("A valid scenario is required.", 400);
    }
    if (typeof customPrompt === "string" && customPrompt.length > 4_000) {
      throw new RequestBodyError("The custom practice prompt is too long.", 413);
    }
    const scenario = scenarioId === CUSTOM_PRACTICE_ID
      ? createCustomPracticeScenario(customPrompt)
      : getScenario(scenarioId);
    if (!scenario) {
      throw new RequestBodyError("Unknown scenario.", 400);
    }

    const apiKey = (await getRuntimeConfig()).GEMINI_API_KEY;
    if (!apiKey) {
      return responseError("The transcript check is not configured yet.", 503);
    }

    client = new GoogleGenAI({ apiKey, httpOptions: { apiVersion: "v1beta" } });
    const uploaded = await client.files.upload({
      file: new Blob([await audio.arrayBuffer()], { type: "audio/wav" }),
      config: { mimeType: "audio/wav" },
    });
    uploadedFileName = uploaded.name;
    if (!uploaded.uri) {
      return responseError("The transcript check could not read the recording.", 502);
    }

    const interaction = await client.interactions.create({
      model: TRANSCRIPTION_MODEL,
      input: { type: "audio", uri: uploaded.uri, mime_type: "audio/wav" },
      generation_config: {
        transcription_config: {
          mode: "verbatim",
          language_codes: ["ar", "en-US"],
          custom_vocabulary: getScenarioVocabulary(scenario),
        },
      },
      store: false,
    });
    const transcript = interaction.output_text?.trim() ?? "";
    return Response.json({ transcript }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof RequestBodyError) {
      return responseError(error.message, error.status);
    }
    console.error("Final Gemini transcript failed.", { message: error instanceof Error ? error.message : "unknown" });
    return responseError("Could not check the final transcript. Your live transcript is still available.", 502);
  } finally {
    if (uploadedFileName && client) {
      await client.files.delete({ name: uploadedFileName }).catch(() => undefined);
    }
  }
}
