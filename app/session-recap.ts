import type { PedagogicalAudit } from "./pedagogy-audit";
import type { Scenario, ScenarioPhrase } from "./scenarios";
import type { TranscriptItem } from "./tutor";

export type MissionProgress = "complete" | "partial" | "insufficient_evidence";

export type ConfidenceBand = {
  label: "Strong conversation" | "Finding your flow" | "Building confidence";
  message: string;
};

export type SessionRecap = {
  learnerTurns: number;
  timeInPracticeSeconds: number;
  recognisedPhrases: ScenarioPhrase[];
  conversationConfidence: number | null;
  missionProgress: MissionProgress;
  aiSummary?: string;
  praise: string;
  focusedRedo: string;
};

type BuildSessionRecapArgs = {
  scenario: Scenario;
  transcript: TranscriptItem[];
  startedAt: number | null;
  finishedAt: number;
  audit?: PedagogicalAudit | null;
  verifiedLearnerTranscript?: string;
};

function normalizeForMatch(value: string) {
  return value
    .normalize("NFKD")
    .replace(/[\u064B-\u065F\u0670]/g, "")
    .replace(/ـ/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .toLocaleLowerCase();
}

function includesPhrase(text: string, phrase: string) {
  const normalizedText = normalizeForMatch(text);
  const normalizedPhrase = normalizeForMatch(phrase);
  if (!normalizedPhrase) return false;
  if (normalizedText.includes(normalizedPhrase)) return true;
  const orderedWords = normalizedPhrase.split(" ").filter((word) => word.length > 1);
  return orderedWords.length > 1 && new RegExp(orderedWords.map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("\\s+.*?\\s+")).test(normalizedText);
}

function getRecognisedPhrases(scenario: Scenario, learnerText: string, audit?: PedagogicalAudit | null) {
  const auditEvidence = audit?.lessonWordsUnderstood.join(" ") ?? "";
  return scenario.phrases.filter((phrase) => (
    includesPhrase(learnerText, phrase.arabic)
    || includesPhrase(auditEvidence, phrase.arabic)
  ));
}

function defaultRedo(scenario: Scenario, recognisedPhrases: ScenarioPhrase[]) {
  const nextPhrase = scenario.phrases.find((phrase) => !recognisedPhrases.some((recognised) => recognised.arabic === phrase.arabic));
  return nextPhrase
    ? `Try this once more: ${nextPhrase.english}`
    : `Repeat one useful line from ${scenario.title.toLowerCase()}.`;
}

export function getConfidenceBand(confidence: number | null, learnerTurns: number): ConfidenceBand | null {
  if (confidence === null || learnerTurns < 2) return null;
  if (confidence >= 0.8) return { label: "Strong conversation", message: "You kept the conversation moving with clear, useful language." };
  if (confidence >= 0.6) return { label: "Finding your flow", message: "You got your message across—one focused repeat will make it feel easier." };
  return { label: "Building confidence", message: "Every finished turn builds fluency. Keep the next practice small and specific." };
}

export function canCelebrateRecap(recap: SessionRecap) {
  return recap.missionProgress === "complete"
    && recap.conversationConfidence !== null
    && recap.conversationConfidence >= 0.8
    && recap.recognisedPhrases.length >= 2;
}

export function formatPracticeTime(seconds: number) {
  const safeSeconds = Math.max(0, Math.round(seconds));
  const minutes = Math.floor(safeSeconds / 60);
  const remainder = safeSeconds % 60;
  if (minutes === 0) return `${remainder} sec`;
  if (remainder === 0) return `${minutes} min`;
  return `${minutes} min ${remainder} sec`;
}

function buildAiSummary({
  audit,
  learnerTurns,
  recognisedPhrases,
}: {
  audit?: PedagogicalAudit | null;
  learnerTurns: number;
  recognisedPhrases: ScenarioPhrase[];
}) {
  if (!audit || learnerTurns < 2) return undefined;

  const phrase = recognisedPhrases[0]?.english;
  const progress = audit.missionProgress === "complete"
    ? "You completed the main goal of this conversation"
    : audit.missionProgress === "partial"
      ? "You made useful progress toward the goal of this conversation"
      : "You started building the conversation step by step";
  const detail = phrase ? ` and used “${phrase}” naturally` : "";
  const nextStep = audit.gentleNextPractice[0]?.replace(/[.\s]+$/, "");

  return `${progress}${detail}. ${nextStep ? `Next time, ${nextStep.charAt(0).toLowerCase()}${nextStep.slice(1)}.` : "Keep the next conversation small and keep going."}`;
}

export function buildSessionRecap({ scenario, transcript, startedAt, finishedAt, audit, verifiedLearnerTranscript }: BuildSessionRecapArgs): SessionRecap {
  const completedLearnerTurns = transcript.filter((turn) => turn.role === "learner" && turn.isFinal && turn.arabic.trim());
  const learnerText = verifiedLearnerTranscript?.trim() || completedLearnerTurns.map((turn) => turn.arabic).join(" ");
  const recognisedPhrases = getRecognisedPhrases(scenario, learnerText, audit);
  const learnerTurns = completedLearnerTurns.length;
  const hasEnoughEvidence = learnerTurns >= 2;
  const missionProgress = hasEnoughEvidence
    ? audit?.missionProgress ?? "partial"
    : "insufficient_evidence";
  const conversationConfidence = hasEnoughEvidence ? audit?.conversationConfidence ?? null : null;
  const strongestPhrase = recognisedPhrases[0];

  return {
    learnerTurns,
    timeInPracticeSeconds: Math.max(0, Math.round((finishedAt - (startedAt ?? finishedAt)) / 1_000)),
    recognisedPhrases,
    conversationConfidence,
    missionProgress,
    aiSummary: buildAiSummary({ audit, learnerTurns, recognisedPhrases }),
    praise: strongestPhrase
      ? `You used “${strongestPhrase.english}” in your conversation.`
      : learnerTurns
        ? "You spoke up and kept the exchange going."
        : "You showed up for practice—that is where fluency starts.",
    focusedRedo: audit?.gentleNextPractice[0] || defaultRedo(scenario, recognisedPhrases),
  };
}
