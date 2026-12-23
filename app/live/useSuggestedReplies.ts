"use client";

import { useEffect, useMemo, useState } from "react";
import type { Scenario } from "../scenarios";
import type { Dialect, TranscriptItem } from "../tutor";

export type ReplyPrompt = {
  arabic: string;
  transliteration: string;
  english: string;
};

type SuggestResponse = {
  replies?: ReplyPrompt[];
};

type ContextualReplies = {
  tutorTurnId: string;
  replies: ReplyPrompt[];
};

function samePrompt(left: ReplyPrompt, right: ReplyPrompt) {
  return left.arabic === right.arabic || left.english.toLowerCase() === right.english.toLowerCase();
}

function mergePrompts(preferred: ReplyPrompt[], fallback: ReplyPrompt[]) {
  const merged: ReplyPrompt[] = [];
  for (const prompt of [...preferred, ...fallback]) {
    if (!prompt.arabic.trim() || merged.some((item) => samePrompt(item, prompt))) {
      continue;
    }
    merged.push(prompt);
    if (merged.length === 3) {
      break;
    }
  }
  return merged;
}

export function useSuggestedReplies({
  scenario,
  dialect,
  transcript,
  enabled,
}: {
  scenario: Pick<Scenario, "id" | "phrases" | "customPrompt">;
  dialect: Dialect;
  transcript: TranscriptItem[];
  enabled: boolean;
}) {
  const fallback = useMemo(() => scenario.phrases.slice(0, 3), [scenario]);
  const [contextual, setContextual] = useState<ContextualReplies | null>(null);
  const suggestionRequest = useMemo(() => {
    const tutorIndex = transcript.findLastIndex((item) => item.role === "tutor" && item.isFinal && item.arabic.trim());
    if (tutorIndex < 0) {
      return null;
    }
    const tutorTurn = transcript[tutorIndex]!;
    const recentTurns = transcript
      .slice(0, tutorIndex + 1)
      .filter((item) => item.isFinal && item.arabic.trim())
      .slice(-6)
      .map((item) => ({ role: item.role, arabic: item.arabic }));
    return {
      tutorTurnId: tutorTurn.id,
      body: JSON.stringify({ arabic: tutorTurn.arabic, scenarioId: scenario.id, customPrompt: scenario.customPrompt, dialect, recentTurns }),
    };
  }, [dialect, scenario.customPrompt, scenario.id, transcript]);
  const tutorTurnId = suggestionRequest?.tutorTurnId ?? "";
  const requestBody = suggestionRequest?.body ?? "";

  useEffect(() => {
    if (!enabled || !tutorTurnId || !requestBody) {
      return;
    }

    const controller = new AbortController();

    void fetch("/api/suggest-replies", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: requestBody,
    })
      .then(async (response) => {
        const payload = (await response.json()) as SuggestResponse;
        if (!response.ok || !Array.isArray(payload.replies)) {
          return;
        }
        setContextual({
          tutorTurnId,
          replies: payload.replies.filter((reply) => reply.arabic?.trim() && reply.english?.trim()),
        });
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") {
          return;
        }
        setContextual({ tutorTurnId, replies: [] });
      });

    return () => controller.abort();
  }, [enabled, requestBody, tutorTurnId]);

  const preferred = enabled && tutorTurnId && contextual?.tutorTurnId === tutorTurnId ? contextual.replies : [];
  return mergePrompts(preferred, fallback);
}
