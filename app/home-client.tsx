"use client";

// The practice page consumes the evolving live-audio hook. Reset local state
// on development edits so Fast Refresh cannot retain an old hook layout.
/* @refresh reset */

import { type CSSProperties, type ReactNode, FormEvent, KeyboardEvent, useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { GearSixIcon, MicrophoneIcon, MicrophoneSlashIcon, PauseIcon, PlayIcon } from "@phosphor-icons/react";
import { withHarakat } from "./harakat";
import { createCustomPracticeScenario } from "./custom-practice";
import { GOOGLE_SIGN_IN_ENABLED, googleSignInRedirectUrl } from "./google-sign-in";
import { isLocalE2ETestMode, LIVE_SESSION_SETTLED_EVENT, prewarmGeminiLiveRuntime, useGeminiLiveTutor, type LiveEndReason } from "./live/useGeminiLiveTutor";
import { useSuggestedReplies } from "./live/useSuggestedReplies";
import { sendSessionToTuner } from "./live/send-to-tuner";
import { createSupabaseBrowserClient, hasSupabaseConfig } from "./supabase-browser";
import type { PedagogicalAudit } from "./pedagogy-audit";
import { creditsToMinutes, MIN_SESSION_CREDITS, type PlanId } from "./plans";
import { scenarios, type PracticeLevel, type Scenario, type ScenarioCategory } from "./scenarios";
import { buildSessionRecap, canCelebrateRecap, formatPracticeTime, type SessionRecap } from "./session-recap";
import { containsArabic, isDialect, type Dialect, type TranscriptItem } from "./tutor";
import { identifyLearner, resetAnalytics, track } from "./analytics";
import Link from "next/link";
import { GUIDES } from "./landing/guides";

type Screen = "home" | "practice";
type PracticeSideTab = "phrases" | "goals";
type GeminiBillingStatus = {
  configured: boolean;
  maskedKey: string | null;
  editableLocally: boolean;
  billingUrl: string;
  spendNote: string;
  keyNote: string;
};
type RecapState = {
  status: "loading" | "ready" | "unavailable";
  recap: SessionRecap;
  error?: string;
  verifiedLearnerTranscript?: string;
  transcriptCheckStatus?: "checking" | "ready" | "unavailable";
};
type AuthUser = {
  id?: string;
  displayName: string;
  email: string;
  fullName: string | null;
};
type AuthSession = {
  user: AuthUser | null;
  canStartPractice: boolean;
};
type AuthState =
  | { status: "loading" }
  | { status: "ready"; session: AuthSession }
  | { status: "error" };

const recapConfettiPieces = Array.from({ length: 18 }, (_, index) => ({
  id: index,
  left: `${(index * 37 + 9) % 96}%`,
  delay: `${(index % 7) * 80}ms`,
  duration: `${1.45 + (index % 5) * 0.15}s`,
  rotation: `${(index * 43) % 180}deg`,
}));

const sahraAlphabetBurstLetters = ["ف", "ر", "ق", "ا", "ن", "ف", "ر", "ق", "ا", "ن", "١", "٠", "١"];
// This archived chart's column rhythm helps keep the original CTA rail evenly spaced.
const tatreezFeathersAndOlivesRows = [
  "11110001011111111101011111111101000111100", "10010011000111000001000001110001100100100", "11110111001110000001000000111001110111100", "11110111011101111101011111011101110111100", "00000111011101010101010101011101110000000", "00111111011101111101011111011101111110000", "01111111011101010101010101011101111111000", "11111111011101111101011111011101111111100", "00000000101110000001000000111010000000000", "10011111010111111101011111110101111100100", "10111111101011111101011111101011111110100", "11111111110100011101011100010111111111100", "11100000111011011101011101101110000011100", "11011111011011011101011101101101111101100", "10010101011000101101011010001101010100100", "10011111011111010101010101111101111100100", "10010101011111101001001011111101010100100", "10011111011111110111110111111101111100100", "00000000000000000011100000000000000000000",
  "11110001011111111101011111111101000111100", "10010011000111000001000001110001100100100", "11110111001110000001000000111001110111100", "11110111011101111101011111011101110111100", "00000111011101010101010101011101110000000", "00111111011101111101011111011101111110000", "01111111011101010101010101011101111111000", "11111111011101111101011111011101111111100", "00000000101110000001000000111010000000000", "10011111010111111101011111110101111100100", "10111111101011111101011111101011111110100", "11111111110100011101011100010111111111100", "11100000111011011101011101101110000011100", "11011111011011011101011101101101111101100", "10010101011000101101011010001101010100100", "10011111011111010101010101111101111100100", "10010101011111101001001011111101010100100", "10011111011111110111110111111101111100100", "00000000000000000000000000000000000000000", "00000000000000000000000000000000000000000",
] as const;
const sahraAlphabetBurstLayout = [
  { x: "8vw", y: "31vh", scale: ".74", turn: "-24deg", delay: "0ms" },
  { x: "23vw", y: "62vh", scale: "1.12", turn: "17deg", delay: "55ms" },
  { x: "38vw", y: "46vh", scale: ".88", turn: "-11deg", delay: "130ms" },
  { x: "53vw", y: "69vh", scale: "1.18", turn: "8deg", delay: "36ms" },
  { x: "71vw", y: "37vh", scale: ".8", turn: "-28deg", delay: "180ms" },
  { x: "88vw", y: "58vh", scale: "1.04", turn: "22deg", delay: "90ms" },
  { x: "15vw", y: "76vh", scale: ".82", turn: "-15deg", delay: "215ms" },
  { x: "31vw", y: "38vh", scale: "1.22", turn: "12deg", delay: "70ms" },
  { x: "48vw", y: "56vh", scale: ".7", turn: "-20deg", delay: "150ms" },
  { x: "65vw", y: "48vh", scale: "1.08", turn: "26deg", delay: "10ms" },
  { x: "80vw", y: "73vh", scale: ".76", turn: "-10deg", delay: "165ms" },
  { x: "92vw", y: "34vh", scale: "1.14", turn: "19deg", delay: "115ms" },
  { x: "58vw", y: "29vh", scale: ".7", turn: "-18deg", delay: "245ms" },
];
const practiceSideTabs: PracticeSideTab[] = ["phrases", "goals"];

const harakatPreferenceKey = "sahra-show-harakat";
const harakatPreferenceEvent = "sahra-harakat-preference-change";
const transliterationPreferenceKey = "sahra-show-transliteration";
const transliterationPreferenceEvent = "sahra-transliteration-preference-change";
function subscribeToHarakatPreference(listener: () => void) {
  const handleStorage = (event: StorageEvent) => {
    if (event.key === harakatPreferenceKey) listener();
  };
  window.addEventListener("storage", handleStorage);
  window.addEventListener(harakatPreferenceEvent, listener);
  return () => {
    window.removeEventListener("storage", handleStorage);
    window.removeEventListener(harakatPreferenceEvent, listener);
  };
}

function getHarakatPreference() {
  return window.localStorage.getItem(harakatPreferenceKey) === "true";
}

function updateHarakatPreference(enabled: boolean) {
  window.localStorage.setItem(harakatPreferenceKey, String(enabled));
  window.dispatchEvent(new Event(harakatPreferenceEvent));
}

function subscribeToTransliterationPreference(listener: () => void) {
  const handleStorage = (event: StorageEvent) => {
    if (event.key === transliterationPreferenceKey) listener();
  };
  window.addEventListener("storage", handleStorage);
  window.addEventListener(transliterationPreferenceEvent, listener);
  return () => {
    window.removeEventListener("storage", handleStorage);
    window.removeEventListener(transliterationPreferenceEvent, listener);
  };
}

function getTransliterationPreference() {
  return window.localStorage.getItem(transliterationPreferenceKey) === "true";
}

function updateTransliterationPreference(enabled: boolean) {
  window.localStorage.setItem(transliterationPreferenceKey, String(enabled));
  window.dispatchEvent(new Event(transliterationPreferenceEvent));
}

const practiceLevelFilters: { label: string; value: PracticeLevel | "All" }[] = [
  { label: "All levels", value: "All" },
  { label: "Beginner", value: "A1" },
  { label: "Intermediate", value: "A2" },
  { label: "Advanced", value: "B1" },
];

const plainCategoryName: Record<ScenarioCategory, string> = {
  "Food & shopping": "Food and shopping",
  "Travel & transport": "Getting around",
  "Friends & family": "Friends and family",
  "Everyday life": "Everyday tasks",
};

const practiceIdeas = [
  "Order a coffee just how I like it",
  "Ask which bus I need to take",
  "Pick up fruit for lunch at the market",
  "Order a shawarma just how I like it",
  "Tell a taxi driver where I’m going",
  "Catch up with family after work",
  "Say hello to a new neighbour",
];

function Icon({ name }: { name: "arrow" | "mail" | "spark" | "play" | "sound" | "mic" | "micOff" | "close" | "chevron" | "check" | "pause" | "send" | "back" | "book" | "home" | "grid" | "route" | "folder" | "dots" | "search" | "plus" | "bell" | "settings" | "clock" | "basket" | "fork" | "car" | "calendar" }) {
  const paths = {
    arrow: <path d="M5 12h13M13 6l6 6-6 6" />,
    mail: <><rect x="3" y="5" width="18" height="14" rx="2.5" /><path d="m4 7.5 8 6 8-6" /></>,
    spark: <path d="M12 2.9l1.78 5.32L19.1 10l-5.32 1.78L12 17.1l-1.78-5.32L4.9 10l5.32-1.78L12 2.9ZM19 16l.83 2.17L22 19l-2.17.83L19 22l-.83-2.17L16 19l2.17-.83L19 16Z" fill="currentColor" stroke="none" />,
    play: <path d="m9 6 9 6-9 6V6Z" fill="currentColor" stroke="none" />,
    sound: <><path d="M4 10v4h3l4 3V7l-4 3H4Z" /><path d="M15 9.5a4 4 0 0 1 0 5M17.8 7a8 8 0 0 1 0 10" /></>,
    mic: <><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M6.5 11a5.5 5.5 0 0 0 11 0M12 16.5V21M9 21h6" /></>,
    micOff: <><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M6.5 11a5.5 5.5 0 0 0 11 0M12 16.5V21M9 21h6M4 4l16 16" /></>,
    close: <path d="m7 7 10 10M17 7 7 17" />,
    chevron: <path d="m7 9 5 5 5-5" />,
    check: <path d="m5 12 4 4L19 6" />,
    pause: <path d="M8.5 6v12M15.5 6v12" />,
    send: <path d="m4 4 16 8-16 8 3-8-3-8Zm3 8h13" />,
    back: <path d="M19 12H5m6-6-6 6 6 6" />,
    book: <><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15.5H6.5A2.5 2.5 0 0 0 4 21V5.5Z" /><path d="M4 18.5A2.5 2.5 0 0 1 6.5 16H20" /></>,
    home: <><path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V10Z" /><path d="M9 21v-6h6v6" /></>,
    grid: <><rect x="4" y="4" width="6" height="6" rx="1" /><rect x="14" y="4" width="6" height="6" rx="1" /><rect x="4" y="14" width="6" height="6" rx="1" /><rect x="14" y="14" width="6" height="6" rx="1" /></>,
    route: <><circle cx="6" cy="18" r="2" /><circle cx="18" cy="6" r="2" /><path d="M7.6 16.8 16.4 7.2M8 6h3a4 4 0 0 1 4 4v4" /></>,
    folder: <path d="M3 7.5A1.5 1.5 0 0 1 4.5 6H10l2 2h7.5A1.5 1.5 0 0 1 21 9.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18.5v-11Z" />,
    dots: <><circle cx="5" cy="12" r="1" fill="currentColor" stroke="none" /><circle cx="12" cy="12" r="1" fill="currentColor" stroke="none" /><circle cx="19" cy="12" r="1" fill="currentColor" stroke="none" /></>,
    search: <><circle cx="10.5" cy="10.5" r="5.5" /><path d="m15 15 4 4" /></>,
    plus: <path d="M12 5v14M5 12h14" />,
    bell: <><path d="M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" /><path d="M12 3V2" /></>,
    settings: <><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.88l.06.06-2.12 2.12-.06-.06a1.7 1.7 0 0 0-1.88-.34 1.7 1.7 0 0 0-1.03 1.56v.08h-3v-.08A1.7 1.7 0 0 0 10.68 18.7a1.7 1.7 0 0 0-1.88.34l-.06.06-2.12-2.12.06-.06A1.7 1.7 0 0 0 7.02 15a1.7 1.7 0 0 0-1.56-1.03h-.08v-3h.08A1.7 1.7 0 0 0 7.02 9.94a1.7 1.7 0 0 0-.34-1.88l-.06-.06 2.12-2.12.06.06a1.7 1.7 0 0 0 1.88.34 1.7 1.7 0 0 0 1.03-1.56v-.08h3v.08a1.7 1.7 0 0 0 1.03 1.56 1.7 1.7 0 0 0 1.88-.34l.06-.06L19.8 8l-.06.06a1.7 1.7 0 0 0-.34 1.88 1.7 1.7 0 0 0 1.56 1.03h.08v3h-.08A1.7 1.7 0 0 0 19.4 15Z" /></>,
    clock: <><circle cx="12" cy="12" r="8" /><path d="M12 7v5l3 2" /></>,
    basket: <><path d="M4 10h16l-1.4 9H5.4L4 10Z" /><path d="m8 10 4-6 4 6M8 14h.01M12 14h.01M16 14h.01" /></>,
    fork: <><path d="M7 3v7M4.5 3v4a2.5 2.5 0 0 0 5 0V3M7 10v11M16.5 3v18M16.5 3c2.2 1.5 3 3.5 3 6h-3" /></>,
    car: <><path d="m5 16 1.6-5.3A3 3 0 0 1 9.5 8.5h5a3 3 0 0 1 2.9 2.2L19 16" /><path d="M4 16h16v3a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-3ZM7 20v1M17 20v1M7 16h.01M17 16h.01" /></>,
    calendar: <><rect x="4" y="5" width="16" height="15" rx="2" /><path d="M8 3v4M16 3v4M4 10h16M9 14h.01M15 14h.01M9 17h.01M15 17h.01" /></>,
  } as const;
  return <svg className="icon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8">{paths[name]}</svg>;
}

function SahraLogoMark({ compact = false }: { compact?: boolean }) {
  return <span className={`sahra-logo-mark${compact ? " is-compact" : ""}`} aria-hidden="true">
    <i /><i /><i /><i />
  </span>;
}

function TatreezBannerBorder({ position }: { position: "top" | "bottom" }) {
  const motifCount = Math.ceil(tatreezFeathersAndOlivesRows[0].length / 2) + 1;
  return <div className={`sahra-tatreez-banner-border sahra-tatreez-banner-border-${position}`} aria-hidden="true">
    {Array.from({ length: motifCount }, (_, motifIndex) => <span className="sahra-tatreez-banner-star" key={motifIndex}>{Array.from({ length: 12 }, (_, stitchIndex) => <i key={stitchIndex} />)}</span>)}
  </div>;
}

function ArrowButton({ children, onClick, className = "" }: { children: React.ReactNode; onClick: () => void; className?: string }) {
  return <button className={`primary-button ${className}`.trim()} onClick={() => onClick()} type="button">{children}<Icon name="arrow" /></button>;
}

function getScenarioPreviewThumbnail(scenario: Scenario) {
  if (!scenario.previewVideo) return scenario.thumbnail ?? scenario.image;
  return scenario.previewVideo.replace("/videos/", "/images/scenario-thumbnails/").replace("-preview.mp4", ".jpg");
}

function accountInitials(name: string) {
  const initials = name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join("");
  return initials.toUpperCase() || "SA";
}

function ScenarioVideoPreview({ scenario, placement, isHidden = false }: { scenario: Scenario; placement: "card" | "preparation"; isHidden?: boolean }) {
  // "Has shown a frame", not "is playing right now". A paused or buffering
  // video still displays its current frame, so it stays visible. Fading it
  // out on every pause revealed the still underneath, which is a different
  // moment of the clip, and the two blended into a ghosted double image.
  const [isPlaying, setIsPlaying] = useState(false);
  const cardVideoRef = useRef<HTMLVideoElement>(null);
  const thumbnail = getScenarioPreviewThumbnail(scenario);
  // The preview masters are portrait clips. Keep the top of the frame in view
  // when they are cropped into the wide preparation banner so faces are not cut off.
  const previewPosition = scenario.previewPosition ?? "50% 10%";

  // The studio grid has ~20 cards. Autoplaying all of them decoded ~40MB of
  // video at once, and Safari paused and resumed clips to keep up. Play a
  // card only while it is on screen and not covered by the scenario dialog.
  useEffect(() => {
    const video = cardVideoRef.current;
    if (placement !== "card" || !video) return undefined;
    let isOnScreen = false;
    const sync = () => {
      if (isOnScreen && !isHidden) void video.play().catch(() => undefined);
      else video.pause();
    };
    const observer = new IntersectionObserver((entries) => {
      isOnScreen = entries.some((entry) => entry.isIntersecting);
      sync();
    });
    observer.observe(video);
    return () => observer.disconnect();
  }, [placement, isHidden]);

  if (!scenario.previewVideo) return null;

  const playbackEvents = {
    onPlaying: () => setIsPlaying(true),
    onError: () => setIsPlaying(false),
  };

  if (placement === "preparation") {
    return <>
      {/* eslint-disable-next-line @next/next/no-img-element -- locally generated poster frame for the scenario video */}
      <img className="preparation-video-thumbnail" src={thumbnail} style={{ objectPosition: previewPosition }} alt="" aria-hidden="true" />
      <video className={`preparation-video-preview${isPlaying ? " is-playing" : ""}`} src={scenario.previewVideo} poster={thumbnail} style={{ objectPosition: previewPosition }} autoPlay muted loop playsInline aria-hidden="true" {...playbackEvents} />
    </>;
  }

  return <>
    {/* eslint-disable-next-line @next/next/no-img-element -- locally generated poster frame for the scenario video */}
    <img className="topic-video-thumbnail" src={thumbnail} style={{ objectPosition: previewPosition }} alt="" aria-hidden="true" />
    <video ref={cardVideoRef} className={`topic-video-preview${isPlaying ? " is-playing" : ""}`} src={scenario.previewVideo} poster={thumbnail} style={{ objectPosition: previewPosition }} muted loop playsInline preload="none" aria-hidden="true" {...playbackEvents} />
  </>;
}

// Each poster is the first frame of its own clip, at the clip's full 1280x720.
// The old posters were small portrait crops, and the taxi one showed a
// different driver, so the card looked blurry and swapped faces on play.
const productScenarioSlides = [
  {
    scenarioId: "market",
    video: "/videos/avatars/market-avatar.mp4",
    poster: "/images/scenario-thumbnails/market-avatar-poster.jpg",
  },
  {
    scenarioId: "cafe",
    video: "/videos/avatars/cafe-avatar.mp4",
    poster: "/images/scenario-thumbnails/cafe-avatar-poster.jpg",
  },
  {
    scenarioId: "taxi",
    video: "/videos/avatars/taxi-avatar.mp4",
    poster: "/images/scenario-thumbnails/taxi-avatar-poster.jpg",
  },
].flatMap((slide) => {
  const scenario = scenarios.find((candidate) => candidate.id === slide.scenarioId);
  return scenario ? [{ ...slide, scenario }] : [];
});

function ProductScenarioVideo() {
  const [slideIndex, setSlideIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  // The card sits well below the fold. Autoplay ignores preload, so rendering
  // the <video> straight away pulled a 2MB clip before anyone scrolled. Wait
  // until the card is within ~200px of the screen; the still covers until then.
  const [isNearScreen, setIsNearScreen] = useState(false);
  const stillRef = useRef<HTMLImageElement>(null);
  const slide = productScenarioSlides[slideIndex] ?? productScenarioSlides[0];

  useEffect(() => {
    const still = stillRef.current;
    if (!still) return undefined;
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      setIsNearScreen(true);
      observer.disconnect();
    }, { rootMargin: "200px 0px" });
    observer.observe(still);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (productScenarioSlides.length < 2 || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return undefined;
    const timer = window.setInterval(() => setSlideIndex((index) => (index + 1) % productScenarioSlides.length), 8_000);
    return () => window.clearInterval(timer);
  }, []);

  if (!slide) return null;

  const { scenario } = slide;
  const tutorCaption = scenario.opening;
  const learnerCaption = scenario.phrases[0];

  return <>
    {/* eslint-disable-next-line @next/next/no-img-element -- local poster ensures each cycling clip has a visible fallback */}
    <img ref={stillRef} className="sahra-scenario-video-thumbnail sahra-scenario-video-still" src={slide.poster} alt="" aria-hidden="true" loading="lazy" />
    {isNearScreen && <video
      className={`sahra-scenario-video${isPlaying ? " is-playing" : ""}`}
      key={scenario.id}
      src={slide.video}
      poster={slide.poster}
      autoPlay
      muted
      loop
      playsInline
      preload="metadata"
      aria-hidden="true"
      onPlaying={() => setIsPlaying(true)}
      onPause={() => setIsPlaying(false)}
      onWaiting={() => setIsPlaying(false)}
      onError={() => setIsPlaying(false)}
    />}
    <div className="sahra-scenario-video-caption is-tutor" key={`${scenario.id}-tutor`} aria-hidden="true">
      <strong lang="ar" dir="rtl">{tutorCaption.arabic}</strong>
      <span>{tutorCaption.english}</span>
    </div>
    <div className="sahra-scenario-video-caption is-learner" key={`${scenario.id}-learner`} aria-hidden="true">
      <strong lang="ar" dir="rtl">{learnerCaption.arabic}</strong>
      <span>{learnerCaption.english}</span>
    </div>
    <small className="sahra-scenario-video-label" aria-hidden="true">{scenario.tutorRole} · {scenario.title}</small>
  </>;
}

const accessVoiceScenarioIds = ["market", "cafe", "taxi", "family", "restaurant-table", "pharmacy"] as const;

function getAccessVoicePreviewSource(scenarioId: typeof accessVoiceScenarioIds[number]) {
  return `/audio/voice-previews/${scenarioId}.mp3`;
}

// Square, face-centred cuts of each tutor's preview clip, made only for the
// hero circles (crops in tools/crops-circles.txt). Portrait frames put some
// faces near the top or side of a round crop. These also weigh ~120KB per
// clip instead of ~2MB, so the circles load far faster.
function getAccessVoiceCircleMedia(scenarioId: string) {
  // smallImage is for the orbiting circles, which never show above 118px.
  return { image: `/images/circles/${scenarioId}.jpg`, smallImage: `/images/circles/${scenarioId}-256.jpg`, video: `/videos/circles/${scenarioId}.mp4` };
}

function isLocalPreviewHost() {
  if (typeof window === "undefined") return false;
  const isLocalHost = ["localhost", "127.0.0.1", "::1", "[::1]"].includes(window.location.hostname);
  return isLocalHost && new URLSearchParams(window.location.search).get("localPreview") === "1";
}

function subscribeToLocalPreviewHost() {
  return () => undefined;
}

/**
 * Rendered both on the marketing page and as an overlay inside the studio, so
 * a guest who hits an account-only action keeps their place instead of being
 * bounced back to the landing page.
 */
/**
 * Turns Supabase's sign-in errors into something a learner can act on.
 * Raw messages like "email rate limit exceeded" read as if the site is broken.
 */
function friendlySignInError(error: unknown, fallback: string) {
  const code = typeof error === "object" && error && "code" in error ? String((error as { code?: unknown }).code ?? "") : "";
  const message = error instanceof Error ? error.message : "";
  const wait = message.match(/after (\d+) seconds?/i)?.[1];
  if (wait) return `Please wait ${wait} seconds before asking for another link.`;
  if (code === "over_email_send_rate_limit" || /email rate limit/i.test(message)) {
    return "We\u2019re sending a lot of sign-in emails right now. Please try again in a few minutes.";
  }
  if (code === "over_request_rate_limit" || /too many requests|rate limit/i.test(message)) {
    return "Too many attempts in a short time. Please wait a minute and try again.";
  }
  if (code === "email_address_invalid" || /invalid.*email|email.*invalid/i.test(message)) {
    return "That email address doesn\u2019t look right. Please check it and try again.";
  }
  if (/fetch|network|load failed/i.test(message)) {
    return "We couldn\u2019t reach the sign-in service. Check your connection and try again.";
  }
  if (/error sending/i.test(message)) {
    return "We couldn\u2019t send the email just now. Please try again in a moment.";
  }
  return fallback;
}

// Google's standard "G" mark, which its sign-in branding guidelines require
// on a "Continue with Google" button.
function GoogleMark() {
  return <svg className="sahra-signin-google-mark" viewBox="0 0 48 48" aria-hidden="true" focusable="false">
    <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
    <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
    <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
    <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
  </svg>;
}

function SignInModal({ onClose, onContinueAsGuest, onLocalPreviewSignIn, isPracticeGate = false, mode = "signup", notice }: { onClose: () => void; onContinueAsGuest: () => void; onLocalPreviewSignIn: () => Promise<void>; isPracticeGate?: boolean; mode?: "signin" | "signup"; notice?: string }) {
  const isLocalPreview = useSyncExternalStore(subscribeToLocalPreviewHost, isLocalPreviewHost, () => false);
  const [signInEmail, setSignInEmail] = useState("");
  const [signInMessage, setSignInMessage] = useState("");
  const [isSendingSignInLink, setIsSendingSignInLink] = useState(false);
  // True once Supabase accepts the request. Swaps the form for the "Email sent" view.
  const [isLinkSent, setIsLinkSent] = useState(false);
  // Supabase allows one email per address every 60 seconds, so "Resend email"
  // counts down instead of letting a tap fail on the rate limit.
  const [resendCountdown, setResendCountdown] = useState(0);
  const [isResending, setIsResending] = useState(false);
  const [isStartingGoogle, setIsStartingGoogle] = useState(false);
  const isSignInEmailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(signInEmail.trim());

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    const closeOnEscape = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.body.style.overflow = "hidden";
    // Lets CSS tuck the feedback button away so it cannot sit over the form.
    document.body.classList.add("sahra-dialog-open");
    window.addEventListener("keydown", closeOnEscape);

    // On phones the keyboard covers the bottom of the screen without resizing
    // the page. Fit the backdrop to the part that is still visible, so the
    // dialog can scroll and "Email me" stays reachable above the keyboard.
    const root = document.documentElement;
    const viewport = window.visualViewport;
    const fitToVisibleArea = () => {
      if (!viewport) return;
      root.style.setProperty("--sahra-visible-top", `${viewport.offsetTop}px`);
      root.style.setProperty("--sahra-visible-height", `${viewport.height}px`);
    };
    fitToVisibleArea();
    viewport?.addEventListener("resize", fitToVisibleArea);
    viewport?.addEventListener("scroll", fitToVisibleArea);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.body.classList.remove("sahra-dialog-open");
      window.removeEventListener("keydown", closeOnEscape);
      viewport?.removeEventListener("resize", fitToVisibleArea);
      viewport?.removeEventListener("scroll", fitToVisibleArea);
      root.style.removeProperty("--sahra-visible-top");
      root.style.removeProperty("--sahra-visible-height");
    };
  }, [onClose]);

  useEffect(() => {
    if (resendCountdown <= 0) return;
    const tick = window.setTimeout(() => setResendCountdown((seconds) => seconds - 1), 1_000);
    return () => window.clearTimeout(tick);
  }, [resendCountdown]);

  const requestSignInLink = async (email: string) => {
    const supabase = createSupabaseBrowserClient();
    const callbackUrl = new URL("/auth/callback", window.location.origin);
    callbackUrl.searchParams.set("next", "/");
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: { emailRedirectTo: callbackUrl.toString() },
    });
    if (error) throw error;
    setResendCountdown(60);
  };

  const sendSignInLink = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!isSignInEmailValid) {
      setSignInMessage("Enter a valid email address to receive your sign-in link.");
      return;
    }
    setIsSendingSignInLink(true);
    setSignInMessage("");
    try {
      await requestSignInLink(signInEmail.trim());
      setIsLinkSent(true);
      track("signin_link_sent", { mode });
    } catch (error) {
      track("signin_link_failed", { mode, message: error instanceof Error ? error.message : String(error) });
      setSignInMessage(friendlySignInError(error, "We couldn\u2019t send a sign-in link. Please try again."));
    } finally {
      setIsSendingSignInLink(false);
    }
  };

  const continueWithGoogle = async () => {
    setIsStartingGoogle(true);
    setSignInMessage("");
    track("signin_google_started", { mode });
    try {
      const { error } = await createSupabaseBrowserClient().auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: googleSignInRedirectUrl(window.location.origin) },
      });
      if (error) throw error;
      // On success the browser is already on its way to Google.
    } catch (error) {
      track("signin_google_failed", { mode, message: error instanceof Error ? error.message : String(error) });
      setSignInMessage(friendlySignInError(error, "We couldn\u2019t open Google sign-in. Try again, or use your email."));
      setIsStartingGoogle(false);
    }
  };

  const resendSignInLink = async () => {
    setIsResending(true);
    setSignInMessage("");
    try {
      await requestSignInLink(signInEmail.trim());
      setSignInMessage("We sent you a new link.");
      track("signin_link_resent", { mode });
    } catch (error) {
      track("signin_link_failed", { mode, resend: true, message: error instanceof Error ? error.message : String(error) });
      setSignInMessage(friendlySignInError(error, "We couldn\u2019t resend the link. Please try again."));
    } finally {
      setIsResending(false);
    }
  };

  return <div className="sahra-signin-modal-backdrop" role="presentation" onMouseDown={onClose}>
    <section className="sahra-signin-modal" role="dialog" aria-modal="true" aria-labelledby="sahra-signin-title" onMouseDown={(event) => event.stopPropagation()}>
      <button className="sahra-signin-modal-close" type="button" onClick={onClose} aria-label="Close sign up"><Icon name="close" /></button>
      <div className="sahra-signin-brand" aria-label="Sahara Studio">
        <SahraLogoMark />
        <span>Sahara Studio</span>
      </div>
      {isLinkSent
        ? <>
          {/* Confirmation view: a mail icon makes "go check your inbox" the
              obvious next step. The only other action is resending, for an
              email that never arrives. */}
          <div className="sahra-signin-sent-icon" aria-hidden="true"><Icon name="mail" /></div>
          <h2 id="sahra-signin-title">Email sent</h2>
          <span role="status">Check your inbox. We sent a secure link to <strong>{signInEmail.trim()}</strong>. It can take a minute to arrive, so look in spam if you don&rsquo;t see it.</span>
          <button className="sahra-signin-resend" type="button" onClick={() => void resendSignInLink()} disabled={resendCountdown > 0 || isResending} aria-busy={isResending}>
            {isResending ? "Sending…" : resendCountdown > 0 ? `Resend email in ${resendCountdown}s` : "Resend email"}
          </button>
          {signInMessage && <small className="sahra-signin-message" role="status">{signInMessage}</small>}
        </>
        : <>
      {/* Shown when someone arrives from an emailed link that did not work. */}
      {notice && <p className="sahra-signin-notice" role="alert">{notice}</p>}
      {/* The same emailed link signs people up or in, so only the words
          change with the button that opened this. */}
      {mode === "signin"
        ? <>
          <p>Welcome back</p>
          <h2 id="sahra-signin-title">Sign in to keep practising.</h2>
          <span>Enter your email and we&rsquo;ll send you a secure link to sign in.</span>
        </>
        : <>
          <p>Start today</p>
          <h2 id="sahra-signin-title">Feel ready to speak.</h2>
          <span>Get 10 gifted voice minutes to practise a real-life moment privately.</span>
        </>}
      <div className="sahra-signin-divider" aria-hidden="true" />
      {isLocalPreview
        ? <button className="sahra-signin-modal-continue" type="button" onClick={() => void onLocalPreviewSignIn()}>Open local preview <Icon name="arrow" /></button>
        : <div className="sahra-signin-options">
          {GOOGLE_SIGN_IN_ENABLED && <>
            <button className="sahra-signin-google" type="button" onClick={() => void continueWithGoogle()} disabled={isStartingGoogle} aria-busy={isStartingGoogle}>
              <GoogleMark />{isStartingGoogle ? "Opening Google…" : "Continue with Google"}
            </button>
            <div className="sahra-signin-or" aria-hidden="true"><span>or use your email</span></div>
          </>}
          <form className="sahra-signin-form" onSubmit={sendSignInLink}>
            <label htmlFor="sahra-signin-email">Email address</label>
            <input id="sahra-signin-email" type="email" value={signInEmail} onChange={(event) => setSignInEmail(event.target.value)} onFocus={(event) => {
              // Once the keyboard has opened, bring the send button into view too.
              const submit = event.currentTarget.form?.querySelector<HTMLButtonElement>("button[type=submit]");
              window.setTimeout(() => submit?.scrollIntoView({ block: "nearest", behavior: "smooth" }), 350);
            }} enterKeyHint="send" placeholder="you@example.com" autoComplete="email" aria-invalid={signInEmail.length > 0 && !isSignInEmailValid} aria-describedby={signInMessage ? "sahra-signin-message" : undefined} required />
            <button className="sahra-signin-modal-continue" type="submit" disabled={!isSignInEmailValid || isSendingSignInLink} aria-busy={isSendingSignInLink}>{isSendingSignInLink ? "Sending link…" : "Email me"} <Icon name="arrow" /></button>
          </form>
          {signInMessage && <small id="sahra-signin-message" className="sahra-signin-message" role="status">{signInMessage}</small>}
        </div>}
        </>}
      {/* Someone signing back in already has an account, and once the link is
          sent the next step is their inbox, so guest browsing only adds a
          detour in either case. */}
      {mode !== "signin" && !isLinkSent && <div className="sahra-signin-guest">
        {/* From "Start practising" the guest is already browsing, so "Continue
            as guest" would just close the dialog and look broken. Say plainly
            that voice practice needs an account and offer to keep browsing. */}
        <button type="button" onClick={() => { onClose(); onContinueAsGuest(); }}>{isPracticeGate ? "Keep browsing scenarios" : "Continue as guest"}</button>
        <small>{isPracticeGate
          ? "Voice practice needs a free account. That’s how we keep track of your 10 gifted minutes."
          : <>You can explore the studio and scenario guides. Create an account when you&rsquo;re ready to practise by voice.</>}</small>
      </div>}
    </section>
  </div>;
}

function SahraAccessPage({ authState, onLocalPreviewSignIn, onContinueAsGuest }: { authState: AuthState; onLocalPreviewSignIn: () => Promise<void>; onContinueAsGuest: () => void }) {
  const [selectedVoiceId, setSelectedVoiceId] = useState<string>(accessVoiceScenarioIds[0]);
  const [isPreviewPlaying, setIsPreviewPlaying] = useState(false);
  const [isPreviewAudible, setIsPreviewAudible] = useState(false);
  const [tutorsReady, setTutorsReady] = useState(false);
  // Media that is not needed for the first paint waits until the page has
  // loaded: the hero circle's looping clip (~370 KB, its poster is the same
  // frame) and the six voice previews (~230 KB). On a phone, Vercel sends every
  // file at once, so these shared the connection with the page's stylesheet
  // and held the first paint back by several seconds.
  const [hasPageLoaded, setHasPageLoaded] = useState(false);
  useEffect(() => {
    const start = () => window.setTimeout(() => setHasPageLoaded(true), 400);
    if (document.readyState === "complete") {
      const timer = start();
      return () => window.clearTimeout(timer);
    }
    window.addEventListener("load", start, { once: true });
    return () => window.removeEventListener("load", start);
  }, []);
  const [isSignInModalOpen, setIsSignInModalOpen] = useState(false);
  const [signInModalMode, setSignInModalMode] = useState<"signin" | "signup">("signup");
  const [signInNotice, setSignInNotice] = useState("");
  const [openFaqId, setOpenFaqId] = useState<"human-tutor" | "spoken-palestinian" | "stuck" | "scenarios" | "goals" | "teachers" | null>(null);
  const [alphabetBurstId, setAlphabetBurstId] = useState(0);
  const [isNavScrolled, setIsNavScrolled] = useState(false);
  const voiceVideoRefs = useRef(new Map<string, HTMLVideoElement>());
  const voiceAudioRefs = useRef(new Map<string, HTMLAudioElement>());

  // /auth/callback sends people here with ?auth= when an emailed link did not
  // work. Explain it and offer a fresh link, rather than a silent home page.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    // Supabase reports a failed Google sign-in after the #, which never
    // reaches /auth/callback (e.g. #error=access_denied&error_description=…).
    const hash = new URLSearchParams(window.location.hash.slice(1));
    if (!params.get("auth") && hash.get("error")) {
      params.set("auth", "google");
      window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}`);
    }
    const reason = params.get("auth");
    if (!reason) return;
    params.delete("auth");
    window.history.replaceState(null, "", `${window.location.pathname}${params.size ? `?${params}` : ""}${window.location.hash}`);
    track("signin_callback_failed", { reason });
    const message = reason === "google"
      ? "Google sign-in didn\u2019t finish. Try again, or enter your email and we\u2019ll send you a sign-in link."
      : reason === "expired"
        ? "That sign-in link has expired or was already used. Enter your email and we\u2019ll send you a new one."
        : "That sign-in link didn\u2019t work. Enter your email and we\u2019ll send you a new one.";
    const timer = window.setTimeout(() => {
      setSignInNotice(message);
      setSignInModalMode("signin");
      setIsSignInModalOpen(true);
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const alphabetBurstTimeoutRef = useRef<number | null>(null);
  const accessVoices = accessVoiceScenarioIds
    .map((id) => scenarios.find((scenario) => scenario.id === id))
    .filter((scenario): scenario is Scenario => Boolean(scenario));
  const selectedVoice = accessVoices.find((scenario) => scenario.id === selectedVoiceId) ?? accessVoices[0];

  useEffect(() => () => {
    voiceVideoRefs.current.forEach((video) => {
      video.muted = true;
      video.pause();
    });
    previewAudioRef.current?.pause();
  }, []);

  useEffect(() => () => {
    if (alphabetBurstTimeoutRef.current !== null) window.clearTimeout(alphabetBurstTimeoutRef.current);
  }, []);

  useEffect(() => {
    const updateNavState = () => setIsNavScrolled(window.scrollY > 12);
    updateNavState();
    window.addEventListener("scroll", updateNavState, { passive: true });
    return () => window.removeEventListener("scroll", updateNavState);
  }, []);

  useEffect(() => {
    const targets = Array.from(document.querySelectorAll<HTMLElement>("[data-sahra-reveal]"));
    if (!targets.length) return undefined;
    // CSS handles the visual entrance via a keyframe animation on
    // `.is-revealed` — we just need to toggle the class. No rAF
    // dance: iOS Safari and Chrome throttle rAF in ways that made
    // the earlier trick unreliable, and setTimeout is fine here.
    const reveal = (target: HTMLElement) => target.classList.add("is-revealed");
    const revealAll = () => targets.forEach(reveal);

    // Inner choreography (the conversation messages arriving one by one) is
    // keyed to the element itself being on screen, not its section. On a
    // phone the section's copy sits above the card, so keying off the section
    // played the whole exchange while the card was still below the fold.
    const inViewTargets = Array.from(document.querySelectorAll<HTMLElement>("[data-sahra-inview]"));
    const markInView = (target: HTMLElement) => target.classList.add("is-inview");

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || typeof window.IntersectionObserver !== "function") {
      revealAll();
      inViewTargets.forEach(markInView);
      return undefined;
    }

    // Reveal only what is genuinely on screen. A blanket reveal-everything
    // timer used to live here as a mobile safety net; it finished every
    // below-the-fold animation within a second of load, so nobody saw them.
    const revealIfVisible = () => {
      const viewportHeight = window.innerHeight;
      targets.forEach((target) => {
        if (target.classList.contains("is-revealed")) return;
        const bounds = target.getBoundingClientRect();
        if (bounds.top < viewportHeight * 0.92 && bounds.bottom > 0) reveal(target);
      });
      inViewTargets.forEach((target) => {
        if (target.classList.contains("is-inview")) return;
        const bounds = target.getBoundingClientRect();
        const visible = Math.min(bounds.bottom, viewportHeight) - Math.max(bounds.top, 0);
        if (visible > Math.min(bounds.height, viewportHeight) * 0.35) markInView(target);
      });
    };

    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        reveal(entry.target as HTMLElement);
        observer.unobserve(entry.target);
      });
    }, { threshold: 0, rootMargin: "0px 0px -8% 0px" });
    targets.forEach((target) => observer.observe(target));

    const inViewObserver = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        markInView(entry.target as HTMLElement);
        inViewObserver.unobserve(entry.target);
      });
    }, { threshold: 0.35 });
    inViewTargets.forEach((target) => inViewObserver.observe(target));

    // Backup for browsers that drop an observer callback: a throttled check
    // on scroll that still only reveals what is actually in view.
    let frame: number | null = null;
    const onScroll = () => {
      if (frame !== null) return;
      frame = window.requestAnimationFrame(() => {
        frame = null;
        revealIfVisible();
      });
    };
    const firstCheck = window.setTimeout(revealIfVisible, 20);
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);

    return () => {
      observer.disconnect();
      inViewObserver.disconnect();
      window.clearTimeout(firstCheck);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (frame !== null) window.cancelAnimationFrame(frame);
    };
  }, []);

  // Hold the tutor entrance until the face photos have decoded, so the circles
  // never fade in empty and then pop their photo in afterwards. The timeout
  // guarantees the row still appears on a very slow connection.
  useEffect(() => {
    const picker = document.getElementById("voices");
    if (!picker) return undefined;
    let settled = false;
    const markReady = () => {
      if (settled) return;
      settled = true;
      setTutorsReady(true);
    };
    const fallback = window.setTimeout(markReady, 2500);
    const photos = [...picker.querySelectorAll<HTMLImageElement>("img")];
    void Promise.all(photos.map((photo) => photo.decode().catch(() => undefined))).then(markReady);
    return () => {
      settled = true;
      window.clearTimeout(fallback);
    };
  }, []);

  if (!selectedVoice) return null;

  const stopPreview = () => {
    previewAudioRef.current?.pause();
    if (previewAudioRef.current) previewAudioRef.current.currentTime = 0;
    previewAudioRef.current = null;
    voiceVideoRefs.current.forEach((video) => {
      video.muted = true;
      video.volume = 0;
      video.pause();
      video.currentTime = 0;
    });
    setIsPreviewPlaying(false);
    setIsPreviewAudible(false);
  };

  const playPreview = (scenario: Scenario, audible: boolean) => {
    setSelectedVoiceId(scenario.id);
    const video = voiceVideoRefs.current.get(scenario.id);
    stopPreview();
    if (video) {
      video.currentTime = 0;
      // Scenario clips provide the tutor's movement; their source audio is
      // deliberately muted so market, café and street ambience never leaks
      // into a voice preview.
      video.volume = 0;
      video.muted = true;
      // Motion is helpful, but it must never prevent the voice from loading.
      void video.play()
        .then(() => setIsPreviewPlaying(true))
        .catch(() => setIsPreviewPlaying(false));
    }
    if (!audible) return;

    const audio = voiceAudioRefs.current.get(scenario.id);
    if (!audio) return;
    audio.pause();
    audio.currentTime = 0;
    // Browsers permit muted media to begin from hover but often reject an
    // unmuted start as autoplay. Start silently, then expose the voice once
    // the media element is running.
    audio.muted = true;
    audio.volume = 1;
    previewAudioRef.current = audio;
    audio.onended = () => {
      if (previewAudioRef.current === audio) stopPreview();
    };
    audio.onerror = () => {
      if (previewAudioRef.current === audio) {
        previewAudioRef.current = null;
        setIsPreviewAudible(false);
      }
    };
    void audio.play()
      .then(() => {
        if (previewAudioRef.current === audio) {
          audio.muted = false;
          setIsPreviewAudible(true);
        }
      })
      .catch(() => setIsPreviewAudible(false));
  };

  // This component only ever renders at "/", so "home" means the top of the
  // page. Reloading instead would throw away the scroll position for no gain.
  const goHome = () => {
    const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({ top: 0, behavior: prefersReducedMotion ? "auto" : "smooth" });
  };

  const launchAlphabetBurst = () => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (alphabetBurstTimeoutRef.current !== null) window.clearTimeout(alphabetBurstTimeoutRef.current);
    setAlphabetBurstId((burst) => burst + 1);
    alphabetBurstTimeoutRef.current = window.setTimeout(() => {
      setAlphabetBurstId(0);
      alphabetBurstTimeoutRef.current = null;
    }, 5_400);
  };

  return <main className="sahra-access-page">
    <header className={`sahra-access-nav${isNavScrolled ? " is-scrolled" : ""}`}>
      <div className="sahra-access-brand-group">
        <button className="sahra-access-brand" type="button" onClick={goHome} aria-label="Sahara Studio — back to top">
          <SahraLogoMark />
          <span>Sahara Studio</span>
        </button>
        <button className="sahra-access-preview-badge" type="button" onClick={launchAlphabetBurst} aria-label="Preview — reveal فرقان and ١٠١">Preview</button>
      </div>
      <nav aria-label="Primary">
        <a href="#voices">Scenarios</a>
        <a href="https://arabicworkbook.ink" target="_blank" rel="noopener noreferrer">Arabic Workbook</a>
      </nav>
      {authState.status === "loading"
        ? <span className="sahra-access-account-status">Checking account…</span>
        : <div className="sahra-access-nav-actions">
          <button className="sahra-access-nav-button" type="button" onClick={() => { setSignInModalMode("signin"); setIsSignInModalOpen(true); }}>Sign in</button>
          <button className="sahra-access-nav-signup sahra-specular-button" type="button" onClick={() => setIsSignInModalOpen(true)}><span>Get started</span></button>
        </div>}
    </header>
    {alphabetBurstId > 0 && <div className="sahra-alphabet-burst" aria-hidden="true" key={alphabetBurstId}>
      {sahraAlphabetBurstLetters.map((letter, index) => <span key={`${letter}-${index}`} style={{
        "--sahra-letter-x": sahraAlphabetBurstLayout[index]?.x,
        "--sahra-letter-y": sahraAlphabetBurstLayout[index]?.y,
        "--sahra-letter-scale": sahraAlphabetBurstLayout[index]?.scale,
        "--sahra-letter-turn": sahraAlphabetBurstLayout[index]?.turn,
        animationDelay: sahraAlphabetBurstLayout[index]?.delay,
      } as CSSProperties}>{letter}</span>)}
    </div>}

    <section className="sahra-access-hero" aria-labelledby="sahra-access-title">
      <div className="sahra-access-copy">
        <h1 id="sahra-access-title">
          <span className="sahra-headline-line">Learn Arabic by</span>{" "}
          <span className="sahra-headline-line">talking to Sahara.</span>
        </h1>
        <p className="sahra-access-description">Practise everyday conversations, find your words, and build confidence in spoken Arabic.</p>
        <div className={`sahra-voice-picker${tutorsReady ? " is-ready" : ""}`} id="voices" aria-label="Preview scenario tutors">
          <button className={`sahra-selected-voice${isPreviewPlaying ? " is-previewing" : ""}`} type="button" title={`Hover to hear ${selectedVoice.tutorRole}'s Levantine Arabic voice`} onPointerEnter={() => playPreview(selectedVoice, true)} onPointerLeave={stopPreview} onFocus={() => playPreview(selectedVoice, true)} onBlur={stopPreview} onClick={() => {
            if (isPreviewAudible) {
              stopPreview();
              return;
            }
            void playPreview(selectedVoice, true);
          }} aria-pressed={isPreviewAudible} aria-label={isPreviewAudible ? `Stop ${selectedVoice.tutorRole}'s Levantine Arabic voice preview` : `Preview ${selectedVoice.tutorRole}'s Levantine Arabic voice`}>
            {/* eslint-disable-next-line @next/next/no-img-element -- the selected tutor portrait mirrors the matching preview control */}
            <img src={getAccessVoiceCircleMedia(selectedVoice.id).image} alt="" />
            {selectedVoice.previewVideo && hasPageLoaded && <video key={selectedVoice.id} src={getAccessVoiceCircleMedia(selectedVoice.id).video} poster={getAccessVoiceCircleMedia(selectedVoice.id).image} muted loop playsInline autoPlay preload="auto" />}
            <b className="sahra-talking-bar" aria-hidden="true"><i /><i /><i /><i /><i /></b>
          </button>
          {accessVoices.map((scenario) => {
            const previewSource = getAccessVoicePreviewSource(scenario.id as typeof accessVoiceScenarioIds[number]);
            return <button className={`${selectedVoice.id === scenario.id ? "is-selected" : ""}${selectedVoice.id === scenario.id && isPreviewPlaying ? " is-previewing" : ""}`} type="button" key={scenario.id} title={`Hover to hear ${scenario.tutorRole}'s Levantine Arabic voice`} onPointerEnter={() => playPreview(scenario, true)} onPointerLeave={stopPreview} onFocus={() => playPreview(scenario, true)} onBlur={stopPreview} onClick={() => {
            if (selectedVoice.id === scenario.id && isPreviewAudible) {
              stopPreview();
              return;
            }
            void playPreview(scenario, true);
          }} aria-pressed={selectedVoice.id === scenario.id && isPreviewAudible} aria-label={selectedVoice.id === scenario.id && isPreviewAudible ? `Stop ${scenario.tutorRole}'s Levantine Arabic voice preview` : `Preview ${scenario.tutorRole}'s Levantine Arabic voice`}>
            {/* eslint-disable-next-line @next/next/no-img-element -- local scenario thumbnail provides quick visual tutor recognition */}
            <img src={getAccessVoiceCircleMedia(scenario.id).smallImage} alt="" />
            {/* The circle clip is cut from the same master the live tutor uses, so a tutor never changes face between states.
                preload="none": these only play on hover or tap. Preloading all six pulled ~13MB on page load and
                starved the face photos, which then popped in after the entrance animation had finished. */}
            {scenario.previewVideo && <video ref={(node) => { if (node) voiceVideoRefs.current.set(scenario.id, node); else voiceVideoRefs.current.delete(scenario.id); }} src={getAccessVoiceCircleMedia(scenario.id).video} poster={getAccessVoiceCircleMedia(scenario.id).smallImage} muted loop playsInline preload="none" aria-hidden="true" />}
            <audio ref={(node) => { if (node) voiceAudioRefs.current.set(scenario.id, node); else voiceAudioRefs.current.delete(scenario.id); }} src={previewSource} preload={hasPageLoaded ? "auto" : "none"} aria-hidden="true" />
            <b className="sahra-talking-bar" aria-hidden="true"><i /><i /><i /><i /><i /></b>
            <span><strong>{scenario.tutorRole}</strong><small>{scenario.title}</small></span>
          </button>;
          })}
        </div>
        {/* After the circles in the markup, so phones show the button right
            under them. On desktop the circles sit absolutely on the right, so
            the button still reads straight after the description there. */}
        <div className="sahra-access-actions">
          <button className="sahra-access-primary sahra-specular-button" type="button" onClick={() => setIsSignInModalOpen(true)}><span>Get started for free</span></button>
        </div>
      </div>
    </section>

    <section className="sahra-access-marquee" aria-label="Ways to practise Levantine Arabic">
      <div className="sahra-access-marquee-track" aria-hidden="true">
        {[0, 1].map((copy) => <div className="sahra-access-marquee-group" key={copy}>
          <span>Practise and make mistakes freely</span><i>•</i>
          <span>Order coffee with ease</span><i>•</i>
          <span>Ask for what you need</span><i>•</i>
          <span>Get around with confidence</span><i>•</i>
          <span>Find your words under pressure</span><i>•</i>
          <span>Make Arabic part of your day</span><i>•</i>
        </div>)}
      </div>
    </section>

    <section className="sahra-trust-banner" aria-labelledby="sahra-trust-title" data-sahra-reveal>
      <div>
        <p id="sahra-trust-title">Get confident speaking Arabic in real life.</p>
      </div>
    </section>

    <section className="sahra-product-showcase" aria-label="How Sahara works">
      <article className="sahra-product-feature" data-sahra-reveal>
        <div className="sahra-product-feature-copy">
          <p>Talk to Sahara</p>
          <h2>Learn spoken Arabic by using it.</h2>
          <span>Choose a moment that matters to you and talk it through with Sahara, whenever you need the practice.</span>
        </div>
        <figure className="sahra-product-shot sahra-product-shot-live" aria-label="Sahara speaking practice with Sami">
          <div className="sahra-live-card-demo">
            <div className="sahra-live-card-topline"><span>Live practice</span><small>Market run</small></div>
            <div className="sahra-live-speaker">
              {/* eslint-disable-next-line @next/next/no-img-element -- Sami's local scenario portrait anchors this product illustration */}
              <img src="/images/market-seller-tutor.jpg" alt="Sami" loading="lazy" />
            </div>
            <div className="sahra-live-response">
              <p className="sahra-live-under-speaker"><strong lang="ar" dir="rtl">شو بدك اليوم؟</strong><span>What would you like today?</span></p>
              <div className="sahra-live-practice-microphone" aria-hidden="true">
                <div className="voice-orb-dock-mic sahra-conversation-microphone sahra-conversation-studio-mic is-speaking"><MicrophoneIcon weight="regular" /></div>
              </div>
            </div>
          </div>
        </figure>
      </article>
      <article className="sahra-product-feature is-reversed" data-sahra-reveal>
        <div className="sahra-product-feature-copy">
          <p>Practice with a purpose</p>
          <h2>Practise toward your goal.</h2>
          <span>Every scenario gives you a clear goal, then guides the conversation so each response moves you closer to it.</span>
        </div>
        <figure className="sahra-product-shot sahra-product-shot-conversation" data-sahra-inview aria-label="An animated Sahara hotel check-in conversation in Jordanian Arabic">
          <div className="sahra-conversation-demo">
            <div className="sahra-conversation-demo-heading">
              <div className="sahra-conversation-profile">
                {/* eslint-disable-next-line @next/next/no-img-element -- Maryam's local service portrait keeps this hotel check-in illustration grounded in a recognisable tutor */}
                <img src="/images/ticket-clerk-tutor.jpg" alt="Maryam" loading="lazy" />
                <span><strong>Maryam</strong><small className="sahra-conversation-profile-goal">Goal · Check in using your reservation.</small></span>
              </div>
            </div>
            {/* The conversation arrives one message at a time. */}
            <div className="sahra-conversation-messages" aria-hidden="true">
              <div className="sahra-conversation-message is-tutor is-first">
                <strong lang="ar" dir="rtl">أهلا وسهلا، عندك حجز؟</strong>
                <small>Welcome. Do you have a reservation?</small>
              </div>
              <div className="sahra-conversation-message is-learner is-second">
                <strong lang="ar" dir="rtl">أهلا، عندي حجز باسم أحمد.</strong>
                <small>Hi, I have a reservation under Ahmad’s name.</small>
              </div>
              <div className="sahra-conversation-message is-tutor is-third">
                <strong lang="ar" dir="rtl">تمام، الحجز موجود. بتحب تعمل تشيك إن هلّق؟</strong>
                <small>Great, I found it. Would you like to check in now?</small>
              </div>
              <div className="sahra-conversation-message is-learner is-fourth">
                <strong lang="ar" dir="rtl">آه، لو سمحت. بدي أعمل تشيك إن.</strong>
                <small>Yes, please. I’d like to check in.</small>
              </div>
            </div>
          </div>
        </figure>
      </article>

      <article className="sahra-product-feature" data-sahra-reveal>
        <div className="sahra-product-feature-copy">
          <p>Your everyday practice room</p>
          <h2 className="sahra-fold-text"><span><span>Practise the conversation</span></span><span><span>you have in mind.</span></span></h2>
          <span>From market runs and cafés to taxis, travel and everyday catch-ups, choose a real-life moment and meet it with more confidence.</span>
        </div>
        <figure className="sahra-product-shot sahra-product-shot-video" aria-label="Sahara scenario preview cycling through market, coffee and taxi conversations">
          <ProductScenarioVideo />
        </figure>
      </article>

    </section>

    <section className="sahra-faq" id="faq" aria-labelledby="sahra-faq-title" data-sahra-reveal>
      <div className="sahra-faq-heading">
        <p>Questions, answered</p>
        <h2 id="sahra-faq-title">A little more about Sahara.</h2>
        <span>Built for more speaking practice, with care for the people and places that make language real.</span>
        <nav className="sahra-faq-guides" aria-label="Guides">{GUIDES.map((guide) => <Link key={guide.href} href={guide.href}>{guide.label}</Link>)}</nav>
      </div>
      <div className="sahra-faq-list">
        <article className={openFaqId === "scenarios" ? "is-open" : ""}>
          <h3><button type="button" aria-expanded={openFaqId === "scenarios"} aria-controls="sahra-faq-scenarios" onClick={() => setOpenFaqId((current) => current === "scenarios" ? null : "scenarios")}><span>How do Sahara’s voice practice scenarios work?</span><span className="sahra-faq-chevron" aria-hidden="true"><Icon name="chevron" /></span></button></h3>
          <div id="sahra-faq-scenarios" role="region" aria-label="How Sahara voice practice scenarios work" hidden={openFaqId !== "scenarios"}><p>Choose a real-life setting, listen to the scenario partner, and respond out loud. Sahara keeps the exchange moving with natural Arabic, useful translations, and hints when you need them.</p></div>
        </article>
        <article className={openFaqId === "goals" ? "is-open" : ""}>
          <h3><button type="button" aria-expanded={openFaqId === "goals"} aria-controls="sahra-faq-goals" onClick={() => setOpenFaqId((current) => current === "goals" ? null : "goals")}><span>What do the conversation goals do?</span><span className="sahra-faq-chevron" aria-hidden="true"><Icon name="chevron" /></span></button></h3>
          <div id="sahra-faq-goals" role="region" aria-label="How conversation goals work" hidden={openFaqId !== "goals"}><p>Each scenario starts with a practical goal, such as ordering a coffee or getting a taxi to the right place. The conversation is shaped around the phrases and responses that help you reach that goal.</p></div>
        </article>
        <article className={openFaqId === "human-tutor" ? "is-open" : ""}>
          <h3><button type="button" aria-expanded={openFaqId === "human-tutor"} aria-controls="sahra-faq-human-tutor" onClick={() => setOpenFaqId((current) => current === "human-tutor" ? null : "human-tutor")}><span>Can AI really replace my human tutor?</span><span className="sahra-faq-chevron" aria-hidden="true"><Icon name="chevron" /></span></button></h3>
          <div id="sahra-faq-human-tutor" role="region" aria-label="Whether Sahara replaces a human tutor" hidden={openFaqId !== "human-tutor"}><p>No—and it shouldn’t. Human tutors are irreplaceable for deep cultural connection and complex storytelling. Sahara is a zero-judgment practice room you use between human sessions to get your mechanical reps in, so you don’t spend expensive tutor time on basic drills.</p></div>
        </article>
        <article className={openFaqId === "spoken-palestinian" ? "is-open" : ""}>
          <h3><button type="button" aria-expanded={openFaqId === "spoken-palestinian"} aria-controls="sahra-faq-spoken-palestinian" onClick={() => setOpenFaqId((current) => current === "spoken-palestinian" ? null : "spoken-palestinian")}><span>Will this teach me formal newspaper Arabic or actual spoken Arabic?</span><span className="sahra-faq-chevron" aria-hidden="true"><Icon name="chevron" /></span></button></h3>
          <div id="sahra-faq-spoken-palestinian" role="region" aria-label="Whether Sahara teaches spoken Arabic" hidden={openFaqId !== "spoken-palestinian"}><p>Sahara is built for spoken Levantine Arabic. We lock our AI prompts with strict dialect filters, banning formal textbook words such as <em>أريد</em> and Egyptian or Gulf leaks, while favouring authentic local expressions like <em>بدي</em>, <em>هيك</em>, and <em>هلق</em>.</p></div>
        </article>
        <article className={openFaqId === "stuck" ? "is-open" : ""}>
          <h3><button type="button" aria-expanded={openFaqId === "stuck"} aria-controls="sahra-faq-stuck" onClick={() => setOpenFaqId((current) => current === "stuck" ? null : "stuck")}><span>What if I get stuck or make a mistake?</span><span className="sahra-faq-chevron" aria-hidden="true"><Icon name="chevron" /></span></button></h3>
          <div id="sahra-faq-stuck" role="region" aria-label="Help when a learner gets stuck" hidden={openFaqId !== "stuck"}><p>That’s the whole point. Abu El-Abd never judges, gets impatient, or cuts you off. You can pause, tap the on-screen translation, or use visual hint cards whenever you need a boost.</p></div>
        </article>
        <article className={openFaqId === "teachers" ? "is-open" : ""}>
          <h3><button type="button" aria-expanded={openFaqId === "teachers"} aria-controls="sahra-faq-teachers" onClick={() => setOpenFaqId((current) => current === "teachers" ? null : "teachers")}><span>Can teachers use Sahara with students?</span><span className="sahra-faq-chevron" aria-hidden="true"><Icon name="chevron" /></span></button></h3>
          <div id="sahra-faq-teachers" role="region" aria-label="Using Sahara with students" hidden={openFaqId !== "teachers"}><p>Yes. Sahara can give students extra speaking time alongside class activities, so teachers can focus on feedback, culture, and the parts of learning that are best done together. Reach out for classroom access.</p></div>
        </article>
      </div>
    </section>

    <section className="sahra-tatreez-cta" aria-labelledby="sahra-tatreez-cta-title" data-sahra-reveal>
      <TatreezBannerBorder position="top" />
      <div className="sahra-tatreez-cta-content">
        <h2 id="sahra-tatreez-cta-title">Start your Arabic journey.</h2>
        <span>Practise the everyday conversations you want to have, one small moment at a time.</span>
        <button className="sahra-tatreez-cta-action" type="button" onClick={() => setIsSignInModalOpen(true)}>Get started for free <Icon name="arrow" /></button>
      </div>
      <TatreezBannerBorder position="bottom" />
    </section>

    <footer className="sahra-access-footer">
      <div className="sahra-footer-main">
        <div className="sahra-footer-brand">
          <div><SahraLogoMark compact /><strong>Sahara Studio</strong></div>
          <p>Levantine Arabic practice for the conversations that matter to you.</p>
        </div>
        <nav className="sahra-footer-links" aria-label="Footer navigation">
          <div>
            <span>Explore</span>
            <a href="#voices">Scenarios</a>
                <a href="#faq">FAQ</a>
            <a href="https://arabicworkbook.ink" target="_blank" rel="noopener noreferrer">Arabic Workbook</a>
          </div>
          <div>
            <span>Get in touch</span>
            <a href="#voices">Start practising</a>
            <a href="/privacy">Privacy</a>
          </div>
          <div>
            <span>Guides</span>
            <Link href="/ai-arabic-tutor">AI Arabic tutor</Link>
            <Link href="/arabic-conversation-practice">Conversation practice</Link>
            <Link href="/speak-levantine-arabic">Speak Levantine Arabic</Link>
          </div>
        </nav>
      </div>
      <div className="sahra-footer-bottom">
        <span>© 2026 Sahara Studio</span>
        <span>Made by <a href="https://furquan101.com" target="_blank" rel="noopener noreferrer">Furquan Ahmad</a></span>
      </div>
    </footer>
    {isSignInModalOpen && <SignInModal
      mode={signInModalMode}
      notice={signInNotice}
      onClose={() => { setIsSignInModalOpen(false); setSignInModalMode("signup"); setSignInNotice(""); }}
      onContinueAsGuest={onContinueAsGuest}
      onLocalPreviewSignIn={onLocalPreviewSignIn}
    />}
  </main>;
}

type Entitlement = {
  plan: PlanId;
  remainingCredits: number;
  remainingMinutes: number;
  /** Credits set aside by a conversation that is live right now. */
  heldCredits?: number;
  periodCredits: number;
  periodMinutes: number;
  periodStart: string | null;
};

function formatRenewal(periodStart: string | null) {
  if (!periodStart) return null;
  const start = new Date(periodStart);
  if (Number.isNaN(start.getTime())) return null;
  // Match Postgres `+ interval '1 month'`, which clamps to the last day of
  // the next month (31 Jan -> 28 Feb). Date.setMonth would overflow to March.
  const year = start.getUTCFullYear();
  const month = start.getUTCMonth() + 1;
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const renewal = new Date(Date.UTC(year, month, Math.min(start.getUTCDate(), lastDay), start.getUTCHours(), start.getUTCMinutes(), start.getUTCSeconds()));
  return renewal.toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

/**
 * Shows the learner what is left of this period's allowance. Below a minute
 * nothing can be started, so the meter warns at that threshold rather than
 * at zero.
 */
function CreditMeter({ entitlement, isUnmetered }: { entitlement: Entitlement | null; isUnmetered: boolean }) {
  // The local preview signs in without a Supabase user, so there is no
  // entitlement row to read and nothing is being billed.
  if (isUnmetered) {
    return <div className="credit-meter"><p className="credit-meter-loading">Local preview — credits not metered.</p></div>;
  }
  if (!entitlement) {
    return <div className="credit-meter"><p className="credit-meter-loading">Loading credits…</p></div>;
  }

  const { periodMinutes, periodCredits, periodStart } = entitlement;
  // A live conversation sets its time aside up front and is only charged for
  // what it uses, so count held time as still available, not spent.
  const heldCredits = entitlement.heldCredits ?? 0;
  const isInConversation = heldCredits > 0;
  const remainingCredits = entitlement.remainingCredits + heldCredits;
  const remainingMinutes = creditsToMinutes(remainingCredits);
  const percentLeft = periodCredits > 0
    ? Math.max(0, Math.min(100, (remainingCredits / periodCredits) * 100))
    : 0;
  const cannotStart = !isInConversation && remainingCredits < MIN_SESSION_CREDITS;
  const isLow = !cannotStart && percentLeft <= 25;
  const renewal = formatRenewal(periodStart);
  const state = cannotStart ? "is-empty" : isLow ? "is-low" : "";

  return <div className={`credit-meter ${state}`.trim()}>
    <div className="credit-meter-head">
      <span className="credit-meter-plan">Voice minutes</span>
      <span className="credit-meter-count">{remainingMinutes}<small> / {periodMinutes} min</small></span>
    </div>
    <div
      className="credit-meter-track"
      role="progressbar"
      aria-valuenow={remainingMinutes}
      aria-valuemin={0}
      aria-valuemax={periodMinutes}
      aria-label="Voice minutes remaining this period"
    >
      <span style={{ width: `${percentLeft}%` }} />
    </div>
    {isInConversation
      ? <p className="credit-meter-note">In a conversation. You&rsquo;re only charged for the time you use.</p>
      : cannotStart
        ? <p className="credit-meter-note">Not enough for another session.</p>
        : renewal && <p className="credit-meter-note">Renews {renewal}</p>}
  </div>;
}

function GeminiBillingDialog({ onClose }: { onClose: () => void }) {
  const [status, setStatus] = useState<GeminiBillingStatus | null>(null);
  const [apiKey, setApiKey] = useState("");
  const [message, setMessage] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  const load = useCallback(async () => {
    setMessage("");
    try {
      const response = await fetch("/api/gemini-billing", { cache: "no-store" });
      const payload = await response.json() as GeminiBillingStatus & { error?: string };
      if (!response.ok) throw new Error(payload.error || "Could not load billing settings.");
      setStatus(payload);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not load billing settings.");
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => { void load(); }, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const saveKey = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!apiKey.trim()) return;
    setIsSaving(true);
    setMessage("");
    try {
      const response = await fetch("/api/gemini-billing", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ apiKey }),
      });
      const payload = await response.json() as GeminiBillingStatus & { error?: string };
      if (!response.ok) throw new Error(payload.error || "Could not save the Gemini API key.");
      setStatus(payload);
      setApiKey("");
      setMessage("Gemini API key saved.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not save the Gemini API key.");
    } finally {
      setIsSaving(false);
    }
  };

  return <div className="billing-overlay" onClick={onClose}>
    <section className="billing-dialog" role="dialog" aria-modal="true" aria-labelledby="billing-title" onClick={(event) => event.stopPropagation()} data-testid="gemini-billing-dialog">
      <header className="billing-dialog-header">
        <div><p>Settings</p><h2 id="billing-title">Billing &amp; API</h2></div>
        <button type="button" onClick={onClose} aria-label="Close billing settings"><Icon name="close" /></button>
      </header>
      <section className="billing-section" aria-labelledby="gemini-key-heading">
        <div className="billing-section-heading"><div><p>Gemini API</p><h3 id="gemini-key-heading">{status?.configured ? "Connected" : "Not connected"}</h3></div><span className={status?.configured ? "is-connected" : ""}>{status?.configured ? "Ready" : "Needs a key"}</span></div>
        <p className="billing-key-status">{status?.configured ? `Key ending ${status.maskedKey}` : "Add a server-side Gemini key to start live practice."}</p>
        <p className="billing-note">{status?.keyNote ?? "Checking your server configuration…"}</p>
        {status?.editableLocally && <form className="billing-key-form" onSubmit={saveKey}>
          <label htmlFor="gemini-api-key">{status.configured ? "Replace Gemini API key" : "Gemini API key"}</label>
          <div><input id="gemini-api-key" value={apiKey} onChange={(event) => setApiKey(event.target.value)} type="password" autoComplete="off" spellCheck="false" placeholder="Paste your Gemini API key" /><button type="submit" disabled={!apiKey.trim() || isSaving}>{isSaving ? "Saving…" : "Save key"}</button></div>
        </form>}
      </section>
      <section className="billing-section billing-spend" aria-labelledby="spend-heading">
        <div className="billing-section-heading"><div><p>Spend</p><h3 id="spend-heading">Google Cloud Billing</h3></div><span>Live data</span></div>
        <p>{status?.spendNote ?? "Loading spending information…"}</p>
        <a className="billing-console-link" href={status?.billingUrl ?? "https://console.cloud.google.com/billing"} target="_blank" rel="noreferrer">View current spend <Icon name="arrow" /></a>
      </section>
      {message && <p className="billing-message" role="status">{message}</p>}
    </section>
  </div>;
}

function Translit({ text, enabled }: { text?: string; enabled: boolean }) {
  if (!enabled || !text) {
    return null;
  }
  return <em className="arabic-translit">{text}</em>;
}

function Meaning({ english, pending = false, failed = false, onRetry }: { english?: string; pending?: boolean; failed?: boolean; onRetry?: () => void }) {
  if (english) {
    return <small className="voice-orb-meaning">{english}</small>;
  }
  if (pending) {
    return <small className="voice-orb-meaning is-pending">Translating…</small>;
  }
  if (failed && onRetry) {
    return <button className="voice-orb-meaning is-retry" type="button" onClick={onRetry}>Translation unavailable — retry</button>;
  }
  return null;
}

/**
 * Shown when a live conversation stops on its own: the 15-minute session cap,
 * or the month's free minutes running out.
 */
function PracticeEndedModal({ reason, periodStart, onClose, onRestart }: { reason: LiveEndReason; periodStart: string | null; onClose: () => void; onRestart?: () => void }) {
  if (reason === "session_limit") {
    return <div className="sahra-signin-modal-backdrop" role="presentation" onMouseDown={onClose}>
      <section className="sahra-signin-modal practice-ended-modal" role="dialog" aria-modal="true" aria-labelledby="practice-ended-title" onMouseDown={(event) => event.stopPropagation()}>
        <button className="sahra-signin-modal-close" type="button" onClick={onClose} aria-label="Close"><Icon name="close" /></button>
        <p>Nice work</p>
        <h2 id="practice-ended-title">That&rsquo;s 15 minutes of practice.</h2>
        <span>Conversations pause at 15 minutes. You still have minutes left, so start another whenever you&rsquo;re ready.</span>
        <div className="sahra-signin-divider" aria-hidden="true" />
        <button className="sahra-signin-modal-continue" type="button" onClick={() => onRestart?.()}>Start a new conversation <Icon name="arrow" /></button>
        <button className="practice-ended-later" type="button" onClick={onClose}>Done for now</button>
      </section>
    </div>;
  }

  const renewal = formatRenewal(periodStart);
  return <div className="sahra-signin-modal-backdrop" role="presentation" onMouseDown={onClose}>
    <section className="sahra-signin-modal practice-ended-modal" role="dialog" aria-modal="true" aria-labelledby="practice-ended-title" onMouseDown={(event) => event.stopPropagation()}>
      <button className="sahra-signin-modal-close" type="button" onClick={onClose} aria-label="Close"><Icon name="close" /></button>
      <p>Out of voice minutes</p>
      <h2 id="practice-ended-title">That&rsquo;s this month&rsquo;s practice.</h2>
      <span>You&rsquo;ve used this month&rsquo;s voice minutes, so your tutor has paused. {renewal ? <>Your minutes renew on {renewal}.</> : <>Your minutes renew next month.</>}</span>
      <div className="sahra-signin-divider" aria-hidden="true" />
      <button className="sahra-signin-modal-continue" type="button" onClick={onClose}>Done for now <Icon name="arrow" /></button>
    </section>
  </div>;
}

function SessionRecapModal({
  recap,
  transcript,
  verifiedLearnerTranscript,
  transcriptCheckStatus,
  tutorRole,
  showHarakat,
  showTransliteration,
  onClose,
  onRestart,
}: {
  recap: SessionRecap | null;
  transcript: TranscriptItem[];
  verifiedLearnerTranscript?: string;
  transcriptCheckStatus?: "checking" | "ready" | "unavailable";
  tutorRole: string;
  showHarakat: boolean;
  showTransliteration: boolean;
  onClose: () => void;
  onRestart: () => void;
}) {
  const completedTranscript = transcript.filter((turn) => turn.isFinal && turn.arabic.trim());
  const learnerTurns = recap?.learnerTurns ?? completedTranscript.filter((turn) => turn.role === "learner").length;
  const phrasesUsed = recap?.recognisedPhrases.length ?? 0;
  const timeInPractice = recap ? formatPracticeTime(recap.timeInPracticeSeconds) : "0 sec";
  const shouldCelebrate = Boolean(recap && canCelebrateRecap(recap));

  return <div className="recap-modal-overlay" onClick={onClose}>
    <section className="recap-shell recap-modal" role="dialog" aria-modal="true" aria-labelledby="recap-title" onClick={(event) => event.stopPropagation()} data-testid="session-recap">
      {shouldCelebrate && <div className="recap-confetti" aria-hidden="true">{recapConfettiPieces.map((piece) => <i key={piece.id} style={{
        "--confetti-left": piece.left,
        "--confetti-delay": piece.delay,
        "--confetti-duration": piece.duration,
        "--confetti-rotation": piece.rotation,
      } as CSSProperties} />)}</div>}
      <header className="recap-hero">
        <div><h1 id="recap-title">Your recap</h1></div>
        <button type="button" className="recap-close" onClick={onClose} aria-label="Close recap"><Icon name="close" /></button>
      </header>

      <section className="recap-metrics" aria-label="Session metrics">
        <article><span>Time in practice</span><strong>{timeInPractice}</strong></article>
        <article><span>Your turns</span><strong>{learnerTurns}</strong></article>
        <article><span>Phrases used</span><strong>{phrasesUsed}</strong></article>
      </section>

      {recap?.aiSummary && <section className="recap-ai-summary" aria-label="Your practice summary">
        <p>{recap.aiSummary}</p>
      </section>}

      {transcriptCheckStatus === "checking" && <p className="recap-transcript-status" role="status">Checking your spoken transcript…</p>}
      {verifiedLearnerTranscript && <section className="recap-verified-transcript" aria-labelledby="recap-verified-transcript-heading">
        <div className="recap-transcript-heading"><h2 id="recap-verified-transcript-heading">Your checked transcript</h2><span>Gemini Transcribe</span></div>
        <p lang={containsArabic(verifiedLearnerTranscript) ? "ar" : "en"} dir={containsArabic(verifiedLearnerTranscript) ? "rtl" : "ltr"}>{withHarakat(verifiedLearnerTranscript, showHarakat)}</p>
      </section>}

      <section className="recap-transcript" aria-labelledby="recap-transcript-heading">
        <div className="recap-transcript-heading"><h2 id="recap-transcript-heading">Conversation transcript</h2>{completedTranscript.length > 0 && <span>{completedTranscript.length} turns</span>}</div>
        {completedTranscript.length ? (
          <div className="recap-transcript-list">
            {completedTranscript.map((turn) => {
              const isTutor = turn.role === "tutor";
              return <article className={`voice-conversation-turn ${isTutor ? "is-tutor" : "is-learner"}`} key={turn.id}>
                <span>{isTutor ? tutorRole : "You"}</span>
                <p className={showHarakat ? "has-harakat" : undefined} lang={containsArabic(turn.arabic) ? "ar" : undefined} dir={containsArabic(turn.arabic) ? "rtl" : "ltr"}>{withHarakat(turn.arabic, showHarakat)}</p>
                <Translit text={turn.transliteration} enabled={showTransliteration} />
                <Meaning english={turn.english} />
              </article>;
            })}
          </div>
        ) : <p className="recap-transcript-empty">No completed spoken turns yet.</p>}
      </section>

      <div className="summary-actions">
        <button className="outline-button" type="button" onClick={onClose}>Pick another moment</button>
        <ArrowButton onClick={onRestart}>Have another go</ArrowButton>
      </div>
    </section>
  </div>;
}

function ReadingCaption({ text, showHarakat }: { text: string; showHarakat: boolean }) {
  const displayText = withHarakat(text, showHarakat);
  const isArabic = containsArabic(displayText);

  return <p className={showHarakat ? "has-harakat" : undefined} lang={isArabic ? "ar" : undefined} dir={isArabic ? "rtl" : "ltr"}>{displayText}</p>;
}

function searchSuggestionIcon(scenarioId: string): "basket" | "fork" | "car" | "calendar" {
  if (scenarioId === "market") return "basket";
  if (scenarioId === "shawarma") return "fork";
  if (scenarioId === "taxi") return "car";
  return "calendar";
}

type LiveTutor = ReturnType<typeof useGeminiLiveTutor>;
type LiveTutorChildren = (live: LiveTutor) => ReactNode;

function GeminiLiveProvider({ children }: { children: LiveTutorChildren }) {
  return <>{children(useGeminiLiveTutor())}</>;
}

function LiveTutorProvider({ children }: { children: LiveTutorChildren }) {
  return <GeminiLiveProvider>{children}</GeminiLiveProvider>;
}

function HomeExperience({ live }: { live: LiveTutor }) {
  const { setTransliterationEnabled } = live;
  const [screen, setScreen] = useState<Screen>("home");
  const [selectedScenario, setSelectedScenario] = useState(0);
  const [showHint, setShowHint] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [selectedPracticeLevel, setSelectedPracticeLevel] = useState<PracticeLevel | "All">("All");
  const [canGoBackInScenarioRail, setCanGoBackInScenarioRail] = useState(false);
  const [practicePrompt, setPracticePrompt] = useState("");
  const [customPractice, setCustomPractice] = useState<Scenario | null>(null);
  const [promptIdeaIndex, setPromptIdeaIndex] = useState(0);
  const [promptIdeaCharacter, setPromptIdeaCharacter] = useState(0);
  const [isPromptIdeaDeleting, setIsPromptIdeaDeleting] = useState(false);
  const [isPromptFocused, setIsPromptFocused] = useState(false);
  const [showPreparation, setShowPreparation] = useState(false);
  const [preparationTab, setPreparationTab] = useState<"points" | "phrases">("points");
  const [expandedPreparationPoint, setExpandedPreparationPoint] = useState<number | null>(null);
  const [practiceSideTab, setPracticeSideTab] = useState<PracticeSideTab>("phrases");
  const [ambienceEnabled, setAmbienceEnabled] = useState(true);
  const showHarakat = useSyncExternalStore(subscribeToHarakatPreference, getHarakatPreference, () => false);
  const showTransliteration = useSyncExternalStore(subscribeToTransliterationPreference, getTransliterationPreference, () => false);
  const [showVoiceSettings, setShowVoiceSettings] = useState(false);
  const [showProfileMenu, setShowProfileMenu] = useState(false);
  const [entitlement, setEntitlement] = useState<Entitlement | null>(null);
  const [showBillingSettings, setShowBillingSettings] = useState(false);
  const [authState, setAuthState] = useState<AuthState>({ status: "loading" });
  const [isLocalPreviewSignedIn, setIsLocalPreviewSignedIn] = useState(false);
  const [isGuest, setIsGuest] = useState(false);
  const [showStudioSignIn, setShowStudioSignIn] = useState(false);
  const [studioSignInMode, setStudioSignInMode] = useState<"signin" | "signup">("signup");
  // True when the dialog opened because a guest pressed "Start practising".
  const [isStudioSignInPracticeGate, setIsStudioSignInPracticeGate] = useState(false);
  const [isTopbarScrolled, setIsTopbarScrolled] = useState(false);
  const [selectedDialect, setSelectedDialect] = useState<Dialect>("Palestinian Levantine");
  const [recapState, setRecapState] = useState<RecapState | null>(null);
  const [finishedTranscript, setFinishedTranscript] = useState<TranscriptItem[]>([]);
  const [isRecapOpen, setIsRecapOpen] = useState(false);
  // Keep the failed URL rather than a boolean so switching scenarios naturally
  // tries the new tutor video while retaining the still-image fallback.
  const [failedAvatarVideo, setFailedAvatarVideo] = useState<string | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const topicVideoRailRef = useRef<HTMLDivElement>(null);
  const ambienceRef = useRef<HTMLAudioElement>(null);
  const tutorAvatarVideoRef = useRef<HTMLVideoElement>(null);
  const sessionStartedAtRef = useRef<number | null>(null);
  const recapRequestRef = useRef(0);
  const active = customPractice ?? scenarios[selectedScenario];
  const authSession = authState.status === "ready" ? authState.session : null;
  const signedInUser = authSession?.user ?? (isLocalPreviewSignedIn ? { displayName: "Preview learner", email: "preview@local.sahra", fullName: "Preview learner" } : null);
  const canStartPractice = Boolean(authSession?.canStartPractice || isLocalPreviewSignedIn);

  // Tie events, errors and replays to the signed-in learner so a bug report
  // can be traced to what they actually did.
  const analyticsUserId = authSession?.user?.id;
  const analyticsEmail = authSession?.user?.email;
  useEffect(() => {
    if (analyticsUserId && analyticsEmail) identifyLearner(analyticsUserId, analyticsEmail);
  }, [analyticsUserId, analyticsEmail]);
  // The local "Preview learner", via the button or its cookie. Developer-only
  // settings (dialect, Gemini key) are shown to it and no one else.
  const isPreviewLearner = isLocalPreviewSignedIn || signedInUser?.email === "preview@local.sahra";

  const enableLocalPreview = async () => {
    const response = await fetch("/api/local-preview", { method: "POST" });
    if (!response.ok) throw new Error("Could not open the local preview.");
    setIsLocalPreviewSignedIn(true);
  };

  const refreshEntitlement = useCallback(async () => {
    if (!authSession?.user) return;
    try {
      const response = await fetch("/api/entitlement", { cache: "no-store" });
      if (!response.ok) return;
      setEntitlement(await response.json() as Entitlement);
    } catch {
      // The meter is informational; a failed refresh just leaves the last
      // known balance on screen rather than interrupting practice.
    }
  }, [authSession?.user]);

  useEffect(() => {
    const timer = window.setTimeout(() => { void refreshEntitlement(); }, 0);
    return () => window.clearTimeout(timer);
  }, [refreshEntitlement]);

  // Finishing a conversation refunds unused time, so re-read the balance as
  // soon as the server has settled it.
  useEffect(() => {
    const onSettled = () => { void refreshEntitlement(); };
    window.addEventListener(LIVE_SESSION_SETTLED_EVENT, onSettled);
    return () => window.removeEventListener(LIVE_SESSION_SETTLED_EVENT, onSettled);
  }, [refreshEntitlement]);
  const tutorVideoShouldPlay = screen === "practice" && (live.status === "speaking" || live.outputVolume > 0.05);
  const searchTerm = searchQuery.trim().toLowerCase();
  const matchingSearchScenarios = scenarios.filter((scenario) => !searchTerm || [scenario.title, scenario.subtitle, scenario.category, scenario.arabic, scenario.transliteration, scenario.mission, ...scenario.phrases.flatMap((phrase) => [phrase.arabic, phrase.transliteration, phrase.english])].some((value) => value.toLowerCase().includes(searchTerm)));
  const searchSuggestions = ["market", "shawarma", "taxi", "future-tense"]
    .map((id) => scenarios.find((scenario) => scenario.id === id))
    .filter((scenario): scenario is Scenario => Boolean(scenario));
  const visibleScenarios = scenarios.filter((scenario) => scenario.format !== "tense");
  const filteredScenarios = visibleScenarios.filter((scenario) => selectedPracticeLevel === "All" || scenario.level === selectedPracticeLevel);
  const tensePracticeScenarios = scenarios.filter((scenario) => scenario.format === "tense");
  const replyPrompts = useSuggestedReplies({
    scenario: active,
    dialect: selectedDialect,
    transcript: live.transcript,
    enabled: showHint && screen === "practice",
  });
  const showMorePracticeScenarios = () => {
    const rail = topicVideoRailRef.current;
    if (!rail) return;
    rail.scrollBy({ left: Math.max(220, rail.clientWidth * 0.72), behavior: "smooth" });
  };
  const showPreviousPracticeScenarios = () => {
    const rail = topicVideoRailRef.current;
    if (!rail) return;
    rail.scrollBy({ left: -Math.max(220, rail.clientWidth * 0.72), behavior: "smooth" });
  };

  useEffect(() => {
    if (practicePrompt || isPromptFocused) return undefined;
    const currentIdea = practiceIdeas[promptIdeaIndex];
    const atStart = promptIdeaCharacter === 0;
    const atEnd = promptIdeaCharacter === currentIdea.length;
    const delay = !isPromptIdeaDeleting && atEnd ? 1600 : isPromptIdeaDeleting && atStart ? 340 : isPromptIdeaDeleting ? 28 : 46;
    const timeout = window.setTimeout(() => {
      if (!isPromptIdeaDeleting && atEnd) {
        setIsPromptIdeaDeleting(true);
      } else if (isPromptIdeaDeleting && atStart) {
        setIsPromptIdeaDeleting(false);
        setPromptIdeaIndex((index) => (index + 1) % practiceIdeas.length);
      } else {
        setPromptIdeaCharacter((count) => count + (isPromptIdeaDeleting ? -1 : 1));
      }
    }, delay);
    return () => window.clearTimeout(timeout);
  }, [isPromptFocused, isPromptIdeaDeleting, practicePrompt, promptIdeaCharacter, promptIdeaIndex]);

  useEffect(() => {
    if (isSearchOpen) searchInputRef.current?.focus();
  }, [isSearchOpen]);

  useEffect(() => {
    const controller = new AbortController();

    const readSession = async () => {
      try {
        const response = await fetch("/api/auth/session", { cache: "no-store", signal: controller.signal });
        if (!response.ok) throw new Error("Could not check the current sign-in.");
        const session = await response.json() as AuthSession;
        if (!controller.signal.aborted) setAuthState({ status: "ready", session });
      } catch {
        if (!controller.signal.aborted) setAuthState({ status: "error" });
      }
    };

    void readSession();

    // The server route is the authority on who is signed in — it also covers
    // the local preview, which is not a Supabase session at all. Supabase
    // only tells us *when* to re-ask: on a token refresh, or a sign-in or
    // sign-out in another tab. Without this the UI keeps showing a session
    // that expired an hour ago until something forces a reload.
    if (!hasSupabaseConfig()) return () => controller.abort();

    let unsubscribe = () => {};
    try {
      const { data } = createSupabaseBrowserClient().auth.onAuthStateChange((event) => {
        if (event === "INITIAL_SESSION") return;
        void readSession();
      });
      unsubscribe = () => data.subscription.unsubscribe();
    } catch {
      // Misconfigured Supabase already surfaces through the fetch above.
    }

    return () => {
      controller.abort();
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    const updateTopbar = () => setIsTopbarScrolled(window.scrollY > 12);
    updateTopbar();
    window.addEventListener("scroll", updateTopbar, { passive: true });
    return () => window.removeEventListener("scroll", updateTopbar);
  }, []);

  useEffect(() => {
    const rail = topicVideoRailRef.current;
    if (!rail) return undefined;
    const updateRailControls = () => setCanGoBackInScenarioRail(rail.scrollLeft > 8);
    updateRailControls();
    rail.addEventListener("scroll", updateRailControls, { passive: true });
    return () => rail.removeEventListener("scroll", updateRailControls);
  }, [filteredScenarios.length]);

  useEffect(() => {
    setTransliterationEnabled(showTransliteration);
  }, [setTransliterationEnabled, showTransliteration]);

  useEffect(() => {
    const ambience = ambienceRef.current;
    if (!ambience) return undefined;

    const shouldPlay = screen === "practice" && !isRecapOpen && ambienceEnabled && !live.isPaused;
    const resume = () => {
      if (!document.hidden && shouldPlay) {
        ambience.muted = false;
        ambience.volume = active.ambience.volume;
        void ambience.play().catch(() => {
          // Browsers can require a fresh user gesture before playing audio.
        });
      }
    };
    const handleVisibilityChange = () => {
      if (document.hidden) {
        ambience.pause();
      } else {
        resume();
      }
    };

    if (shouldPlay) {
      resume();
    } else {
      ambience.pause();
      ambience.muted = true;
    }
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      ambience.pause();
    };
  }, [active.ambience.src, active.ambience.volume, ambienceEnabled, isRecapOpen, live.isPaused, screen]);

  useEffect(() => {
    const avatar = tutorAvatarVideoRef.current;
    if (!avatar) return;

    // Keep the recorded tutor at its native cadence. Continuously changing a
    // video's playback rate from the audio meter can make decoding visibly
    // judder, especially while the browser is also rendering the live UI.
    avatar.playbackRate = 1;
    if (tutorVideoShouldPlay) {
      void avatar.play().catch(() => {
        // A freshly mounted muted inline video is normally allowed to play;
        // leave the matching still frame visible if a browser blocks it.
      });
    } else {
      avatar.pause();
    }
  }, [active.avatarVideo, tutorVideoShouldPlay]);

  const sessionReady = live.status !== "connecting" && live.status !== "error" && live.status !== "idle";

  const leavePractice = (next: Screen, reopenPreparation = false) => {
    recapRequestRef.current += 1;
    live.stop();
    setShowVoiceSettings(false);
    setPracticeSideTab("phrases");
    setScreen(next);
    setIsRecapOpen(false);
    sessionStartedAtRef.current = null;
    setFinishedTranscript([]);
    if (reopenPreparation) {
      setPreparationTab("points");
      setShowPreparation(true);
    }
  };

  const requestSignIn = (isPracticeGate = false, mode: "signin" | "signup" = "signup") => {
    if (isLocalPreviewHost()) {
      void enableLocalPreview();
      return;
    }
    // Show sign-in over whatever the learner was doing. Sending them back to
    // the landing page loses the scenario they had just opened.
    setIsStudioSignInPracticeGate(isPracticeGate);
    setStudioSignInMode(mode);
    setShowStudioSignIn(true);
  };

  const signOut = async () => {
    const isLocalPreviewSession = isLocalPreviewSignedIn || authSession?.user?.email === "preview@local.sahra";
    try {
      if (isLocalPreviewSession) {
        const response = await fetch("/api/local-preview", { method: "DELETE" });
        if (!response.ok) throw new Error("Could not sign out of the local preview.");
      } else if (authSession?.user) {
        const { error } = await createSupabaseBrowserClient().auth.signOut();
        if (error) throw error;
      }
    } finally {
      resetAnalytics();
      setShowProfileMenu(false);
      setIsLocalPreviewSignedIn(false);
      setAuthState({ status: "ready", session: { user: null, canStartPractice: false } });
      window.location.replace("/");
    }
  };

  const beginPractice = (scenarioOverride = active) => {
    if (authState.status === "loading") return;
    if (!canStartPractice) {
      requestSignIn(true);
      return;
    }
    const practiceScenario = scenarioOverride;
    recapRequestRef.current += 1;
    sessionStartedAtRef.current = Date.now();
    setRecapState(null);
    setFinishedTranscript([]);
    setIsRecapOpen(false);
    setShowHint(true);
    setShowPreparation(false);
    setShowVoiceSettings(false);
    setPracticeSideTab("phrases");
    setScreen("practice");
    void live.start({
      scenarioId: practiceScenario.id,
      dialect: selectedDialect,
      level: practiceScenario.level,
      customPrompt: practiceScenario.customPrompt,
    }).finally(() => {
      // Starting a session reserves its credits, so the meter is stale until
      // we re-read the balance.
      void refreshEntitlement();
    });
  };

  const finishPractice = () => {
    const finishedAt = Date.now();
    const transcriptSnapshot = live.transcript.map((turn) => ({ ...turn }));
    const { segments: finalLearnerAudio, sessionId: liveSessionId } = live.takeFinalLearnerAudio();
    sendSessionToTuner(live.takeSessionRecording(), active);
    const initialRecap = buildSessionRecap({
      scenario: active,
      transcript: transcriptSnapshot,
      startedAt: sessionStartedAtRef.current,
      finishedAt,
    });
    const auditTranscript = transcriptSnapshot
      .filter((turn) => turn.isFinal && turn.arabic.trim())
      .slice(-40)
      .map((turn) => ({ role: turn.role, text: turn.arabic.trim() }));
    const requestId = recapRequestRef.current + 1;
    recapRequestRef.current = requestId;

    setFinishedTranscript(transcriptSnapshot);
    live.stop();
    setShowVoiceSettings(false);
    setPracticeSideTab("phrases");
    setIsRecapOpen(true);
    setRecapState({
      status: "loading",
      recap: initialRecap,
      transcriptCheckStatus: finalLearnerAudio.length ? "checking" : "unavailable",
    });

    if (!auditTranscript.length) {
      setRecapState({
        status: "unavailable",
        recap: initialRecap,
        error: "Finish a few spoken turns to unlock a fuller conversation recap.",
        transcriptCheckStatus: finalLearnerAudio.length ? "checking" : "unavailable",
      });
    }

    let verifiedLearnerTranscript = "";
    void (async () => {
      if (finalLearnerAudio.length) {
        try {
          // Sent in parts that each fit Vercel's 4.5 MB request limit. A
          // partial transcript would read as the learner skipping turns, so
          // any failed part drops the check.
          const parts: string[] = [];
          for (const [index, segment] of finalLearnerAudio.entries()) {
            const formData = new FormData();
            formData.append("audio", segment, `sahra-practice-${index + 1}.wav`);
            formData.append("scenarioId", active.id);
            if (active.customPrompt) formData.append("customPrompt", active.customPrompt);
            // The server only checks audio from a session the learner started.
            if (liveSessionId) formData.append("sessionId", liveSessionId);
            const response = await fetch("/api/final-transcript", { method: "POST", body: formData });
            const payload = await response.json() as { transcript?: string };
            if (!response.ok) throw new Error("Transcript check failed.");
            parts.push(payload.transcript?.trim() ?? "");
          }
          verifiedLearnerTranscript = parts.filter(Boolean).join("\n");
        } catch {
          // The live transcript remains available if this optional accuracy
          // pass cannot be completed.
        }
      }

      if (recapRequestRef.current !== requestId) return;
      const transcriptCheckStatus = verifiedLearnerTranscript ? "ready" : "unavailable" as const;
      setRecapState({
        status: auditTranscript.length ? "loading" : "unavailable",
        recap: buildSessionRecap({
          scenario: active,
          transcript: transcriptSnapshot,
          startedAt: sessionStartedAtRef.current,
          finishedAt,
          verifiedLearnerTranscript,
        }),
        verifiedLearnerTranscript: verifiedLearnerTranscript || undefined,
        transcriptCheckStatus,
        ...(!auditTranscript.length ? { error: "Finish a few spoken turns to unlock a fuller conversation recap." } : {}),
      });
      if (!auditTranscript.length) return;

      const response = await fetch("/api/lesson-audit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          scenarioId: active.id,
          customPrompt: active.customPrompt,
          transcript: auditTranscript,
          verifiedLearnerTranscript: verifiedLearnerTranscript || undefined,
        }),
      });
      const payload = await response.json() as { audit?: PedagogicalAudit; error?: string };
      if (!response.ok || !payload.audit) throw new Error(payload.error || "The conversation recap is unavailable right now.");
      if (recapRequestRef.current !== requestId) return;
      const nextRecap = buildSessionRecap({
        scenario: active,
        transcript: transcriptSnapshot,
        startedAt: sessionStartedAtRef.current,
        finishedAt,
        audit: payload.audit,
        verifiedLearnerTranscript,
      });
      setRecapState({
        status: "ready",
        recap: nextRecap,
        verifiedLearnerTranscript: verifiedLearnerTranscript || undefined,
        transcriptCheckStatus,
      });
    })().catch((error: unknown) => {
      if (recapRequestRef.current !== requestId) return;
      setRecapState({
        status: "unavailable",
        recap: buildSessionRecap({
          scenario: active,
          transcript: transcriptSnapshot,
          startedAt: sessionStartedAtRef.current,
          finishedAt,
          verifiedLearnerTranscript,
        }),
        error: error instanceof Error ? error.message : "The conversation recap is unavailable right now.",
        verifiedLearnerTranscript: verifiedLearnerTranscript || undefined,
        transcriptCheckStatus: verifiedLearnerTranscript ? "ready" : "unavailable",
      });
    });
  };

  const toggleHints = () => {
    const nextHintsVisible = !showHint;
    setShowHint(nextHintsVisible);
    if (nextHintsVisible) {
      setPracticeSideTab("phrases");
      setShowVoiceSettings(false);
    }
  };

  const openPreparation = (scenarioIndex = selectedScenario) => {
    const scenario = scenarios[scenarioIndex];
    setCustomPractice(null);
    setSelectedScenario(scenarioIndex);
    setPreparationTab("points");
    setExpandedPreparationPoint(null);
    setShowPreparation(true);
    if (scenario && canStartPractice) prewarmGeminiLiveRuntime();
  };

  const startPromptPractice = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const customScenario = createCustomPracticeScenario(practicePrompt);
    if (!customScenario) return;
    setCustomPractice(customScenario);
    setPracticePrompt("");
    beginPractice(customScenario);
  };

  const closeSearch = () => {
    setSearchQuery("");
    setIsSearchOpen(false);
  };

  const openSearch = () => {
    setShowProfileMenu(false);
    setSearchQuery("");
    setIsSearchOpen(true);
  };

  const selectSearchScenario = (scenario: Scenario) => {
    closeSearch();
    openPreparation(scenarios.findIndex((item) => item.id === scenario.id));
  };

  const movePracticeSideTab = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (!(["ArrowLeft", "ArrowRight", "Home", "End"] as string[]).includes(event.key)) return;
    event.preventDefault();
    const currentIndex = practiceSideTabs.indexOf(practiceSideTab);
    const nextIndex = event.key === "Home"
      ? 0
      : event.key === "End"
        ? practiceSideTabs.length - 1
        : (currentIndex + (event.key === "ArrowRight" ? 1 : -1) + practiceSideTabs.length) % practiceSideTabs.length;
    const nextTab = practiceSideTabs[nextIndex];
    setPracticeSideTab(nextTab);
    window.requestAnimationFrame(() => document.getElementById(`practice-${nextTab}-tab`)?.focus());
  };

  // Guests may browse the studio and scenario guides, but the shared
  // beginPractice guard keeps live voice sessions account-only.
  // The logo is home: the practise picker once signed in, but a guest has no
  // account home, so it takes them back to the landing page.
  const goToBrandHome = () => {
    setScreen("home");
    if (!signedInUser) {
      setIsGuest(false);
      window.scrollTo({ top: 0 });
    }
  };

  if (!signedInUser && !isGuest) {
    return <SahraAccessPage authState={authState} onLocalPreviewSignIn={enableLocalPreview} onContinueAsGuest={() => setIsGuest(true)} />;
  }

  if (screen === "practice") {
    const isE2ETestMode = isLocalE2ETestMode();
    const lastTutorTurn = [...live.transcript].reverse().find((item) => item.role === "tutor");
    const opening = active.opening;
    const caption = lastTutorTurn?.arabic
      || (live.status === "error" ? (live.error ?? "Couldn’t connect") : opening?.arabic ?? "Your tutor will start in a moment.");
    const transliteration = lastTutorTurn?.transliteration ?? (live.status === "error" ? "" : opening?.transliteration ?? "");
    const translation = lastTutorTurn?.english ?? (live.status === "error" ? "" : opening?.english ?? "");
    const translationPending = lastTutorTurn?.translationState === "pending" || Boolean(lastTutorTurn?.isFinal && containsArabic(lastTutorTurn.arabic) && !lastTutorTurn.english && !lastTutorTurn.translationState);
    const translationFailed = lastTutorTurn?.translationState === "failed";
    const tutorIsSpeaking = tutorVideoShouldPlay;
    // The speaking state is intentionally binary for the avatar surface. The
    // microphone dock remains level-responsive, while the tutor video and its
    // rings stay smooth instead of restyling on every audio-meter update.
    const tutorVoiceLevel = tutorIsSpeaking ? 1 : 0;
    const tutorVoiceStyle = {
      "--tutor-avatar-scale": (1.012 + tutorVoiceLevel * 0.018).toFixed(3),
      "--tutor-ring-scale": (1.075 + tutorVoiceLevel * 0.105).toFixed(3),
      "--tutor-ring-outer-scale": (1.16 + tutorVoiceLevel * 0.17).toFixed(3),
      "--tutor-ring-opacity": (0.24 + tutorVoiceLevel * 0.2).toFixed(3),
      "--tutor-ring-outer-opacity": (0.14 + tutorVoiceLevel * 0.14).toFixed(3),
    } as CSSProperties;
    const dockVoiceLevel = Math.min(1, Math.max(0, (live.inputVolume - 0.016) / 0.18));
    const dockIsSpeaking = live.status === "listening" && !live.isMuted && dockVoiceLevel > 0.035;
    const dockVoiceStyle = {
      "--voice-level": dockVoiceLevel.toFixed(3),
      "--voice-ring-scale": (1.022 + dockVoiceLevel * 0.034).toFixed(3),
      "--voice-ring-outer-scale": (1.048 + dockVoiceLevel * 0.052).toFixed(3),
      "--voice-ring-opacity": (0.48 + dockVoiceLevel * 0.24).toFixed(3),
      "--voice-ring-outer-opacity": (0.34 + dockVoiceLevel * 0.18).toFixed(3),
    } as CSSProperties;
    const statusLabel = live.status === "paused"
      ? "Taking a breather"
      : live.status === "connecting"
        ? "Connecting"
        : live.status === "error"
          ? "Couldn’t connect"
          : live.status === "listening"
            ? "Listening"
            : live.status === "speaking"
              ? "Tutor speaking"
              : live.isMuted
                ? "Mic off"
                : "Live practice";

    return (
      <main className="voice-orb-shell" data-testid={isE2ETestMode ? "e2e-live-session" : undefined} data-status={isE2ETestMode ? live.status : undefined}>
        {isE2ETestMode && <output data-testid="e2e-live-transcript" hidden>{JSON.stringify(live.transcript)}</output>}
        <audio key={active.ambience.src} ref={ambienceRef} src={active.ambience.src} autoPlay loop muted preload="auto" aria-hidden="true" />
        <header className="voice-orb-header"><button type="button" onClick={() => leavePractice("home", true)}><Icon name="back" /> Back to scenario</button><div><span><i className={live.status === "live" || live.status === "paused" ? "is-connected" : ""} />{statusLabel}</span></div><button type="button" onClick={finishPractice}>Finish</button></header>

        <section className="voice-orb-stage" aria-label="Live Arabic practice">
          <div className="voice-orb-practice-layout">
          <section className="voice-orb-focus">
            <div className="voice-orb-frame">
              <div className={`voice-tutor-orb ${tutorIsSpeaking ? "is-speaking" : ""}`} style={tutorVoiceStyle} role="img" aria-label={`${active.tutorRole}, ${statusLabel.toLowerCase()}`}>
                <div className="voice-tutor-orb-media">
                  {/* eslint-disable-next-line @next/next/no-img-element -- local scenario poster is the matching fallback for the preview video */}
                  <img className="voice-tutor-orb-image voice-tutor-orb-fallback" src={getScenarioPreviewThumbnail(active)} alt="" />
                  {active.avatarVideo && failedAvatarVideo !== active.avatarVideo && <video key={active.avatarVideo} ref={tutorAvatarVideoRef} className="voice-tutor-orb-image voice-tutor-orb-video" src={active.avatarVideo} style={{ objectPosition: active.previewPosition }} muted loop playsInline preload="auto" aria-hidden="true" onError={() => setFailedAvatarVideo(active.avatarVideo ?? null)} />}
                  <div className="voice-tutor-talking-bar" aria-hidden="true"><i /><i /><i /><i /><i /></div>
                </div>
              </div>
            </div>
            <article className="voice-orb-prompt-card">
              <div className="voice-orb-turn">
                <ReadingCaption text={caption} showHarakat={showHarakat} />
                <Translit text={transliteration} enabled={showTransliteration} />
                <Meaning english={translation} pending={translationPending} failed={translationFailed} onRetry={lastTutorTurn ? () => live.retryTranslation(lastTutorTurn.id) : undefined} />
              </div>
            </article>
            {active.customPrompt && <p className="voice-orb-topic">Talk about: {active.customPrompt}</p>}
          </section>
          <aside className="voice-orb-side-panel" aria-label="Practice help">
            <div className="voice-orb-side-tabs" role="tablist" aria-label="Practice help" aria-orientation="horizontal">
              <button id="practice-phrases-tab" type="button" role="tab" tabIndex={practiceSideTab === "phrases" ? 0 : -1} aria-selected={practiceSideTab === "phrases"} aria-controls="practice-phrases-panel" className={practiceSideTab === "phrases" ? "is-active" : ""} onClick={() => setPracticeSideTab("phrases")} onKeyDown={movePracticeSideTab}>Phrases</button>
              <button id="practice-goals-tab" type="button" role="tab" tabIndex={practiceSideTab === "goals" ? 0 : -1} aria-selected={practiceSideTab === "goals"} aria-controls="practice-goals-panel" className={practiceSideTab === "goals" ? "is-active" : ""} onClick={() => setPracticeSideTab("goals")} onKeyDown={movePracticeSideTab}>What to cover</button>
            </div>
            <section className="voice-orb-side-panel-body" id="practice-phrases-panel" role="tabpanel" aria-labelledby="practice-phrases-tab" hidden={practiceSideTab !== "phrases"}>
              {showHint ? (
                <div className="voice-orb-prompt-list">
                  {replyPrompts.map((prompt) => (
                    <button
                      className="voice-orb-prompt"
                      type="button"
                      disabled={!sessionReady || live.isPaused}
                      key={`${prompt.arabic}-${prompt.english}`}
                      onClick={() => live.sendPhrase(prompt.arabic, prompt.english, prompt.transliteration)}
                    >
                      <strong className={showHarakat ? "has-harakat" : undefined} lang="ar" dir="rtl">{withHarakat(prompt.arabic, showHarakat)}</strong>
                      <small>{prompt.english}</small>
                    </button>
                  ))}
                </div>
              ) : <p className="voice-orb-side-empty">Hints are off. Turn them on in settings whenever you want a nudge.</p>}
            </section>
            <section className="voice-orb-side-panel-body is-goals" id="practice-goals-panel" role="tabpanel" aria-labelledby="practice-goals-tab" hidden={practiceSideTab !== "goals"}>
              <ol className="voice-goal-list">
                {active.discussionPoints.map((point) => <li key={point}>{point}</li>)}
              </ol>
            </section>
          </aside>
          </div>
        </section>

        <footer className="voice-orb-controls" aria-label="Practice controls">
          <div className={`voice-orb-dock ${dockIsSpeaking ? "is-speaking" : ""}`} style={dockVoiceStyle}>
            {showVoiceSettings && <section className="voice-settings-popover" id="voice-settings-popover" role="dialog" aria-label="Practice settings"><div><span>Practice settings</span><button type="button" onClick={() => setShowVoiceSettings(false)} aria-label="Close practice settings"><Icon name="close" /></button></div><button type="button" aria-pressed={showHint} onClick={toggleHints}><span>Hints</span><strong>{showHint ? "On" : "Off"}</strong></button><button type="button" aria-pressed={showHarakat} onClick={() => updateHarakatPreference(!showHarakat)}><span>Vowel marks (harakat)</span><strong>{showHarakat ? "On" : "Off"}</strong></button><button type="button" aria-pressed={showTransliteration} onClick={() => { const enabled = !showTransliteration; updateTransliterationPreference(enabled); setTransliterationEnabled(enabled); }}><span>Transliteration</span><strong>{showTransliteration ? "On" : "Off"}</strong></button><button type="button" onClick={() => setAmbienceEnabled((enabled) => !enabled)}><span>{active.ambience.label}</span><strong>{ambienceEnabled ? "On" : "Off"}</strong></button></section>}
            <button className={`voice-orb-dock-button ${showVoiceSettings ? "is-active" : ""}`} type="button" onClick={() => setShowVoiceSettings((open) => !open)} aria-label="Practice settings" aria-controls="voice-settings-popover" aria-expanded={showVoiceSettings}><GearSixIcon className="dock-control-icon" weight="regular" aria-hidden="true" /></button>
            <button className="voice-orb-dock-button voice-orb-dock-pause" type="button" onClick={() => live.setPaused(!live.isPaused)} disabled={!sessionReady && live.status !== "paused"} aria-label={live.isPaused ? "Keep going" : "Take a breather"}>{live.isPaused ? <PlayIcon className="dock-control-icon" weight="regular" aria-hidden="true" /> : <PauseIcon className="dock-control-icon" weight="regular" aria-hidden="true" />}</button>
            <button className={`voice-orb-dock-mic ${!live.isMuted && sessionReady ? "is-listening" : ""} ${live.isMuted ? "is-muted" : ""}`} type="button" onClick={() => live.setMuted(!live.isMuted)} disabled={!sessionReady || live.isPaused} aria-label={live.isMuted ? "Unmute microphone" : "Mute microphone"}>{live.isMuted ? <MicrophoneSlashIcon className="dock-control-icon" weight="regular" aria-hidden="true" /> : <MicrophoneIcon className="dock-control-icon" weight="regular" aria-hidden="true" />}</button>
          </div>
        </footer>
        {live.endReason && <PracticeEndedModal
          reason={live.endReason}
          periodStart={entitlement?.periodStart ?? null}
          onClose={() => { live.clearEndReason(); leavePractice("home"); }}
          onRestart={() => { live.clearEndReason(); beginPractice(); }}
        />}
        {isRecapOpen && <SessionRecapModal recap={recapState?.recap ?? null} transcript={finishedTranscript} verifiedLearnerTranscript={recapState?.verifiedLearnerTranscript} transcriptCheckStatus={recapState?.transcriptCheckStatus} tutorRole={active.tutorRole} showHarakat={showHarakat} showTransliteration={showTransliteration} onClose={() => leavePractice("home")} onRestart={() => beginPractice()} />}
      </main>
    );
  }

  return (
    <main className="studio-app video-studio-app">
      <header className={`studio-topbar video-studio-topbar${isTopbarScrolled ? " is-scrolled" : ""}`}>
        <button className="studio-brand video-studio-brand" type="button" onClick={goToBrandHome} aria-label="Go to Sahara Studio">
          <SahraLogoMark compact /><span>Sahara Studio</span>
        </button>
        <div className="studio-tools">
          <button className="round-tool global-search-trigger" type="button" onClick={openSearch} aria-label="Search practice ideas" aria-controls="practice-search-modal" aria-expanded={isSearchOpen}><Icon name="search" /></button>
          <button type="button" className="round-tool" aria-label="Notifications"><Icon name="bell" /></button>
          {signedInUser ? <div className="profile-menu">
            <button type="button" className="studio-avatar" aria-label="Open learner profile" aria-expanded={showProfileMenu} aria-controls="learner-profile-menu" aria-haspopup="dialog" onClick={() => setShowProfileMenu((open) => !open)}>{accountInitials(signedInUser.displayName)}</button>
            {showProfileMenu && <section className="profile-menu-popover" id="learner-profile-menu" role="dialog" aria-label="Learner profile">
              <div className="profile-menu-summary"><span>{accountInitials(signedInUser.displayName)}</span><div><strong>{signedInUser.displayName}</strong><small>{signedInUser.email}</small></div></div>
              <CreditMeter entitlement={entitlement} isUnmetered={isLocalPreviewSignedIn} />
              {/* Developer settings: the local Preview learner only. Learners
                  don't choose a dialect yet, and the Gemini key is ours. */}
              {isPreviewLearner && <>
                <label className="profile-dialect-select"><span>Dialect</span><select value={selectedDialect} onChange={(event) => { if (isDialect(event.target.value)) setSelectedDialect(event.target.value); }} aria-label="Preferred Arabic dialect"><option>Palestinian Levantine</option></select></label>
                <button className="profile-billing-button" type="button" onClick={() => { setShowProfileMenu(false); setShowBillingSettings(true); }}>Billing &amp; API <Icon name="arrow" /></button>
              </>}
              <button className="profile-sign-out" type="button" onClick={signOut}>Sign out</button>
            </section>}
          </div> : authState.status === "loading" ? <span className="studio-account-status">Checking account…</span> : <button className="studio-sign-in" type="button" onClick={() => requestSignIn(false, "signin")}>Sign in</button>}
        </div>
      </header>

      <section className="studio-main video-studio-main">
        <div className="studio-content video-studio-content">
          <div className="studio-heading-row video-heading-row">
            <div><h1>Let’s practise</h1><p>For the moments you’ll actually have.</p></div>
          </div>

          <section className="practice-prompt" aria-label="Start a practice">
            <div className="prompt-texture" aria-hidden="true" />
            <form className="prompt-composer" onSubmit={startPromptPractice}>
              {!practicePrompt && !isPromptFocused && <span className="prompt-idea" aria-hidden="true">{practiceIdeas[promptIdeaIndex].slice(0, promptIdeaCharacter)}<span className="prompt-idea-caret" /></span>}
              <input value={practicePrompt} maxLength={280} onChange={(event) => setPracticePrompt(event.target.value)} onFocus={() => setIsPromptFocused(true)} onBlur={() => setIsPromptFocused(false)} placeholder="" aria-label="Describe the conversation you want to practise" />
              <div><button type="submit" disabled={!practicePrompt.trim()}>Start conversation</button></div>
            </form>
          </section>

          <section className="topic-video-section" aria-labelledby="practice-scenarios-heading">
            <div className="video-section-heading"><div><h2 id="practice-scenarios-heading">Pick a moment</h2></div></div>
            <div className="practice-category-filter-bar" role="group" aria-label="Filter practice by level">
              {practiceLevelFilters.map((filter) => <button type="button" key={filter.value} className={selectedPracticeLevel === filter.value ? "active" : ""} aria-pressed={selectedPracticeLevel === filter.value} onClick={() => setSelectedPracticeLevel(filter.value)}>{filter.label}</button>)}
            </div>
            {filteredScenarios.length ? <div className="topic-video-rail-wrap">
              <div className="video-topic-rail" id="practice-scenarios-rail" ref={topicVideoRailRef} onScroll={(event) => setCanGoBackInScenarioRail(event.currentTarget.scrollLeft > 8)} aria-live="polite">
                {filteredScenarios.map((scenario) => {
                  const scenarioIndex = scenarios.findIndex((item) => item.id === scenario.id);
                  return <article className="topic-video" key={scenario.id}>
                    <button className={`topic-video-poster ${scenario.previewVideo ? "has-video-preview" : ""}`} style={scenario.previewVideo ? undefined : { backgroundImage: `url(${scenario.image})` }} type="button" onClick={() => openPreparation(scenarioIndex)} aria-label={`Open ${scenario.title} practice`}>
                      <ScenarioVideoPreview scenario={scenario} placement="card" isHidden={showPreparation} />
                      <span className="video-sheen" />
                      <span className="topic-video-hover-scrim" aria-hidden="true" />
                      <span className="topic-video-cta" aria-hidden="true">Practise now</span>
                    </button>
                    <button className="topic-video-label" type="button" onClick={() => openPreparation(scenarioIndex)}><strong>{scenario.title}</strong><small>{scenario.subtitle}</small></button>
                  </article>;
                })}
              </div>
              {canGoBackInScenarioRail && <button className="topic-video-rail-previous" type="button" onClick={showPreviousPracticeScenarios} aria-label="Show previous practice scenarios" aria-controls="practice-scenarios-rail"><Icon name="chevron" /></button>}
              <button className="topic-video-rail-next" type="button" onClick={showMorePracticeScenarios} aria-label="Show more practice scenarios" aria-controls="practice-scenarios-rail"><Icon name="chevron" /></button>
            </div> : <div className="empty-library"><Icon name="search" /><p>Nothing matches that just yet.</p><button type="button" onClick={() => setSelectedPracticeLevel("All")}>Show all levels</button></div>}
          </section>

          <section className="tense-practice-section" aria-labelledby="tense-practice-heading">
            <div className="tense-practice-heading"><div><h2 id="tense-practice-heading">Past, present and future</h2></div></div>
            <div className="tense-practice-grid">
              {tensePracticeScenarios.map((scenario) => {
                const scenarioIndex = scenarios.findIndex((item) => item.id === scenario.id);
                return <button className={`tense-practice-card tense-${scenario.tense?.toLowerCase()}`} type="button" key={scenario.id} onClick={() => openPreparation(scenarioIndex)} aria-label={`Practise ${scenario.title.toLowerCase()}`}>
                  <span className="tense-practice-media">
                    <span className="tense-practice-thumbnail" style={{ backgroundImage: `url(${scenario.thumbnail ?? scenario.image})` }} aria-hidden="true" />
                  </span>
                  <span className="tense-practice-copy"><strong>{scenario.title}</strong><small>{scenario.subtitle}</small></span>
                </button>;
              })}
            </div>
          </section>

        </div>
      </section>
      <footer className="studio-footer">
        <div className="studio-footer-inner">
          <button className="studio-footer-brand" type="button" onClick={goToBrandHome} aria-label="Go to Sahara Studio">
            <SahraLogoMark compact />
            <span>Sahara Studio</span>
          </button>
          <p>Real Arabic for the moments that matter.</p>
          <div className="studio-footer-meta">
            <span>Arabic</span>
            <span>© 2026 Sahara Studio</span>
          </div>
        </div>
      </footer>
      {isSearchOpen && <div className="search-modal-overlay" onClick={closeSearch}>
        <section className="search-modal" id="practice-search-modal" role="dialog" aria-modal="true" aria-label="Search practice ideas" onClick={(event) => event.stopPropagation()}>
          <header className="search-modal-header">
            <div className="search-modal-field">
              <Icon name="search" />
              <input ref={searchInputRef} value={searchQuery} onChange={(event) => setSearchQuery(event.target.value)} onKeyDown={(event) => { if (event.key === "Escape") closeSearch(); }} aria-label="Search practice ideas" placeholder="Search coffee, market, taxi…" />
            </div>
            <button className="search-modal-close" type="button" onClick={closeSearch} aria-label="Close search"><Icon name="close" /></button>
          </header>
          <div className="search-modal-content">
            {searchTerm && <section className="search-results" aria-live="polite" aria-label="Search results">
              <div className="search-section-heading"><h3>Matches</h3><span>{matchingSearchScenarios.length}</span></div>
              {matchingSearchScenarios.length ? <div className="search-result-list">
                {matchingSearchScenarios.map((scenario) => <button className="search-result" type="button" key={scenario.id} onClick={() => selectSearchScenario(scenario)}><span className="search-result-level">{plainCategoryName[scenario.category]}</span><span className="search-result-copy"><strong>{scenario.title}</strong><small>{scenario.subtitle}</small></span><strong className="search-result-arabic" lang="ar" dir="rtl">{scenario.arabic}</strong><Icon name="arrow" /></button>)}
              </div> : <p className="search-empty">Nothing yet — try a place, a person or something you need to do.</p>}
            </section>}
            {!searchTerm && <section className="search-suggestions" aria-labelledby="practice-ideas-title">
              <div className="search-section-heading"><div><p>Need a nudge?</p><h3 id="practice-ideas-title">Ideas to practise</h3></div></div>
              <div className="search-suggestion-grid">
                {searchSuggestions.map((scenario) => <button className="search-suggestion" type="button" key={scenario.id} onClick={() => selectSearchScenario(scenario)}><span className="search-suggestion-icon"><Icon name={searchSuggestionIcon(scenario.id)} /></span><span className="search-suggestion-copy"><span>{plainCategoryName[scenario.category]}</span><strong>{scenario.title}</strong><small>{scenario.subtitle}</small></span></button>)}
              </div>
            </section>}
          </div>
        </section>
      </div>}
      {showBillingSettings && <GeminiBillingDialog onClose={() => setShowBillingSettings(false)} />}
      {showPreparation && <div className="preparation-overlay" onClick={() => setShowPreparation(false)}>
        <section className="preparation-modal" role="dialog" aria-modal="true" aria-labelledby="preparation-modal-title" onClick={(event) => event.stopPropagation()}>
          <div className="preparation-modal-bar">
            <span>Practise preview</span>
            <button type="button" onClick={() => setShowPreparation(false)} aria-label="Close setup"><Icon name="close" /></button>
          </div>

          <div className="preparation-modal-hero">
            <div className="preparation-briefing-grid">
              <div className={`preparation-art${active.previewVideo ? " has-video-preview" : ""}`} style={{ backgroundImage: `url(${getScenarioPreviewThumbnail(active)})` }}>
                <ScenarioVideoPreview key={active.id} scenario={active} placement="preparation" />
                <div className="preparation-art-copy"><div className="preparation-art-arabic"><strong lang="ar" dir="rtl">{active.arabic}</strong></div><div className="preparation-art-title"><h2 id="preparation-modal-title">{active.title}</h2></div><p>{active.mission}</p><ArrowButton onClick={() => beginPractice()} className="preparation-art-start">Start practising</ArrowButton></div>
              </div>
              <aside className="preparation-tutor-card">
                <p>Your guide and plan</p>
                <h3>{active.tutorRole}</h3>
                <p className="preparation-guide-intro">{active.guideIntro}</p>
                <div className="preparation-mission preparation-guide-goal"><div><p>Your goal</p><strong>{active.mission}</strong></div></div>
                <section className="preparation-details preparation-details-switcher">
                  <div className="preparation-tabs" role="tablist" aria-label="Practice details">
                    <button type="button" role="tab" id="preparation-points-tab" aria-selected={preparationTab === "points"} aria-controls="preparation-points-panel" className={preparationTab === "points" ? "active" : ""} onClick={() => setPreparationTab("points")}>What to cover</button>
                    <button type="button" role="tab" id="preparation-phrases-tab" aria-selected={preparationTab === "phrases"} aria-controls="preparation-phrases-panel" className={preparationTab === "phrases" ? "active" : ""} onClick={() => setPreparationTab("phrases")}>Phrases to use</button>
                  </div>
                  <section id="preparation-points-panel" role="tabpanel" aria-labelledby="preparation-points-tab" hidden={preparationTab !== "points"} className="preparation-tab-panel">
                    <ol className="preparation-points">{active.discussionPoints.map((point, index) => {
                      const isExpanded = expandedPreparationPoint === index;
                      const helperId = `preparation-point-${active.id}-${index}`;
                      const phrasesForPoint = (active.phraseGroups[index] ?? active.phrases.map((_, phraseIndex) => phraseIndex)).map((phraseIndex) => active.phrases[phraseIndex]);
                      return <li key={point} className={isExpanded ? "is-expanded" : ""}>
                        <button type="button" className="preparation-point-toggle" aria-expanded={isExpanded} aria-controls={helperId} onClick={() => setExpandedPreparationPoint((open) => open === index ? null : index)}>
                          <span className="preparation-point-number">{String(index + 1).padStart(2, "0")}</span>
                          <span className="preparation-point-copy">{point}</span>
                          <Icon name="chevron" />
                        </button>
                        <div className="preparation-point-helper" id={helperId} aria-hidden={!isExpanded}>
                          <div>
                            <div className="preparation-point-phrase-list">
                              {phrasesForPoint.map((phrase) => <article key={phrase.arabic}>
                                <div className="preparation-point-phrase-script"><strong lang="ar" dir="rtl">{phrase.arabic}</strong></div>
                                <small>{phrase.english}</small>
                              </article>)}
                            </div>
                          </div>
                        </div>
                      </li>;
                    })}</ol>
                  </section>
                  <section id="preparation-phrases-panel" role="tabpanel" aria-labelledby="preparation-phrases-tab" hidden={preparationTab !== "phrases"} className="preparation-tab-panel preparation-phrases">
                    <div className="preparation-phrase-list" role="list">
                      {active.phrases.map((phrase) => <article className="preparation-phrase" key={phrase.arabic} role="listitem"><div className="preparation-phrase-script"><strong lang="ar" dir="rtl">{phrase.arabic}</strong><Translit text={phrase.transliteration} enabled={showTransliteration} /></div><p>{phrase.english}</p></article>)}
                    </div>
                  </section>
                </section>
              </aside>
            </div>
          </div>
        </section>
      </div>}
      {showStudioSignIn && <SignInModal
        onClose={() => setShowStudioSignIn(false)}
        onContinueAsGuest={() => setShowStudioSignIn(false)}
        onLocalPreviewSignIn={enableLocalPreview}
        isPracticeGate={isStudioSignInPracticeGate}
        mode={studioSignInMode}
      />}
    </main>
  );
}

export default function Home() {
  return <LiveTutorProvider>
    {(live) => <HomeExperience live={live} />}
  </LiveTutorProvider>;
}
