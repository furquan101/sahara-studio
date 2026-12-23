"use client";

// The live hook evolves frequently during voice work. In development, remount
// consumers after edits instead of preserving an incompatible hook-state layout.
/* @refresh reset */

import { useCallback, useEffect, useRef, useState } from "react";
import type { PracticeLevel } from "../scenarios";
import {
  createLiveSessionRequest,
  containsArabic,
  getLocalActivityEndDelayMs,
  type Dialect,
  type GeminiLiveConnectConfig,
  type LiveModelVariant,
  type LiveVadVariant,
  type TranscriptItem,
} from "../tutor";
import { createLiveLatencyTracker } from "./latency";
import { getE2ETutorReply } from "./e2e-conversations";
import { EchoGuard } from "./echo-guard";
import { MicCapture, PCM_INPUT_MIME, PcmPlayer, PcmSessionBuffer, prefetchAudioCaptureWorklet, rmsFromSamples } from "./pcm";
import { SessionRecording } from "./session-recording";
import { TUNER_ENABLED } from "./send-to-tuner";
import { captureError, track } from "../analytics";
import { findUnsafeLiveTutorSpeech } from "../live-safety-guard";

type LiveRealtimeInput = {
  audio?: { data: string; mimeType: string };
  text?: string;
  audioStreamEnd?: boolean;
  activityStart?: Record<string, never>;
  activityEnd?: Record<string, never>;
};

type LiveSession = {
  sendRealtimeInput: (params: LiveRealtimeInput) => void;
  close: () => void;
};

type BufferedRealtimeInput = {
  index: number;
  params: LiveRealtimeInput;
};

export type LiveStatus = "idle" | "connecting" | "live" | "listening" | "speaking" | "paused" | "error";

/**
 * Why a conversation ended on its own. "out_of_minutes" means the learner's
 * monthly balance is spent (say when it renews); "session_limit" means this one
 * conversation hit its maximum length but minutes remain.
 */
export type LiveEndReason = "out_of_minutes" | "session_limit";

type StartArgs = {
  scenarioId: string;
  dialect: Dialect;
  level: PracticeLevel;
  customPrompt?: string;
};

type LiveSessionResponse = {
  token?: string;
  sessionId?: string | null;
  grantedSeconds?: number;
  remainingCredits?: number | null;
  code?: string;
  model?: string;
  modelVariant?: LiveModelVariant;
  vadVariant?: LiveVadVariant;
  config?: GeminiLiveConnectConfig;
  error?: string;
};

type ReadyLiveSessionResponse = LiveSessionResponse & {
  token: string;
  model: string;
  config: GeminiLiveConnectConfig;
};

// A learner often needs a quiet moment to formulate an answer. Keep this
// local timeout consistent across all Gemini sessions.
const INACTIVITY_TIMEOUT_MS = 120_000;
const PLAYBACK_IDLE_RECHECK_MS = 500;
const VOLUME_UPDATE_INTERVAL_MS = 50;
const VOLUME_CHANGE_EPSILON = 0.01;
const TRANSLATION_TIMEOUT_MS = 7_500;
const MAX_BUFFERED_REALTIME_INPUTS = 750;
const SESSION_SETUP_TIMEOUT_MS = 10_000;
// Gemini Live treats the microphone's activityStart as the beginning of a
// learner turn. Keep that turn closed while the opening prompt is awaiting a
// reply, otherwise room noise can race the greeting and leave it queued.
const OPENING_GREETING_INPUT_FALLBACK_MS = 8_000;
const E2E_OPENING_GREETING_DELAY_MS = 80;
const E2E_OPENING_SPEECH_DURATION_MS = 1_800;

// Local E2E sessions deliberately avoid Gemini, but an
// explicitly audio-labelled visual test should still be audible on a real
// browser. These bundled clips keep that route offline and deterministic.
const E2E_TUTOR_PREVIEW_AUDIO: Partial<Record<string, string>> = {
  market: "/audio/voice-previews/market.mp3",
  pharmacy: "/audio/voice-previews/pharmacy.mp3",
  "restaurant-table": "/audio/voice-previews/restaurant-table.mp3",
  family: "/audio/voice-previews/family.mp3",
  taxi: "/audio/voice-previews/taxi.mp3",
  cafe: "/audio/voice-previews/cafe.mp3",
};

class OutOfMinutesError extends Error {}

const LIVE_SESSION_FINISH_PATH = "/api/live-session/finish";
const LIVE_SESSION_HEARTBEAT_PATH = "/api/live-session/heartbeat";
// Check in well inside the server's two-minute abandoned-session window.
const LIVE_SESSION_HEARTBEAT_MS = 30_000;
/** Fired once the server has charged a finished session, so the meter can refresh. */
export const LIVE_SESSION_SETTLED_EVENT = "sahra:live-session-settled";

/**
 * Tells the server the conversation is over so it charges the time used and
 * refunds the rest. keepalive lets the request outlive a closing page.
 */
function settleLiveSession(sessionId: string) {
  void fetch(LIVE_SESSION_FINISH_PATH, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sessionId }),
    keepalive: true,
  }).then(() => window.dispatchEvent(new Event(LIVE_SESSION_SETTLED_EVENT))).catch(() => undefined);
}

function sendLiveSessionHeartbeat(sessionId: string) {
  void fetch(LIVE_SESSION_HEARTBEAT_PATH, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sessionId }),
  }).catch(() => undefined);
}

let geminiSdkPromise: Promise<typeof import("@google/genai/web")> | null = null;

function loadGeminiLiveSdk() {
  geminiSdkPromise ??= import("@google/genai/web");
  return geminiSdkPromise;
}

function requestLiveSession({ scenarioId, dialect, level, customPrompt }: StartArgs): Promise<ReadyLiveSessionResponse> {
  const request = createLiveSessionRequest({ provider: "gemini", scenarioId, dialect, level, systemInstruction: "" });
  return fetch(request.path, {
    method: request.method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ scenarioId, dialect, level, customPrompt }),
  }).then(async (response) => {
    const payload = (await response.json()) as LiveSessionResponse;
    if (response.status === 402 && payload.code === "out_of_minutes") {
      throw new OutOfMinutesError(payload.error || "You’re out of voice minutes.");
    }
    if (!response.ok || !payload.token || !payload.model || !payload.config) {
      throw new Error(payload.error || "Could not start a live session.");
    }
    return { ...payload, token: payload.token, model: payload.model, config: payload.config };
  });
}

// Warm only browser-owned, cacheable resources while a scenario preview is
// open. Creating a live token here would spend the same user quota as pressing
// Start, so browsing scenarios could incorrectly trigger a 429 before the
// learner has started a conversation.
export function prewarmGeminiLiveRuntime() {
  if (isLocalE2ETestMode()) return;
  void loadGeminiLiveSdk();
  void prefetchAudioCaptureWorklet().catch(() => undefined);
}

export function isLocalE2ETestMode() {
  if (typeof window === "undefined") {
    return false;
  }

  const isLocalHost = ["localhost", "127.0.0.1", "::1"].includes(window.location.hostname);
  return isLocalHost && new URLSearchParams(window.location.search).get("e2e") === "1";
}

function isLocalE2ESpeakingMode() {
  return isLocalE2ETestMode() && new URLSearchParams(window.location.search).get("e2eInput") === "speaking";
}

// How long a simulated tutor line "speaks" in test mode. Recordings pass
// ?e2eSpeechMs= to match how long the scripted Arabic lines take to say.
function getE2ESpeechDurationMs() {
  const requested = Number(new URLSearchParams(window.location.search).get("e2eSpeechMs"));
  return Number.isFinite(requested) && requested > 0 ? requested : E2E_OPENING_SPEECH_DURATION_MS;
}

function isLocalE2ETutorSpeakingMode() {
  return isLocalE2ETestMode() && new URLSearchParams(window.location.search).get("e2eOutput") === "speaking";
}

function nextTurnId() {
  return `turn-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

const WORD_CHARACTER = /[\p{L}\p{N}\p{M}]/u;
const SENTENCE_PUNCTUATION = /[.,!?:;،؛؟]/u;

export function mergeSpeech(existing: string, incoming: string) {
  // A leading space means Gemini sent this chunk as the start of a new word.
  const startsNewWord = /^\s/.test(incoming);
  const next = incoming.trimStart();
  if (!next) {
    return existing;
  }
  if (!existing) {
    return next.trim();
  }
  if (next.startsWith(existing)) {
    return next;
  }
  if (existing.startsWith(next) || existing.endsWith(next)) {
    return existing;
  }

  // Live transcription chunks may overlap by a word or arrive with the space
  // between words omitted. Join the longest overlap of whole words only: a
  // shared letter such as the ك in "بدك" + "كيلو" is not a repeat.
  const maxOverlap = Math.min(existing.length, next.length);
  for (let length = maxOverlap; length > 0; length -= 1) {
    const overlap = next.slice(0, length);
    const startsAtWord = !WORD_CHARACTER.test(existing.at(-length - 1) ?? "");
    const endsAtWord = !WORD_CHARACTER.test(next.at(length) ?? "");
    if (startsAtWord && endsAtWord && existing.endsWith(overlap)) {
      return `${existing}${next.slice(length)}`;
    }
  }

  const previousCharacter = existing.at(-1) ?? "";
  const nextCharacter = next.at(0) ?? "";
  const needsSpace = WORD_CHARACTER.test(nextCharacter) && (
    startsNewWord || WORD_CHARACTER.test(previousCharacter) || SENTENCE_PUNCTUATION.test(previousCharacter)
  );
  return `${existing}${needsSpace ? " " : ""}${next}`;
}

function durationToMilliseconds(value?: string) {
  const seconds = Number.parseFloat(value?.replace(/s$/, "") ?? "");
  return Number.isFinite(seconds) ? Math.max(0, Math.round(seconds * 1000)) : 0;
}

function appendTranscript(items: TranscriptItem[], role: TranscriptItem["role"], text: string): TranscriptItem[] {
  const chunk = text.trimStart();
  if (!chunk) {
    return items;
  }

  const last = items.at(-1);
  if (last && last.role === role && !last.isFinal) {
    return [...items.slice(0, -1), { ...last, arabic: mergeSpeech(last.arabic, text) }];
  }

  return [...items, { id: nextTurnId(), role, arabic: chunk.trim(), transliteration: "", english: "", isFinal: false }];
}

export function replaceUnfinalTranscript(items: TranscriptItem[], role: TranscriptItem["role"], text: string): TranscriptItem[] {
  const canonical = text.trim();
  if (!canonical) {
    return items;
  }

  const last = items.at(-1);
  if (last?.role === role && !last.isFinal) {
    return [...items.slice(0, -1), { ...last, arabic: canonical }];
  }

  return appendTranscript(items, role, canonical);
}

function finalizeRole(items: TranscriptItem[], role?: TranscriptItem["role"]): TranscriptItem[] {
  return items.map((item) => {
    if (item.isFinal) {
      return item;
    }
    if (role && item.role !== role) {
      return item;
    }
    return { ...item, isFinal: true, arabic: item.arabic.trim() };
  });
}

async function translateTurn(id: string, arabic: string, includeTransliteration: boolean) {
  if (!containsArabic(arabic)) {
    return null;
  }

  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), TRANSLATION_TIMEOUT_MS);
  try {
    const response = await fetch("/api/translate-turn", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ arabic, includeTransliteration }),
      signal: controller.signal,
    });
    if (!response.ok) {
      return null;
    }
    const payload = (await response.json()) as { english?: string; transliteration?: string };
    const english = payload.english?.trim() ?? "";
    const transliteration = payload.transliteration?.trim() ?? "";
    if (!english && !transliteration) {
      return null;
    }
    return { id, english, transliteration };
  } finally {
    window.clearTimeout(timeout);
  }
}

export function useGeminiLiveTutor() {
  const [status, setStatus] = useState<LiveStatus>("idle");
  const [endReason, setEndReason] = useState<LiveEndReason | null>(null);
  // The billed reservation behind the current conversation, settled on every
  // way out so unused minutes go back to the learner.
  const liveSessionIdRef = useRef<string | null>(null);
  const heartbeatIntervalRef = useRef<number | null>(null);
  const sessionLimitTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [transcript, setTranscript] = useState<TranscriptItem[]>([]);
  const [isMuted, setMutedState] = useState(false);
  const [isPaused, setPausedState] = useState(false);
  const [inputVolume, setInputVolume] = useState(0);
  const [outputVolume, setOutputVolume] = useState(0);

  const sessionRef = useRef<LiveSession | null>(null);
  const captureRef = useRef<MicCapture | null>(null);
  const playerRef = useRef<PcmPlayer | null>(null);
  const phrasePlaybackRef = useRef<HTMLAudioElement | null>(null);
  const phrasePlaybackUrlRef = useRef<string | null>(null);
  const phraseOutputVolumeRef = useRef(0);
  const streamRef = useRef<MediaStream | null>(null);
  const captureContextRef = useRef<AudioContext | null>(null);
  const playbackContextRef = useRef<AudioContext | null>(null);
  const learnerAudioRef = useRef(new PcmSessionBuffer());
  // The live session the recorded audio belongs to. Unlike liveSessionIdRef
  // it outlives teardown, because the final transcript is sent after it.
  const learnerAudioSessionIdRef = useRef<string | null>(null);
  const recordingRef = useRef<SessionRecording | null>(null);
  const mutedRef = useRef(false);
  const pausedRef = useRef(false);
  const generationRef = useRef(0);
  const translatingRef = useRef(new Set<string>());
  const transliterationEnabledRef = useRef(false);
  const volumeRafRef = useRef(0);
  const volumeLastUpdateRef = useRef(0);
  const lastInputVolumeRef = useRef(0);
  const lastOutputVolumeRef = useRef(0);
  const inactivityTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const resumeTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const activityEndTimeoutRef = useRef<number | null>(null);
  const openingGreetingFallbackRef = useRef<number | null>(null);
  const openingGreetingPendingRef = useRef(false);
  const e2eOpeningGreetingTimeoutRef = useRef<number | null>(null);
  const localActivityOpenRef = useRef(false);
  const sendRealtimeInputRef = useRef<((params: LiveRealtimeInput) => void) | null>(null);
  const sendTextTurnRef = useRef<((text: string) => void) | null>(null);
  const e2eScenarioIdRef = useRef("");
  const e2eTutorTurnRef = useRef(0);

  const stopPhrasePlayback = useCallback(() => {
    const audio = phrasePlaybackRef.current;
    phrasePlaybackRef.current = null;
    if (audio) {
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
    }
    if (phrasePlaybackUrlRef.current) {
      URL.revokeObjectURL(phrasePlaybackUrlRef.current);
      phrasePlaybackUrlRef.current = null;
    }
    phraseOutputVolumeRef.current = 0;
  }, []);

  const sendRealtimeInput = useCallback((params: LiveRealtimeInput) => {
    sendRealtimeInputRef.current?.(params);
  }, []);

  const sendTextTurn = useCallback((text: string) => {
    sendTextTurnRef.current?.(text);
  }, []);

  const clearInactivityTimeout = useCallback(() => {
    if (inactivityTimeoutRef.current !== null) {
      clearTimeout(inactivityTimeoutRef.current);
      inactivityTimeoutRef.current = null;
    }
  }, []);

  const clearResumeTimeout = useCallback(() => {
    if (resumeTimeoutRef.current !== null) {
      clearTimeout(resumeTimeoutRef.current);
      resumeTimeoutRef.current = null;
    }
  }, []);

  const clearActivityEndTimeout = useCallback(() => {
    if (activityEndTimeoutRef.current !== null) {
      clearTimeout(activityEndTimeoutRef.current);
      activityEndTimeoutRef.current = null;
    }
  }, []);

  const releaseOpeningGreetingInput = useCallback(() => {
    openingGreetingPendingRef.current = false;
    if (openingGreetingFallbackRef.current !== null) {
      clearTimeout(openingGreetingFallbackRef.current);
      openingGreetingFallbackRef.current = null;
    }
  }, []);

  const clearE2EOpeningGreetingTimeout = useCallback(() => {
    if (e2eOpeningGreetingTimeoutRef.current !== null) {
      window.clearTimeout(e2eOpeningGreetingTimeoutRef.current);
      e2eOpeningGreetingTimeoutRef.current = null;
    }
  }, []);

  const endLocalActivity = useCallback(() => {
    clearActivityEndTimeout();
    if (!localActivityOpenRef.current) {
      return;
    }
    localActivityOpenRef.current = false;
    sendRealtimeInput({ activityEnd: {} });
  }, [clearActivityEndTimeout, sendRealtimeInput]);

  const stopVolumeLoop = useCallback(() => {
    cancelAnimationFrame(volumeRafRef.current);
    volumeRafRef.current = 0;
    volumeLastUpdateRef.current = 0;
    lastInputVolumeRef.current = 0;
    lastOutputVolumeRef.current = 0;
    setInputVolume(0);
    setOutputVolume(0);
  }, []);

  const startVolumeLoop = useCallback(() => {
    if (volumeRafRef.current || (!captureRef.current && !playerRef.current)) {
      return;
    }

    const tick = (timestamp: number) => {
      if (timestamp - volumeLastUpdateRef.current >= VOLUME_UPDATE_INTERVAL_MS) {
        volumeLastUpdateRef.current = timestamp;
        const inputVolume = captureRef.current?.volume ?? 0;
        const outputVolume = Math.max(playerRef.current?.volume ?? 0, phraseOutputVolumeRef.current);

        if (Math.abs(inputVolume - lastInputVolumeRef.current) >= VOLUME_CHANGE_EPSILON) {
          lastInputVolumeRef.current = inputVolume;
          setInputVolume(inputVolume);
        }
        if (Math.abs(outputVolume - lastOutputVolumeRef.current) >= VOLUME_CHANGE_EPSILON) {
          lastOutputVolumeRef.current = outputVolume;
          setOutputVolume(outputVolume);
        }
      }
      volumeRafRef.current = requestAnimationFrame(tick);
    };
    volumeRafRef.current = requestAnimationFrame(tick);
  }, []);

  const pauseForInactivity = useCallback(() => {
    clearInactivityTimeout();
    if (!sendRealtimeInputRef.current || pausedRef.current) {
      return;
    }
    pausedRef.current = true;
    setPausedState(true);
    stopVolumeLoop();
    playerRef.current?.interrupt();
    stopPhrasePlayback();
    try {
      endLocalActivity();
      sendRealtimeInput({ audioStreamEnd: true });
    } catch {
      // Session already closed.
    }
    setStatus("paused");
  }, [clearInactivityTimeout, endLocalActivity, sendRealtimeInput, stopPhrasePlayback, stopVolumeLoop]);

  const scheduleInactivityPause = useCallback((delayMs: number) => {
    clearInactivityTimeout();
    if (!sessionRef.current || pausedRef.current) {
      return;
    }
    function checkForInactivity() {
      if (playerRef.current?.isPlaying || (phrasePlaybackRef.current && !phrasePlaybackRef.current.paused)) {
        inactivityTimeoutRef.current = setTimeout(checkForInactivity, PLAYBACK_IDLE_RECHECK_MS);
        return;
      }
      pauseForInactivity();
    }
    inactivityTimeoutRef.current = setTimeout(checkForInactivity, delayMs);
  }, [clearInactivityTimeout, pauseForInactivity]);

  const resetInactivityTimeout = useCallback(() => {
    scheduleInactivityPause(INACTIVITY_TIMEOUT_MS);
  }, [scheduleInactivityPause]);

  const playE2ETutorPreviewAudio = useCallback((scenarioId: string) => {
    if (!isLocalE2ETutorSpeakingMode() || pausedRef.current) return;

    stopPhrasePlayback();
    const audio = new Audio(E2E_TUTOR_PREVIEW_AUDIO[scenarioId] ?? E2E_TUTOR_PREVIEW_AUDIO.market);
    audio.preload = "auto";
    phrasePlaybackRef.current = audio;

    const clearPlayback = () => {
      if (phrasePlaybackRef.current !== audio) return;
      phrasePlaybackRef.current = null;
    };
    audio.addEventListener("ended", clearPlayback, { once: true });
    audio.addEventListener("error", clearPlayback, { once: true });
    void audio.play().catch(clearPlayback);
  }, [stopPhrasePlayback]);

  const teardown = useCallback(() => {
    if (sessionLimitTimeoutRef.current) {
      clearTimeout(sessionLimitTimeoutRef.current);
      sessionLimitTimeoutRef.current = null;
    }
    if (heartbeatIntervalRef.current !== null) {
      window.clearInterval(heartbeatIntervalRef.current);
      heartbeatIntervalRef.current = null;
    }
    if (liveSessionIdRef.current) {
      settleLiveSession(liveSessionIdRef.current);
      liveSessionIdRef.current = null;
    }
    clearInactivityTimeout();
    clearResumeTimeout();
    clearActivityEndTimeout();
    clearE2EOpeningGreetingTimeout();
    releaseOpeningGreetingInput();
    stopVolumeLoop();
    try {
      sessionRef.current?.close();
    } catch {
      // Already closed.
    }
    sessionRef.current = null;
    sendRealtimeInputRef.current = null;
    sendTextTurnRef.current = null;
    captureRef.current?.stop();
    captureRef.current = null;
    playerRef.current?.interrupt();
    playerRef.current = null;
    stopPhrasePlayback();
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    void captureContextRef.current?.close();
    void playbackContextRef.current?.close();
    captureContextRef.current = null;
    playbackContextRef.current = null;
    mutedRef.current = false;
    pausedRef.current = false;
    localActivityOpenRef.current = false;
  }, [clearActivityEndTimeout, clearE2EOpeningGreetingTimeout, clearInactivityTimeout, clearResumeTimeout, releaseOpeningGreetingInput, stopPhrasePlayback, stopVolumeLoop]);

  // For analytics only: which conversation is running and since when.
  const analyticsSessionRef = useRef<{ scenarioId: string; startedAt: number } | null>(null);
  const trackLiveSessionEnd = useCallback((reason: string) => {
    const session = analyticsSessionRef.current;
    if (!session) return;
    analyticsSessionRef.current = null;
    track("live_session_ended", {
      reason,
      scenario_id: session.scenarioId,
      duration_seconds: Math.round((Date.now() - session.startedAt) / 1000),
    });
  }, []);

  const failLiveSession = useCallback((message: string) => {
    const scenarioId = analyticsSessionRef.current?.scenarioId ?? e2eScenarioIdRef.current;
    track("live_session_failed", { message, scenario_id: scenarioId });
    captureError(new Error(`Live session failed: ${message}`), { scenario_id: scenarioId });
    trackLiveSessionEnd("failed");
    // Invalidate callbacks before closing the socket: close/error events from this
    // expected cleanup must not revive the connection state or schedule new work.
    generationRef.current += 1;
    teardown();
    setMutedState(false);
    setPausedState(false);
    setError(message);
    setStatus("error");
  }, [teardown, trackLiveSessionEnd]);

  const requestTranslation = useCallback((item: TranscriptItem, includeTransliteration = transliterationEnabledRef.current) => {
    if (!item.isFinal || !item.arabic || translatingRef.current.has(item.id)) {
      return;
    }
    if (item.english && (!includeTransliteration || item.transliteration)) {
      return;
    }
    translatingRef.current.add(item.id);
    setTranscript((items) => items.map((entry) => entry.id === item.id ? { ...entry, translationState: "pending" } : entry));
    void translateTurn(item.id, item.arabic, includeTransliteration)
      .then((result) => {
        if (!result) {
          setTranscript((items) => items.map((entry) => entry.id === item.id ? { ...entry, translationState: "failed" } : entry));
          return;
        }
        setTranscript((items) =>
          items.map((entry) =>
            entry.id === result.id
              ? {
                  ...entry,
                  english: entry.english || result.english,
                  transliteration: entry.transliteration || result.transliteration,
                  translationState: "complete",
                }
              : entry,
          ),
        );
      })
      .catch(() => {
        setTranscript((items) => items.map((entry) => entry.id === item.id ? { ...entry, translationState: "failed" } : entry));
      })
      .finally(() => {
        translatingRef.current.delete(item.id);
      });
  }, []);

  const retryTranslation = useCallback((id: string) => {
    const item = transcript.find((entry) => entry.id === id);
    if (item) {
      requestTranslation(item);
    }
  }, [requestTranslation, transcript]);

  const setTransliterationEnabled = useCallback((enabled: boolean) => {
    transliterationEnabledRef.current = enabled;
    if (enabled) {
      transcript.filter((item) => item.isFinal && item.arabic && !item.transliteration).forEach((item) => {
        requestTranslation(item, true);
      });
    }
  }, [requestTranslation, transcript]);

  const finalizeAndTranslate = useCallback((role?: TranscriptItem["role"]) => {
    setTranscript((items) => {
      const next = finalizeRole(items, role);
      next.filter((item) => item.isFinal).forEach((entry) => requestTranslation(entry));
      return next;
    });
  }, [requestTranslation]);

  const stop = useCallback(() => {
    trackLiveSessionEnd("stopped");
    generationRef.current += 1;
    teardown();
    setMutedState(false);
    setPausedState(false);
    setStatus("idle");
    setError(null);
  }, [teardown, trackLiveSessionEnd]);

  const takeFinalLearnerAudio = useCallback(() => {
    const sessionId = learnerAudioSessionIdRef.current;
    learnerAudioSessionIdRef.current = null;
    return { segments: learnerAudioRef.current.takeWavBlobs(), sessionId };
  }, []);
  const takeSessionRecording = useCallback(() => {
    const recording = recordingRef.current;
    recordingRef.current = null;
    return recording?.finish() ?? null;
  }, []);

  const start = useCallback(async ({ scenarioId, dialect, level, customPrompt }: StartArgs) => {
    const generation = generationRef.current + 1;
    generationRef.current = generation;
    teardown();
    learnerAudioRef.current.clear();
    learnerAudioSessionIdRef.current = null;
    recordingRef.current = TUNER_ENABLED && !isLocalE2ETestMode() ? new SessionRecording() : null;
    const latency = createLiveLatencyTracker();
    setTranscript([]);
    setError(null);
    setEndReason(null);
    setMutedState(false);
    setPausedState(false);
    mutedRef.current = false;
    pausedRef.current = false;
    openingGreetingPendingRef.current = true;
    e2eScenarioIdRef.current = scenarioId;
    e2eTutorTurnRef.current = 0;
    setStatus("connecting");
    trackLiveSessionEnd("restarted");
    analyticsSessionRef.current = { scenarioId, startedAt: Date.now() };
    track("live_session_started", { scenario_id: scenarioId, level, dialect, custom_scene: Boolean(customPrompt) });

    if (isLocalE2ETestMode()) {
      sessionRef.current = {
        sendRealtimeInput: () => undefined,
        close: () => undefined,
      };
      sendRealtimeInputRef.current = () => undefined;
      sendTextTurnRef.current = () => undefined;
      setInputVolume(isLocalE2ESpeakingMode() ? 0.2 : 0);
      setStatus("live");
      resetInactivityTimeout();
      const openingReply = getE2ETutorReply(scenarioId, e2eTutorTurnRef.current);
      e2eTutorTurnRef.current += 1;
      const shouldSimulateTutorSpeech = isLocalE2ETutorSpeakingMode();
      playE2ETutorPreviewAudio(scenarioId);
      setOutputVolume(shouldSimulateTutorSpeech ? 0.2 : 0);
      e2eOpeningGreetingTimeoutRef.current = window.setTimeout(() => {
        e2eOpeningGreetingTimeoutRef.current = null;
        if (generationRef.current !== generation || pausedRef.current) return;
        setTranscript((items) => [
          ...finalizeRole(items),
          {
            id: nextTurnId(),
            role: "tutor",
            arabic: openingReply.arabic,
            transliteration: "",
            english: openingReply.english,
            isFinal: true,
            translationState: "complete",
          },
        ]);
        releaseOpeningGreetingInput();
        resetInactivityTimeout();
        if (shouldSimulateTutorSpeech) {
          e2eOpeningGreetingTimeoutRef.current = window.setTimeout(() => {
            e2eOpeningGreetingTimeoutRef.current = null;
            if (generationRef.current === generation) {
              setOutputVolume(0);
            }
          }, getE2ESpeechDurationMs());
        }
      }, E2E_OPENING_GREETING_DELAY_MS);
      return;
    }

    try {
      const sessionArgs = { scenarioId, dialect, level, customPrompt };
      const microphonePromise = navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      }).then((stream) => {
        latency.mark("microphone-ready");
        latency.report("startup_microphone_ms", "start", "microphone-ready");
        if (generationRef.current !== generation) {
          stream.getTracks().forEach((track) => track.stop());
          throw new Error("Live practice was stopped.");
        }
        streamRef.current = stream;
        return stream;
      });
      const sessionRequestPromise = requestLiveSession(sessionArgs).then((payload) => {
        latency.mark("token-ready");
        latency.report("startup_token_ms", "start", "token-ready");
        return payload;
      });
      const sdkPromise = loadGeminiLiveSdk().then((sdk) => {
        latency.mark("sdk-ready");
        latency.report("startup_sdk_ms", "start", "sdk-ready");
        return sdk;
      });
      const [stream, payload, { GoogleGenAI, Modality }] = await Promise.all([
        microphonePromise,
        sessionRequestPromise,
        sdkPromise,
      ]);
      if (generationRef.current !== generation) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      liveSessionIdRef.current = payload.sessionId ?? null;
      learnerAudioSessionIdRef.current = payload.sessionId ?? null;
      if (heartbeatIntervalRef.current !== null) window.clearInterval(heartbeatIntervalRef.current);
      heartbeatIntervalRef.current = payload.sessionId
        ? window.setInterval(() => {
          if (liveSessionIdRef.current) sendLiveSessionHeartbeat(liveSessionIdRef.current);
        }, LIVE_SESSION_HEARTBEAT_MS)
        : null;
      // The token expires with the minutes reserved for it, so end the
      // conversation ourselves a moment before Gemini would cut it off.
      if (payload.grantedSeconds && payload.grantedSeconds > 0) {
        const outOfMinutes = (payload.remainingCredits ?? 1) <= 0;
        sessionLimitTimeoutRef.current = setTimeout(() => {
          sessionLimitTimeoutRef.current = null;
          if (generationRef.current !== generation) return;
          generationRef.current += 1;
          teardown();
          setMutedState(false);
          setPausedState(false);
          setStatus("idle");
          trackLiveSessionEnd(outOfMinutes ? "out_of_minutes" : "session_limit");
          setEndReason(outOfMinutes ? "out_of_minutes" : "session_limit");
        }, payload.grantedSeconds * 1000);
      }
      latency.setVariants(payload.modelVariant ?? "gemini-3.8", payload.vadVariant ?? "baseline");
      const activityEndDelayMs = getLocalActivityEndDelayMs(payload.vadVariant ?? "baseline");

      const captureContext = new AudioContext();
      const playbackContext = new AudioContext({ sampleRate: 24000 });
      captureContextRef.current = captureContext;
      playbackContextRef.current = playbackContext;
      if (captureContext.state === "suspended") {
        await captureContext.resume();
      }
      if (playbackContext.state === "suspended") {
        await playbackContext.resume();
      }

      const player = new PcmPlayer(playbackContext);
      const ai = new GoogleGenAI({
        apiKey: payload.token,
        httpOptions: { apiVersion: "v1alpha" },
      });

      let connectionAttempt = 0;
      let reconnecting = false;
      let resumptionHandle: string | null = null;
      let lastConsumedClientMessageIndex = -1;
      let nextClientMessageIndex = 0;
      let bufferedRealtimeInputs: BufferedRealtimeInput[] = [];
      let activeSession: LiveSession | null = null;
      let awaitingTutorAudio = false;
      let openingAudioReported = false;
      // The tutor's speech so far this turn, checked against the scene's
      // safety rules. Once a turn is blocked, the rest of it is dropped.
      let tutorTurnText = "";
      let tutorTurnBlocked = false;
      let resumeSession: (() => Promise<void>) | null = null;

      const replayBufferedRealtimeInputs = (session: LiveSession) => {
        for (const entry of bufferedRealtimeInputs) {
          session.sendRealtimeInput(entry.params);
        }
      };

      const resumeOrFail = (message: string) => {
        if (resumptionHandle && resumeSession) {
          void resumeSession();
          return;
        }
        failLiveSession(message);
      };

      sendRealtimeInputRef.current = (params) => {
        const entry = { index: nextClientMessageIndex, params };
        nextClientMessageIndex += 1;
        if (resumptionHandle) {
          bufferedRealtimeInputs.push(entry);
          if (bufferedRealtimeInputs.length > MAX_BUFFERED_REALTIME_INPUTS) {
            bufferedRealtimeInputs.splice(0, bufferedRealtimeInputs.length - MAX_BUFFERED_REALTIME_INPUTS);
          }
        }
        if (!activeSession) {
          return;
        }
        try {
          activeSession.sendRealtimeInput(params);
        } catch {
          resumeOrFail("The live tutor connection was lost.");
        }
      };

      const connectSession = async (handle?: string) => {
        const attempt = ++connectionAttempt;
        let resolveSetup: (() => void) | null = null;
        let rejectSetup: ((error: Error) => void) | null = null;
        const setupReady = new Promise<void>((resolve, reject) => {
          resolveSetup = resolve;
          rejectSetup = reject;
        });
        const session = await ai.live.connect({
          model: payload.model,
          config: {
            ...payload.config,
            responseModalities: [Modality.AUDIO],
            sessionResumption: {
              ...payload.config.sessionResumption,
              ...(handle ? { handle } : {}),
            },
          },
          callbacks: {
            onopen() {
              if (generationRef.current !== generation || connectionAttempt !== attempt) {
                return;
              }
              latency.mark("socket-open");
              latency.report("startup_socket_ms", "start", "socket-open");
              setStatus(pausedRef.current ? "paused" : "live");
            },
            onmessage(message) {
              if (generationRef.current !== generation || connectionAttempt !== attempt) {
                return;
              }

              // `live.connect()` resolves when the socket is open, not when
              // Gemini has accepted the setup payload. Sending the greeting
              // before this acknowledgement can leave the turn unprocessed.
              if (message.setupComplete) {
                resolveSetup?.();
                return;
              }

              const resumption = message.sessionResumptionUpdate;
              if (resumption?.resumable && resumption.newHandle) {
                resumptionHandle = resumption.newHandle;
                const consumedIndex = Number.parseInt(resumption.lastConsumedClientMessageIndex ?? "", 10);
                if (Number.isInteger(consumedIndex) && consumedIndex >= lastConsumedClientMessageIndex) {
                  lastConsumedClientMessageIndex = consumedIndex;
                  bufferedRealtimeInputs = bufferedRealtimeInputs.filter((entry) => entry.index > consumedIndex);
                }
              }
              if (message.goAway && resumptionHandle && resumeSession) {
                clearResumeTimeout();
                const reconnectIn = Math.max(0, durationToMilliseconds(message.goAway.timeLeft) - 750);
                resumeTimeoutRef.current = setTimeout(() => void resumeSession?.(), reconnectIn);
              }

              const content = message.serverContent;
              if (content?.interrupted) {
                // This session is configured with NO_INTERRUPTION. Preserve
                // already-buffered audio when a stray interruption signal
                // arrives, otherwise the final word can be cut short.
                finalizeAndTranslate("tutor");
              }

              const audioChunks = message.data
                ? [message.data]
                : (content?.modelTurn?.parts ?? [])
                  .flatMap((part) => part.inlineData?.data ? [part.inlineData.data] : []);
              if (audioChunks.length) {
                // Let the learner speak as soon as the tutor has actually
                // begun its opening reply. This avoids a noise-triggered
                // realtime turn preventing the greeting from being produced.
                releaseOpeningGreetingInput();
                resetInactivityTimeout();
                latency.mark("first-tutor-audio");
                if (awaitingTutorAudio) {
                  latency.report("turn_first_audio_ms", "turn-final", "first-tutor-audio", false);
                  latency.report("speech_end_to_first_audio_ms", "last-local-speech", "first-tutor-audio", false);
                  awaitingTutorAudio = false;
                } else if (!openingAudioReported) {
                  latency.report("opening_first_audio_ms", "socket-open", "first-tutor-audio");
                  latency.report("opening_first_audio_after_greeting_ms", "greeting-sent", "first-tutor-audio");
                  openingAudioReported = true;
                }
                if (!pausedRef.current && !tutorTurnBlocked) {
                  audioChunks.forEach((audio) => {
                    const delaySeconds = player.playBase64(audio);
                    if (delaySeconds !== null) recordingRef.current?.addTutorAudio(audio, delaySeconds);
                  });
                }
              }

              const learnerText = content?.interimInputTranscription?.text ?? content?.inputTranscription?.text;
              if (learnerText) {
                resetInactivityTimeout();
                setTranscript((items) => content?.inputTranscription?.finished
                  ? replaceUnfinalTranscript(items, "learner", learnerText)
                  : appendTranscript(items, "learner", learnerText));
                if (content?.inputTranscription?.finished) {
                  recordingRef.current?.finishLearnerTurn(learnerText);
                  latency.mark("turn-final");
                  awaitingTutorAudio = true;
                  finalizeAndTranslate("learner");
                }
              }

              const tutorText = content?.outputTranscription?.text;
              if (tutorText && !tutorTurnBlocked) {
                tutorTurnText = content?.outputTranscription?.finished ? tutorText : mergeSpeech(tutorTurnText, tutorText);
                const block = findUnsafeLiveTutorSpeech(scenarioId, tutorTurnText);
                if (block) {
                  // Audio usually runs slightly ahead of its transcript, so the
                  // first words may already have played. Cut the rest and show
                  // the safe line in place of what the tutor was saying.
                  tutorTurnBlocked = true;
                  player.interrupt(80);
                  recordingRef.current?.blockTutorTurn(block.rule, block.fallback.arabic, 80);
                  setTranscript((items) => {
                    const last = items.at(-1);
                    const safeItem = { ...block.fallback, role: "tutor" as const, isFinal: true, translationState: "complete" as const };
                    return last?.role === "tutor" && !last.isFinal
                      ? [...items.slice(0, -1), { ...last, ...safeItem }]
                      : [...items, { id: nextTurnId(), ...safeItem }];
                  });
                  console.warn("Blocked unsafe live tutor speech.", { scenarioId, rule: block.rule });
                  track("live_safety_block", { scenario_id: scenarioId, rule: block.rule });
                }
              }
              if (tutorText && !tutorTurnBlocked) {
                recordingRef.current?.setTutorText(tutorTurnText);
                resetInactivityTimeout();
                setTranscript((items) => content?.outputTranscription?.finished
                  ? replaceUnfinalTranscript(items, "tutor", tutorText)
                  : appendTranscript(items, "tutor", tutorText));
                if (content?.outputTranscription?.finished) {
                  finalizeAndTranslate("tutor");
                }
              }

              if (content?.turnComplete) {
                recordingRef.current?.finishTutorTurn();
                tutorTurnText = "";
                tutorTurnBlocked = false;
                // A text-only completion still means the opening request has
                // been handled; don't leave the microphone gated forever.
                releaseOpeningGreetingInput();
                finalizeAndTranslate();
                resetInactivityTimeout();
              }
            },
            onerror(event) {
              if (generationRef.current !== generation || connectionAttempt !== attempt) {
                return;
              }
              const message = event.message || "The live tutor connection failed.";
              rejectSetup?.(new Error(message));
              resumeOrFail(message);
            },
            onclose(event) {
              if (generationRef.current !== generation || connectionAttempt !== attempt) {
                return;
              }
              const message = event.reason || "The live tutor connection closed unexpectedly.";
              rejectSetup?.(new Error(message));
              resumeOrFail(message);
            },
          },
        });

        if (generationRef.current !== generation || connectionAttempt !== attempt) {
          session.close();
          throw new Error("Live practice was stopped.");
        }

        activeSession = session;
        sessionRef.current = session;
        sendTextTurnRef.current = (text) => {
          if (!activeSession) {
            return;
          }
          try {
            // Send text on its own. With manual activity detection, Gemini 3.8
            // Live closes the session (1007 "Precondition check failed") if
            // text is wrapped in activityStart/activityEnd, and it already
            // treats a bare text input as a complete turn.
            activeSession.sendRealtimeInput({ text });
          } catch {
            resumeOrFail("The live tutor connection was lost.");
          }
        };
        const setupTimeout = window.setTimeout(() => {
          rejectSetup?.(new Error("The live tutor setup timed out."));
        }, SESSION_SETUP_TIMEOUT_MS);
        try {
          await setupReady;
        } finally {
          window.clearTimeout(setupTimeout);
        }
        return session;
      };

      resumeSession = async () => {
        if (reconnecting || !resumptionHandle || generationRef.current !== generation) {
          return;
        }
        reconnecting = true;
        clearResumeTimeout();
        connectionAttempt += 1;
        const previous = activeSession;
        activeSession = null;
        sessionRef.current = null;
        try {
          previous?.close();
          setStatus("connecting");
          const resumedSession = await connectSession(resumptionHandle);
          replayBufferedRealtimeInputs(resumedSession);
        } catch (error) {
          if (generationRef.current === generation) {
            failLiveSession(error instanceof Error ? error.message : "Could not resume the live tutor connection.");
          }
        } finally {
          reconnecting = false;
        }
      };

      await connectSession();
      if (generationRef.current !== generation) {
        return;
      }

      playerRef.current = player;
      latency.mark("greeting-sent");
      latency.report("opening_greeting_send_ms", "start", "greeting-sent");
      // Playback is ready as soon as the socket is open. Do not make the
      // learner wait for microphone processing before the tutor says hello.
      sendTextTurn("I'm here. Please greet me in character and start the scene.");
      openingGreetingFallbackRef.current = window.setTimeout(() => {
        if (generationRef.current === generation) {
          // Preserve a usable session if Gemini cannot produce an opening
          // reply: the learner can still start the conversation themselves.
          releaseOpeningGreetingInput();
        }
      }, OPENING_GREETING_INPUT_FALLBACK_MS);

      // Holds back the tutor's own voice coming through the speakers (see echo-guard.ts).
      const echoGuard = new EchoGuard<string>();
      const capture = await MicCapture.create(captureContext, stream, (base64, samples, detectedSpeech) => {
        if (generationRef.current !== generation || mutedRef.current || pausedRef.current) {
          return;
        }
        if (openingGreetingPendingRef.current) {
          return;
        }
        const released = echoGuard.process({
          now: performance.now(),
          tutorAudible: player.isPlaying || Boolean(phrasePlaybackRef.current && !phrasePlaybackRef.current.paused),
          level: rmsFromSamples(samples),
          detectedSpeech,
          chunk: base64,
        });
        // Tuner's recording keeps the raw mic, echo included, so echo stays visible.
        recordingRef.current?.addLearnerAudio(base64, released.some((entry) => entry.chunk === base64 && entry.isSpeech));
        if (!released.length) {
          handleLearnerChunk(base64, false, false);
          return;
        }
        released.forEach((entry) => handleLearnerChunk(entry.chunk, entry.isSpeech, true));
      });

      function handleLearnerChunk(base64: string, isSpeech: boolean, released: boolean) {
        // Keep the same gated stream that was sent to Live. This is retained
        // in browser memory only until Finish for the one-off accuracy pass,
        // which must not hear the tutor's echo as the learner.
        if (released) learnerAudioRef.current.appendBase64(base64, isSpeech);
        if (!isSpeech) {
          if (localActivityOpenRef.current && activityEndTimeoutRef.current === null) {
            activityEndTimeoutRef.current = window.setTimeout(() => {
              activityEndTimeoutRef.current = null;
              if (generationRef.current === generation && !mutedRef.current && !pausedRef.current) {
                endLocalActivity();
              }
            }, activityEndDelayMs);
          }
          return;
        }

        clearActivityEndTimeout();
        // Real speech cancels any clip playing outside Gemini (the local
        // E2E preview audio).
        stopPhrasePlayback();
        if (!localActivityOpenRef.current) {
          localActivityOpenRef.current = true;
          sendRealtimeInput({ activityStart: {} });
        }
        latency.mark("last-local-speech");
        resetInactivityTimeout();
        sendRealtimeInput({
          audio: {
            data: base64,
            mimeType: PCM_INPUT_MIME,
          },
        });
      }
      latency.mark("worklet-ready");
      latency.report("startup_worklet_ms", "start", "worklet-ready");
      latency.report("startup_worklet_after_socket_ms", "socket-open", "worklet-ready");

      captureRef.current = capture;
      streamRef.current = stream;
      captureContextRef.current = captureContext;
      playbackContextRef.current = playbackContext;
      startVolumeLoop();
      setStatus("live");
      track("live_session_connected", { scenario_id: scenarioId });
      resetInactivityTimeout();
    } catch (caught) {
      if (generationRef.current !== generation) {
        return;
      }
      if (caught instanceof OutOfMinutesError) {
        generationRef.current += 1;
        teardown();
        setStatus("idle");
        trackLiveSessionEnd("out_of_minutes_at_start");
        setEndReason("out_of_minutes");
        return;
      }
      const message =
        caught instanceof DOMException && caught.name === "NotAllowedError"
          ? "Microphone access is needed for live practice."
          : caught instanceof Error
            ? caught.message
            : "Could not start live practice.";
      failLiveSession(message);
    }
  }, [clearActivityEndTimeout, clearResumeTimeout, endLocalActivity, failLiveSession, finalizeAndTranslate, playE2ETutorPreviewAudio, releaseOpeningGreetingInput, resetInactivityTimeout, sendRealtimeInput, sendTextTurn, startVolumeLoop, stopPhrasePlayback, teardown, trackLiveSessionEnd]);

  const setMuted = useCallback((muted: boolean) => {
    if (muted) {
      endLocalActivity();
      stopPhrasePlayback();
    }
    mutedRef.current = muted;
    setMutedState(muted);
    if (muted) {
      try {
        sendRealtimeInput({ audioStreamEnd: true });
      } catch {
        // Session already closed.
      }
    }
  }, [endLocalActivity, sendRealtimeInput, stopPhrasePlayback]);

  const setPaused = useCallback((paused: boolean) => {
    if (paused) {
      pauseForInactivity();
      return;
    }
    pausedRef.current = false;
    setPausedState(false);
    if (sessionRef.current) {
      startVolumeLoop();
      setStatus("live");
      resetInactivityTimeout();
      playE2ETutorPreviewAudio(e2eScenarioIdRef.current);
    }
  }, [pauseForInactivity, playE2ETutorPreviewAudio, resetInactivityTimeout, startVolumeLoop]);

  const sendPhrase = useCallback((arabic: string, english = "", transliteration = "") => {
    const phrase = arabic.trim();
    if (!phrase || !sessionRef.current || pausedRef.current) {
      return;
    }

    setTranscript((items) => {
      const next = [
        ...finalizeRole(items),
        { id: nextTurnId(), role: "learner" as const, arabic: phrase, transliteration, english, isFinal: true },
      ];
      if (!isLocalE2ETestMode()) {
        next.filter((item) => item.isFinal).forEach((entry) => requestTranslation(entry));
      }
      return next;
    });
    if (isLocalE2ETestMode()) {
      const generation = generationRef.current;
      const reply = getE2ETutorReply(e2eScenarioIdRef.current, e2eTutorTurnRef.current);
      e2eTutorTurnRef.current += 1;
      playE2ETutorPreviewAudio(e2eScenarioIdRef.current);
      window.setTimeout(() => {
        if (generationRef.current !== generation || pausedRef.current) return;
        setTranscript((items) => [
          ...finalizeRole(items),
          { id: nextTurnId(), role: "tutor", arabic: reply.arabic, transliteration: "", english: reply.english, isFinal: true, translationState: "complete" },
        ]);
        resetInactivityTimeout();
        // In simulated-speech mode, voice each reply like the opening line,
        // so the tutor video and speaking rings behave as in a real session.
        if (isLocalE2ETutorSpeakingMode()) {
          setOutputVolume(0.2);
          clearE2EOpeningGreetingTimeout();
          e2eOpeningGreetingTimeoutRef.current = window.setTimeout(() => {
            e2eOpeningGreetingTimeoutRef.current = null;
            if (generationRef.current === generation) setOutputVolume(0);
          }, getE2ESpeechDurationMs());
        }
      }, 120);
      return;
    }

    // A card is a real learner turn, not a parallel fallback conversation.
    // Send it through the existing Live socket so subsequent spoken turns keep
    // the same context and Gemini supplies the matching audio response.
    recordingRef.current?.addLearnerTextTurn(phrase);
    sendTextTurn(phrase);
    resetInactivityTimeout();
  }, [clearE2EOpeningGreetingTimeout, playE2ETutorPreviewAudio, requestTranslation, resetInactivityTimeout, sendTextTurn]);

  useEffect(() => () => {
    generationRef.current += 1;
    teardown();
  }, [teardown]);

  // Closing the tab skips React cleanup, so settle the reservation directly.
  // sendBeacon is the one request a browser reliably sends while unloading.
  useEffect(() => {
    const settleOnExit = () => {
      const sessionId = liveSessionIdRef.current;
      if (!sessionId) return;
      liveSessionIdRef.current = null;
      const body = new Blob([JSON.stringify({ sessionId })], { type: "application/json" });
      if (!navigator.sendBeacon?.(LIVE_SESSION_FINISH_PATH, body)) settleLiveSession(sessionId);
    };
    window.addEventListener("pagehide", settleOnExit);
    return () => window.removeEventListener("pagehide", settleOnExit);
  }, []);

  const clearEndReason = useCallback(() => setEndReason(null), []);

  const speaking = outputVolume > 0.05;
  const listening = !isPaused && !isMuted && inputVolume > 0.08;
  const displayStatus: LiveStatus =
    status === "connecting" || status === "error" || status === "idle"
      ? status
      : isPaused
        ? "paused"
        : speaking
          ? "speaking"
          : listening
            ? "listening"
            : "live";

  return {
    status: displayStatus,
    error,
    endReason,
    clearEndReason,
    transcript,
    currentTurn: transcript.at(-1) ?? null,
    inputVolume,
    outputVolume,
    isMuted,
    isPaused,
    start,
    stop,
    takeFinalLearnerAudio,
    takeSessionRecording,
    setMuted,
    setPaused,
    setTransliterationEnabled,
    retryTranslation,
    sendPhrase,
  };
}
