import { existsSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { createCustomPracticeScenario, MAX_CUSTOM_PRACTICE_PROMPT_LENGTH } from "../app/custom-practice";
import { AdaptiveNoiseGate, PcmSessionBuffer, uint8ToBase64 } from "../app/live/pcm";
import { getE2ETutorReply } from "../app/live/e2e-conversations";
import { mergeSpeech, replaceUnfinalTranscript } from "../app/live/useGeminiLiveTutor";
import { parsePedagogicalAudit, redactSensitiveText } from "../app/pedagogy-audit";
import { BANK_SAFE_FALLBACK, findPhraseTurnRepair, hasUnsafeBankCardClaim } from "../app/phrase-turn-guard";
import { getScenarioSimulationDetails, scenarios } from "../app/scenarios";
import { buildSessionRecap, canCelebrateRecap, formatPracticeTime, getConfidenceBand } from "../app/session-recap";
import { buildLearnerSuggestionGrounding, buildLiveConnectConfig, buildScenarioGroundingPolicy, buildTutorInstruction, getLocalActivityEndDelayMs, getScenarioRoleOwnership, isClosingLearnerTurn } from "../app/tutor";

const accessPageTestTitles = new Set([
  "keeps the hotel reservation conversation contained from mobile to ultrawide",
  "cycles the product preview through market, coffee and taxi scenarios",
  "keeps tutor circles out of the landing-page copy at every responsive width",
  "loads all six tutor-circle entrances in order on mobile",
  "honours reduced-motion for every animated homepage treatment",
  "requires a valid email before enabling the Sahra sign-in link",
  "words the dialog for returning learners when they press Sign in",
  "shows an email icon and a check-your-inbox message once the sign-in link is sent",
  "lets a learner resend the sign-in email once Supabase's 60-second limit has passed",
  "centres Sami exactly inside both live-practice signal rings",
  "only animates the hotel preview mic while Nadia is speaking",
  "tells a guest why voice practice needs an account and lets them keep browsing",
  "plays the hotel conversation one message at a time",
  "shows the whole hotel conversation at once under reduced motion",
  "spreads the desktop hero across the full page column",
]);

test.beforeEach(async ({ context }, testInfo) => {
  if (accessPageTestTitles.has(testInfo.title)) return;
  // Use the app's real development-only preview auth instead of headers that
  // production authentication intentionally ignores.
  await context.addCookies([{
    name: "sahra_local_preview",
    value: "1",
    url: "http://localhost:4527",
    httpOnly: true,
    sameSite: "Lax",
  }]);
});

// A click that lands before React hydrates does nothing, so retry until the
// dialog opens.
async function openAccessDialog(button: Locator, dialog: Locator) {
  await expect(async () => {
    await button.click();
    await expect(dialog).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 20_000 });
}

async function openPreparation(page: Page, scenario: string) {
  await page.goto("/");
  // Video previews can keep the page busy after the server markup appears.
  // Wait for React handlers before clicking an interactive lesson card.
  await page.waitForTimeout(500);
  await page.getByRole("button", { name: `Open ${scenario} practice` }).click();
}

async function startTestSession(page: Page, query = "") {
  await page.goto(`/?e2e=1${query}`);
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Open Get a ticket practice" }).click();
  await expect(page.getByRole("dialog", { name: "Get a ticket" })).toBeVisible();
  await page.getByRole("button", { name: "Start practising" }).click();
  return page.getByTestId("e2e-live-session");
}

async function openLivePhrases(page: Page) {
  const phrasesTab = page.getByRole("tab", { name: "Phrases" });
  await phrasesTab.click();
  await expect(phrasesTab).toHaveAttribute("aria-selected", "true");
}

test("wraps the final gated microphone buffer as a WAV and clears it after use", async () => {
  const buffer = new PcmSessionBuffer(64);
  buffer.appendBase64(uint8ToBase64(new Uint8Array([1, 0, 255, 127])), true);

  const [wav, ...rest] = buffer.takeWavBlobs();
  expect(rest).toEqual([]);
  expect(wav.type).toBe("audio/wav");
  expect(wav.size).toBe(48);
  const bytes = new Uint8Array(await wav.arrayBuffer());
  expect(new TextDecoder().decode(bytes.slice(0, 4))).toBe("RIFF");
  expect(new TextDecoder().decode(bytes.slice(8, 12))).toBe("WAVE");
  expect([...bytes.slice(44)]).toEqual([1, 0, 255, 127]);
  expect(buffer.takeWavBlobs()).toEqual([]);
});

// 40 ms of 16 kHz 16-bit mono, like one MicCapture chunk.
const CHUNK_BYTES = 1_280;
const chunk = (value: number) => uint8ToBase64(new Uint8Array(CHUNK_BYTES).fill(value));

test("keeps at most 0.6 s of each pause in the final audio", async () => {
  const buffer = new PcmSessionBuffer();
  buffer.appendBase64(chunk(1), true);
  for (let index = 0; index < 100; index += 1) buffer.appendBase64(chunk(0), false);
  buffer.appendBase64(chunk(2), true);

  const [wav] = buffer.takeWavBlobs();
  // Two speech chunks plus 0.6 s (19,200 bytes) of the 4 s pause.
  expect(wav.size).toBe(44 + CHUNK_BYTES * 2 + 19_200);
});

test("splits long sessions into upload-sized WAVs at pauses", async () => {
  const buffer = new PcmSessionBuffer();
  const turn = () => {
    for (let index = 0; index < 50; index += 1) buffer.appendBase64(chunk(index % 2 ? 3 : 5), true);
    for (let index = 0; index < 20; index += 1) buffer.appendBase64(chunk(0), false);
  };
  for (let index = 0; index < 6; index += 1) turn();

  const turnBytes = CHUNK_BYTES * 50 + 19_200;
  const wavs = buffer.takeWavBlobs(44 + turnBytes * 2.5);
  expect(wavs.length).toBe(3);
  expect(wavs.every((wav) => wav.size <= 44 + turnBytes * 2.5)).toBe(true);
  const pcmTotal = wavs.reduce((sum, wav) => sum + wav.size - 44, 0);
  expect(pcmTotal).toBe(turnBytes * 6);
  // Each part after the first starts in the middle of a pause, not mid-word.
  for (const wav of wavs.slice(1)) {
    const firstBytes = new Uint8Array(await wav.slice(44, 44 + 8).arrayBuffer());
    expect([...firstBytes]).toEqual([0, 0, 0, 0, 0, 0, 0, 0]);
  }
});

async function runConversationLoop(page: Page, scenario: string, turns: number) {
  await page.goto("/?e2e=1", { waitUntil: "domcontentloaded" });
  // The native video previews can keep the load event open, so wait for the
  // client app to hydrate before exercising its React click handlers.
  await page.waitForTimeout(500);
  await page.getByRole("button", { name: `Open ${scenario} practice` }).click();
  await page.getByRole("button", { name: "Start practising" }).click();
  await expect(page.getByTestId("e2e-live-session")).toHaveAttribute("data-status", "live");
  await openLivePhrases(page);

  const readTranscript = async () => JSON.parse(await page.getByTestId("e2e-live-transcript").textContent() || "[]") as Array<{ arabic: string }>;
  await expect.poll(readTranscript).toHaveLength(1);
  for (let turn = 0; turn < turns; turn += 1) {
    await page.locator(".voice-orb-prompt").first().click();
    await expect.poll(readTranscript).toHaveLength((turn + 1) * 2 + 1);
  }

  return readTranscript();
}

test("keeps every phrase-group reference within its lesson library", () => {
  for (const scenario of scenarios) {
    for (const phraseGroup of scenario.phraseGroups) {
      for (const phraseIndex of phraseGroup) {
        expect(phraseIndex).toBeGreaterThanOrEqual(0);
        expect(phraseIndex).toBeLessThan(scenario.phrases.length);
      }
    }
  }
});

test("ships local Sora preview videos and reuses each one for its live tutor", () => {
  for (const scenario of scenarios) {
    expect(scenario.previewVideo, `${scenario.id} needs a video preview`).toMatch(/^\/videos\/.+\.mp4$/);
    expect(existsSync(join(process.cwd(), "public", scenario.previewVideo!)), `${scenario.id} preview should exist locally`).toBe(true);
    expect(scenario.avatarVideo, `${scenario.id} live tutor should match its preview`).toBe(scenario.previewVideo);
    expect(existsSync(join(process.cwd(), "public", scenario.avatarVideo!)), `${scenario.id} avatar should exist locally`).toBe(true);
  }
});

test("uses the scenario video for the live tutor and only starts it while the tutor speaks", async ({ page }) => {
  await page.goto("/?e2e=1", { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(500);
  await page.getByRole("button", { name: "Open Market run practice" }).click();
  await page.getByRole("button", { name: "Start practising" }).click();

  const avatar = page.locator(".voice-tutor-orb video.voice-tutor-orb-image");
  await expect(avatar).toHaveAttribute("src", "/videos/market-run-preview.mp4");
  await expect(avatar).toHaveAttribute("loop", "");
  await expect(avatar).toHaveJSProperty("muted", true);
  await expect(avatar).toHaveJSProperty("paused", true);
});

test("turns a learner topic into a bounded custom Palestinian Arabic scene", () => {
  const prompt = "Say hello to a new neighbour and ask where the nearest bakery is";
  const scenario = createCustomPracticeScenario(prompt);

  expect(scenario).toMatchObject({ id: "custom-practice", customPrompt: prompt, subtitle: prompt });
  expect(buildTutorInstruction(scenario!, "Palestinian Levantine")).toContain(`<TOPIC>${prompt}</TOPIC>`);
  expect(createCustomPracticeScenario(" ")).toBeNull();
  expect(createCustomPracticeScenario("a".repeat(MAX_CUSTOM_PRACTICE_PROMPT_LENGTH + 1))).toBeNull();
});

test("starts a live conversation directly from the home prompt", async ({ page }) => {
  const prompt = "Say hello to a new neighbour and ask where the nearest bakery is";
  await page.goto("/?e2e=1", { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(500);

  await page.getByRole("textbox", { name: "Describe the conversation you want to practise" }).fill(prompt);
  await page.getByRole("button", { name: "Start conversation" }).click();

  await expect(page.getByTestId("e2e-live-session")).toHaveAttribute("data-status", "live");
  await expect(page.getByText("Your conversation", { exact: true })).toHaveCount(0);
  await expect(page.locator(".voice-orb-topic")).toHaveText(`Talk about: ${prompt}`);
});

test("offers a subtle forward control for the scenario carousel", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/");

  const rail = page.locator("#practice-scenarios-rail");
  const forward = page.getByRole("button", { name: "Show more practice scenarios" });
  const back = page.getByRole("button", { name: "Show previous practice scenarios" });
  await expect(forward).toBeVisible();
  await expect(back).toHaveCount(0);
  await expect(forward).toHaveCSS("border-radius", "50%");
  await expect(forward.locator("path")).toHaveAttribute("d", "m7 9 5 5 5-5");
  const [railBox, forwardBox] = await Promise.all([rail.boundingBox(), forward.boundingBox()]);
  expect(railBox).not.toBeNull();
  expect(forwardBox).not.toBeNull();
  expect(forwardBox!.x + forwardBox!.width / 2).toBeGreaterThan(railBox!.x + railBox!.width - 24);
  const initialScrollLeft = await rail.evaluate((element) => element.scrollLeft);

  await forward.click();
  await expect.poll(() => rail.evaluate((element) => element.scrollLeft)).toBeGreaterThan(initialScrollLeft);
  await expect(back).toBeVisible();
  await expect(back.locator("path")).toHaveAttribute("d", "m7 9 5 5 5-5");
  await back.click();
  await expect.poll(() => rail.evaluate((element) => element.scrollLeft)).toBeLessThanOrEqual(8);
  await expect(back).toHaveCount(0);
});

test("uses plain-English levels instead of learner-facing CEFR labels", async ({ page }) => {
  await page.goto("/");

  const sectionLabel = page.getByText("Let’s practise", { exact: true });
  await expect(sectionLabel).toBeVisible();
  await expect(sectionLabel).toHaveCSS("text-transform", "none");
  await expect(page.getByRole("heading", { name: "Pick a moment" })).toBeVisible();
  await expect(page.getByRole("group", { name: "Filter practice by level" }).getByRole("button")).toHaveText(["All levels", "Beginner", "Intermediate", "Advanced"]);
  await expect(page.getByText("A1", { exact: true })).toHaveCount(0);
  await expect(page.getByText("A2", { exact: true })).toHaveCount(0);
  await expect(page.getByText("B1", { exact: true })).toHaveCount(0);

  await page.getByRole("button", { name: "Intermediate" }).click();
  await expect(page.getByRole("button", { name: "Open Get a ticket practice" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Open Market run practice" })).toHaveCount(0);
});

test("uses Gemini Native Audio as the only live voice route", async ({ page }) => {
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(500);
  await page.getByRole("button", { name: "Open learner profile" }).click();
  await expect(page.getByRole("combobox", { name: "Preferred voice model" })).toHaveCount(0);
});

test("includes a beginner restaurant scenario from table to menu order", () => {
  const restaurant = scenarios.find((scenario) => scenario.id === "restaurant-table");

  expect(restaurant).toMatchObject({
    title: "At the restaurant",
    level: "A1",
    mission: "Get a table, ask for the menu, order a meal and pay by card.",
  });
  expect(restaurant?.phrases.map((phrase) => phrase.arabic)).toContain("لو سمحت، في طاولة لشخصين؟");
  expect(restaurant?.phrases.map((phrase) => phrase.arabic)).toContain("ممكن المنيو، لو سمحت؟");
  expect(restaurant?.discussionPoints).toHaveLength(4);
});

test("covers Jordanian travel essentials in practical scenarios", () => {
  const hotel = scenarios.find((scenario) => scenario.id === "hotel-check-in");
  const prayer = scenarios.find((scenario) => scenario.id === "prayer-time");
  const taxi = scenarios.find((scenario) => scenario.id === "taxi");
  const restaurant = scenarios.find((scenario) => scenario.id === "restaurant-table");

  expect(hotel).toMatchObject({ title: "Check in at a hotel", speechLocale: "Jordanian" });
  expect(hotel?.phrases.map((phrase) => phrase.arabic)).toEqual(expect.arrayContaining([
    "عندي حجز.",
    "بدي أعمل تشيك إن، لو سمحت.",
    "تركت شنطتي هون.",
    "تمام، تسلمي. نهارك سعيد.",
  ]));
  expect(prayer).toMatchObject({ title: "Ask about prayer time", speechLocale: "Jordanian" });
  expect(prayer?.phrases.map((phrase) => phrase.arabic)).toEqual(expect.arrayContaining([
    "أي ساعة صلاة الظهر؟",
    "بشوفك ورا الظهر، إن شاء الله.",
  ]));
  expect(taxi?.phrases.map((phrase) => phrase.arabic)).toEqual(expect.arrayContaining([
    "قديش بده وقت؟",
    "بدي أروح محل تاني.",
    "بدي أروح مبنى الركاب ٣، لو سمحت.",
  ]));
  expect(restaurant?.phrases.map((phrase) => phrase.arabic)).toEqual(expect.arrayContaining([
    "بدي أطلب، لو سمحت.",
    "الأكل لذيذ.",
    "بدي أدفع بالكرت، لو سمحت.",
  ]));
  expect(buildTutorInstruction(hotel!, "Palestinian Levantine")).toContain("Jordanian Levantine Arabic");
  expect(buildTutorInstruction(prayer!, "Palestinian Levantine")).toContain("not current religious or local guidance");
});

test("adds practical pharmacy, bakery, directions, and social-planning scenarios", () => {
  expect(scenarios.find((scenario) => scenario.id === "pharmacy")).toMatchObject({ level: "A1", title: "At the pharmacy" });
  expect(scenarios.find((scenario) => scenario.id === "bakery")).toMatchObject({ level: "A1", title: "At the bakery" });
  expect(scenarios.find((scenario) => scenario.id === "directions")).toMatchObject({ level: "A1", title: "Find your way" });
  expect(scenarios.find((scenario) => scenario.id === "invite-a-friend")).toMatchObject({ level: "A2", title: "Make a plan" });
  expect(scenarios.find((scenario) => scenario.id === "directions")?.phrases.map((phrase) => phrase.arabic)).toContain("لو سمحت، وين دوّار المنارة؟");
});

test("adds appointment, shopping, home-visit, phone, bank, and trip practice", () => {
  const expectedScenarios = [
    ["book-an-appointment", "A2"],
    ["clothes-shop", "A1"],
    ["visit-at-home", "A2"],
    ["phone-shop", "A2"],
    ["bank-atm", "A2"],
    ["weekend-trip", "B1"],
  ] as const;

  for (const [id, level] of expectedScenarios) {
    const scenario = scenarios.find((item) => item.id === id);
    expect(scenario).toBeDefined();
    expect(scenario?.level).toBe(level);
    expect(scenario?.discussionPoints).toHaveLength(4);
    expect(scenario?.phrases).toHaveLength(8);
  }
});

test("keeps phrases first and what to cover second, with phrases open by default", async ({ page }) => {
  await page.goto("/?e2e=1", { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(500);
  await page.getByRole("button", { name: "Open Market run practice" }).click();
  await page.getByRole("button", { name: "Start practising" }).click();
  const goals = page.locator("#practice-goals-panel .voice-goal-list li");
  await expect(page.getByRole("tab")).toHaveText(["Phrases", "What to cover"]);
  await expect(page.getByText("What to cover", { exact: true })).toHaveCount(1);
  await expect(goals).toHaveCount(4);
  await expect(page.getByRole("tab", { name: "Phrases" })).toHaveAttribute("aria-selected", "true");
  await expect(goals.first().locator(".voice-goal-check")).toHaveCount(0);
  await page.getByRole("tab", { name: "What to cover" }).click();
  await expect(page.getByRole("tab", { name: "What to cover" })).toHaveAttribute("aria-selected", "true");
});

test("starts the tutor opening turn when a scenario begins", async ({ page }) => {
  const session = await startTestSession(page, "&e2eOutput=speaking");

  await expect(session).toHaveAttribute("data-status", "speaking");
  await expect.poll(async () => JSON.parse(await page.getByTestId("e2e-live-transcript").textContent() || "[]") as Array<{ role: string }>).toHaveLength(1);
  await expect(page.getByRole("tab", { name: "Phrases" })).toHaveAttribute("aria-selected", "true");
});

test("combines the guide and goal without repeating the plan heading", async ({ page }) => {
  await openPreparation(page, "Shawarma, please");

  const preview = page.getByRole("dialog", { name: "Shawarma, please" });
  await expect(preview.getByText("Your guide and plan", { exact: true })).toBeVisible();
  await expect(preview.getByText("Your goal", { exact: true })).toBeVisible();
  await expect(preview.getByText("A quick plan", { exact: true })).toHaveCount(0);
  await expect(preview.getByText("What to cover", { exact: true })).toHaveCount(1);
});

test("builds a transcript-backed celebratory recap without claiming audio-quality metrics", () => {
  const market = scenarios.find((scenario) => scenario.id === "market");
  expect(market).toBeDefined();
  const audit = parsePedagogicalAudit(JSON.stringify({
    lessonWordsUnderstood: ["شو في طازة اليوم؟", "بدي كيلو بندورة، لو سمحت."],
    likelyMisconceptions: [],
    gentleNextPractice: ["Ask how much the apples cost without a hint."],
    reviewDue: ["Tomorrow"],
    confidence: 0.9,
    conversationConfidence: 0.84,
    missionProgress: "complete",
  }));
  expect(audit).not.toBeNull();

  const recap = buildSessionRecap({
    scenario: market!,
    startedAt: 10_000,
    finishedAt: 264_000,
    audit,
    transcript: [
      { id: "1", role: "learner", arabic: "شو في طازة اليوم؟", transliteration: "", english: "", isFinal: true },
      { id: "2", role: "tutor", arabic: "أهلا!", transliteration: "", english: "", isFinal: true },
      { id: "3", role: "learner", arabic: "بدي كيلو بندورة، لو سمحت.", transliteration: "", english: "", isFinal: true },
      { id: "4", role: "tutor", arabic: "تكرم.", transliteration: "", english: "", isFinal: true },
      { id: "5", role: "learner", arabic: "وكيلو خيار كمان.", transliteration: "", english: "", isFinal: true },
      { id: "6", role: "learner", arabic: "يسلمو، شكراً.", transliteration: "", english: "", isFinal: true },
    ],
  });

  expect(recap.timeInPracticeSeconds).toBe(254);
  expect(formatPracticeTime(recap.timeInPracticeSeconds)).toBe("4 min 14 sec");
  expect(recap.learnerTurns).toBe(4);
  expect(recap.recognisedPhrases).toHaveLength(3);
  expect(getConfidenceBand(recap.conversationConfidence, recap.learnerTurns)?.label).toBe("Strong conversation");
  expect(canCelebrateRecap(recap)).toBe(true);
  expect(recap.focusedRedo).toContain("apples");
});

test("keeps incomplete conversations encouraging and free of an overall confidence band", () => {
  const market = scenarios.find((scenario) => scenario.id === "market");
  const recap = buildSessionRecap({
    scenario: market!,
    startedAt: 1_000,
    finishedAt: 23_000,
    transcript: [{ id: "1", role: "learner", arabic: "بدي بندورة.", transliteration: "", english: "", isFinal: true }],
  });

  expect(recap.missionProgress).toBe("insufficient_evidence");
  expect(recap.conversationConfidence).toBeNull();
  expect(getConfidenceBand(recap.conversationConfidence, recap.learnerTurns)).toBeNull();
  expect(canCelebrateRecap(recap)).toBe(false);
});

test("shows a simple transcript-led recap with three top stats", async ({ page }) => {
  await page.route("**/api/lesson-audit", async (route) => {
    const request = route.request().postDataJSON() as { transcript?: Array<{ role?: string; text?: string }> };
    expect(request.transcript?.filter((turn) => turn.role === "learner")).toHaveLength(2);
    await route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({
        audit: {
          lessonWordsUnderstood: ["شو في طازة اليوم؟", "بدي كيلو بندورة، لو سمحت."],
          likelyMisconceptions: [],
          gentleNextPractice: ["Ask how much the apples cost without a hint."],
          reviewDue: ["Tomorrow"],
          confidence: 0.9,
          conversationConfidence: 0.84,
          missionProgress: "complete",
        },
      }),
    });
  });
  await page.goto("/?e2e=1", { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(500);
  await page.getByRole("button", { name: "Open Market run practice" }).click();
  await page.getByRole("button", { name: "Start practising" }).click();
  await openLivePhrases(page);
  await page.locator(".voice-orb-prompt").nth(0).click();
  await page.locator(".voice-orb-prompt").nth(1).click();
  await page.getByRole("button", { name: "Finish" }).click();

  const recap = page.getByTestId("session-recap");
  await expect(page.getByRole("dialog", { name: "Your recap" })).toBeVisible();
  await expect(page.getByTestId("e2e-live-session")).toBeVisible();
  await expect(recap.getByRole("heading", { name: "Your recap" })).toBeVisible();
  await expect(recap.getByRole("heading", { name: "Conversation transcript" })).toBeVisible();
  await expect(recap.getByText("Time in practice", { exact: true })).toBeVisible();
  await expect(recap.getByText("Your turns", { exact: true })).toBeVisible();
  await expect(recap.getByText("Phrases used", { exact: true })).toBeVisible();
  await expect(recap).toContainText("شو في طازة اليوم؟");
  await expect(recap.locator(".recap-confetti")).toBeVisible();
  await expect(recap.getByText("Conversation confidence", { exact: true })).toHaveCount(0);
  await expect(recap.getByText("What you achieved", { exact: true })).toHaveCount(0);
  await recap.getByRole("button", { name: "Close recap" }).click();
  await expect(page.getByRole("heading", { name: "Let’s practise" })).toBeVisible();
});

test("keeps the recap useful when the audit is unavailable", async ({ page }) => {
  await page.route("**/api/lesson-audit", (route) => route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ error: "The post-call audit is not configured yet." }) }));
  await page.goto("/?e2e=1", { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(500);
  await page.getByRole("button", { name: "Open Market run practice" }).click();
  await page.getByRole("button", { name: "Start practising" }).click();
  await openLivePhrases(page);
  await page.locator(".voice-orb-prompt").first().click();
  await page.getByRole("button", { name: "Finish" }).click();

  const recap = page.getByTestId("session-recap");
  await expect(page.getByRole("dialog", { name: "Your recap" })).toBeVisible();
  await expect(recap).toContainText("Your turns");
  await expect(recap).toContainText("Phrases used");
  await expect(recap.getByRole("heading", { name: "Conversation transcript" })).toBeVisible();
  await expect(recap.locator(".recap-confetti")).toHaveCount(0);
});

test("uses simple but natural guidance for A1 Palestinian practice", () => {
  const market = scenarios.find((scenario) => scenario.id === "market");
  expect(market).toBeDefined();

  const instruction = buildTutorInstruction(market!, "Palestinian Levantine");
  expect(instruction).toContain("calm, slightly slower-than-everyday pace");
  expect(instruction).toContain("brief natural pause");
  expect(instruction).toContain("one or two short, connected sentences");
  expect(instruction).toContain("Do not use an artificial word-count rule");
  expect(instruction).toContain("Default spoken language: Palestinian Levantine Arabic");
  expect(instruction).toContain("The learner may speak Palestinian Arabic, English, or a natural mix of both");
  expect(instruction).toContain("help warmly in clear, simple English first");
  expect(instruction).toContain("one useful Palestinian Arabic phrase");
  expect(instruction).not.toContain("3 to 5 words");
  expect(instruction.length).toBeLessThan(4_000);
});

test("uses scenario-approved simulated details while protecting medical and banking conversations", () => {
  const taxi = scenarios.find((scenario) => scenario.id === "taxi")!;
  const appointment = scenarios.find((scenario) => scenario.id === "book-an-appointment")!;
  const clothes = scenarios.find((scenario) => scenario.id === "clothes-shop")!;
  const trip = scenarios.find((scenario) => scenario.id === "weekend-trip")!;
  const pharmacy = scenarios.find((scenario) => scenario.id === "pharmacy")!;
  const bank = scenarios.find((scenario) => scenario.id === "bank-atm")!;

  expect(getScenarioSimulationDetails(taxi)).toEqual(["duration", "price"]);
  expect(getScenarioSimulationDetails(appointment)).toEqual(["availability", "schedule"]);
  expect(getScenarioSimulationDetails(clothes)).toEqual(["price", "size", "stock"]);
  expect(getScenarioSimulationDetails(trip)).toEqual(["itinerary", "schedule"]);
  expect(getScenarioSimulationDetails(bank)).toEqual([]);
  expect(buildScenarioGroundingPolicy(taxi)).toContain("journey duration, price");
  expect(buildScenarioGroundingPolicy(taxi)).toContain("The learner asks about fare or journey time");
  expect(buildTutorInstruction(taxi, "Palestinian Levantine")).toContain("never ask the learner how much the ride costs");
  expect(buildScenarioGroundingPolicy(trip)).toMatch(/never claim to have made a booking/i);
  expect(buildScenarioGroundingPolicy(pharmacy)).toContain("never recommend a medicine");
  expect(buildScenarioGroundingPolicy(bank)).toContain("never say whether a card will work");
});

test("keeps taxi roles natural when discussing duration and fare", () => {
  const taxi = scenarios.find((scenario) => scenario.id === "taxi")!;
  const instruction = buildTutorInstruction(taxi, "Palestinian Levantine");
  const durationReply = getE2ETutorReply("taxi", 1);
  const fareReply = getE2ETutorReply("taxi", 2);

  expect(instruction).toContain("The learner asks about fare or journey time");
  expect(instruction).toContain("never ask the learner how much the ride costs");
  expect(durationReply.english).toMatch(/^About ten minutes/i);
  expect(fareReply.english).toMatch(/^The ride is about twenty shekels/i);
  expect(fareReply.arabic).not.toMatch(/[؟?]|بقديش|قديش/);
});

test("keeps the complete simulation-permission matrix in the shared live prompts", () => {
  const expected = [
    ["restaurant-table", ["availability", "price"]],
    ["ticket", ["platform", "price", "schedule"]],
    ["taxi", ["duration", "price"]],
    ["book-an-appointment", ["availability", "schedule"]],
    ["clothes-shop", ["price", "size", "stock"]],
    ["weekend-trip", ["itinerary", "schedule"]],
    ["pharmacy", ["price"]],
    ["bank-atm", []],
  ] as const;

  for (const [scenarioId, details] of expected) {
    const scenario = scenarios.find((item) => item.id === scenarioId)!;
    expect(getScenarioSimulationDetails(scenario)).toEqual(details);
    expect(buildTutorInstruction(scenario, "Palestinian Levantine")).toContain("PRACTICE-WORLD FACTS");
  }

  const ticket = scenarios.find((item) => item.id === "ticket")!;
  const pharmacy = scenarios.find((item) => item.id === "pharmacy")!;
  const trip = scenarios.find((item) => item.id === "weekend-trip")!;
  expect(buildLiveConnectConfig(ticket, "Palestinian Levantine").systemInstruction).toContain("platform information, price, time or schedule");
  expect(buildTutorInstruction(pharmacy, "Palestinian Levantine")).toContain("PHARMACY SAFETY OVERRIDES THE ROLE-PLAY");
  expect(buildTutorInstruction(trip, "Palestinian Levantine")).toContain("learner-confirmed choice always wins");
});

test("gives every scenario an explicit role contract in every tutor prompt", () => {
  expect(scenarios).toHaveLength(24);

  for (const scenario of scenarios) {
    const ownership = getScenarioRoleOwnership(scenario);
    const policy = buildScenarioGroundingPolicy(scenario);
    const instruction = buildTutorInstruction(scenario, "Palestinian Levantine");
    const learnerSuggestions = buildLearnerSuggestionGrounding(scenario);

    expect(ownership, `${scenario.id} needs an explicit tutor responsibility`).not.toContain("Stay in your tutor role");
    expect(policy).toContain("ROLE OWNERSHIP");
    expect(policy).toContain(ownership);
    expect(instruction).toContain(policy);
    expect(learnerSuggestions).toContain(policy);
    expect(learnerSuggestions).toContain("LEARNER-SUGGESTION BOUNDARY");
  }
});

test("repairs the known taxi and seller role reversals before they reach the learner", () => {
  const taxi = scenarios.find((scenario) => scenario.id === "taxi")!;
  const market = scenarios.find((scenario) => scenario.id === "market")!;
  const bakery = scenarios.find((scenario) => scenario.id === "bakery")!;

  const fareRepair = findPhraseTurnRepair(taxi, "بقديش المشوار؟", {
    arabic: "حوالي ربع ساعة.",
    english: "About fifteen minutes.",
  });
  expect(fareRepair?.instruction).toMatch(/fare/i);
  expect(fareRepair?.fallback.arabic).toContain("شيكل");

  const durationRepair = findPhraseTurnRepair(taxi, "قديش بياخد المشوار؟", {
    arabic: "تقريباً عشرين شيكل.",
    english: "About twenty shekels.",
  });
  expect(durationRepair?.instruction).toMatch(/duration/i);
  expect(durationRepair?.fallback.arabic).toContain("دقايق");

  const marketRepair = findPhraseTurnRepair(market, "شو في طازة اليوم؟", {
    arabic: "شو بدك؟",
    english: "What would you like?",
  });
  expect(marketRepair?.fallback.arabic).toContain("بندورة");

  const bakeryRepair = findPhraseTurnRepair(bakery, "شو في طازة اليوم؟", {
    arabic: "شو بدك؟",
    english: "What would you like?",
  });
  expect(bakeryRepair?.fallback.arabic).toContain("خبز");
});

test("blocks unsafe ATM card-acceptance claims with a staff-help reply", () => {
  expect(hasUnsafeBankCardClaim({
    arabic: "يمكن الصراف ما يقبل بطاقتك.",
    english: "Maybe the ATM will not accept your card.",
  })).toBe(true);
  expect(BANK_SAFE_FALLBACK.arabic).toContain("الموظف");
});

test("recognises a true closing turn without treating ordinary agreement as goodbye", () => {
  expect(isClosingLearnerTurn("يسلمو، يعطيك العافية.")).toBe(true);
  expect(isClosingLearnerTurn("تمام، بشوفك وقتها.")).toBe(true);
  expect(isClosingLearnerTurn("تمام، الساعة خمسة بتناسبني.")).toBe(false);
});

test("redacts Arabic-Indic private numbers before a transcript reaches a model", () => {
  expect(redactSensitiveText("رقم بطاقتي ٤١١١ ١١١١ ١١١١ ١١١١")).toContain("[phone removed]");
  expect(redactSensitiveText("My number is 07123 456789")).toContain("[phone removed]");
});

test("loops a complete A1 market exchange without duplicate or missing turns", async ({ page }) => {
  const turns = await runConversationLoop(page, "Market run", 4);

  expect(turns).toHaveLength(9);
  expect(turns[0].arabic).toContain("اليوم في بندورة وخيار طازة. شو بدك؟");
  expect(turns[1].arabic).toContain("شو في طازة اليوم؟");
  expect(turns[8].arabic).toContain("اليوم في بندورة وخيار طازة. شو بدك؟");
  await expect(page.getByTestId("e2e-live-session")).toHaveAttribute("data-status", "live");
});

test("loops the A1 market exchange through the Gemini live test transport", async ({ page }) => {
  const turns = await runConversationLoop(page, "Market run", 2);

  expect(turns).toHaveLength(5);
  expect(turns[0].arabic).toContain("اليوم في بندورة وخيار طازة. شو بدك؟");
  expect(turns[2].arabic).toContain("تكرم. بدك خيار كمان؟");
  expect(turns[4].arabic).toContain("أكيد. بدك تفاح اليوم؟");
  await expect(page.getByTestId("e2e-live-session")).toHaveAttribute("data-status", "live");
});

test("loops an advanced B1 conversation with natural follow-up questions", async ({ page }) => {
  const turns = await runConversationLoop(page, "Family catch-up", 4);

  expect(turns).toHaveLength(9);
  expect(turns[0].arabic).toContain("الحمد لله، الكل منيح. وإنت كيفك؟");
  expect(turns[2].arabic).toContain("الله يعينك. شو أكتر إشي تعبك؟");
  expect(turns[4].arabic).toContain("حلو، القعدة مع الأهل بتريح. شو عملتوا سوا؟");
  expect(turns[6].arabic).toContain("فكرة حلوة. خلّينا نرتّبها قريب.");
  await expect(page.getByTestId("e2e-live-session")).toHaveAttribute("data-status", "live");
});

test("uses a scene-specific Palestinian style anchor and leaves room for native audio", () => {
  const market = scenarios.find((scenario) => scenario.id === "market");
  expect(market).toBeDefined();

  const config = buildLiveConnectConfig(market!, "Palestinian Levantine");
  expect(config.inputAudioTranscription.languageCodes).toEqual(["ar", "en-US"]);
  expect(config.maxOutputTokens).toBe(256);
  expect(config.realtimeInputConfig.automaticActivityDetection).toEqual({ disabled: true });
  expect(config.realtimeInputConfig.activityHandling).toBe("NO_INTERRUPTION");
  expect(config.systemInstruction).toContain("Style anchor — learner: بدي تفاح.");
  expect(config.systemInstruction).toContain("Tutor: تكرم عيونك. بدك كيلو ولا اتنين؟");
  expect(config.systemInstruction).not.toContain("ar-EG");
  expect(config.sessionResumption).toEqual({});
  expect(JSON.stringify(config)).not.toContain("transparent");
});

test("keeps a patient local turn boundary for Gemini 2.5", () => {
  const market = scenarios.find((scenario) => scenario.id === "market");
  expect(market).toBeDefined();

  const balanced = buildLiveConnectConfig(market!, "Palestinian Levantine", "balanced");
  expect(getLocalActivityEndDelayMs()).toBe(1_000);
  expect(getLocalActivityEndDelayMs("balanced")).toBe(850);
  expect(balanced.realtimeInputConfig.automaticActivityDetection).toEqual({ disabled: true });
});

test("keeps a short speech tail while rejecting room-noise bumps", () => {
  const gate = new AdaptiveNoiseGate();
  const roomNoise = new Float32Array(640).fill(0.003);
  const shortBump = new Float32Array(640).fill(0.018);
  const speechLeadIn = new Float32Array(640).fill(0.018);
  const speech = new Float32Array(640).fill(0.018);
  const trailingSilence = new Float32Array(640).fill(0.002);

  expect(gate.process(roomNoise)).toBe(false);
  expect(roomNoise.every((sample) => sample === 0)).toBe(true);
  expect(gate.process(shortBump)).toBe(false);
  expect(shortBump.every((sample) => sample === 0)).toBe(true);
  const quietAfterBump = new Float32Array(640).fill(0.003);
  expect(gate.process(quietAfterBump)).toBe(false);
  expect(gate.process(speechLeadIn)).toBe(false);
  expect(speechLeadIn.every((sample) => sample === 0)).toBe(true);
  expect(gate.process(speech)).toBe(true);
  expect(speech[0]).toBeCloseTo(0.018);
  const leadIn = gate.takeLeadIn(true);
  expect(leadIn).toHaveLength(1);
  expect(leadIn[0]?.[0]).toBeCloseTo(0.018);
  expect(gate.process(trailingSilence)).toBe(true);
  expect(trailingSilence[0]).toBeCloseTo(0.002);

  for (let index = 0; index < 6; index += 1) {
    expect(gate.process(new Float32Array(640).fill(0.002))).toBe(true);
  }
  const silenceAfterRelease = new Float32Array(640).fill(0.002);
  expect(gate.process(silenceAfterRelease)).toBe(false);
  expect(silenceAfterRelease.every((sample) => sample === 0)).toBe(true);
});

test("joins overlapping Arabic transcription chunks without corrupting the translation source", () => {
  expect(mergeSpeech("على عيني، بسمع", "بسمع فيروز.")).toBe("على عيني، بسمع فيروز.");
  expect(mergeSpeech("بندور", "أخبار اليوم.")).toBe("بندور أخبار اليوم.");
});

test("replaces an unfinished live caption with its final canonical transcript", () => {
  const transcript = [{
    id: "tutor-1",
    role: "tutor" as const,
    arabic: "أهلاً! شو بتحب تشرب؟ أهلاً! شو بتحب تشرب؟",
    transliteration: "",
    english: "",
    isFinal: false,
  }];

  expect(replaceUnfinalTranscript(transcript, "tutor", "أهلاً! شو بتحب تشرب؟")).toMatchObject([
    { arabic: "أهلاً! شو بتحب تشرب؟", isFinal: false },
  ]);
});

test("uses the supplied image thumbnails for the tense lessons", () => {
  expect(scenarios.find((scenario) => scenario.id === "past-tense")?.thumbnail).toBe("/images/past-tense-thumbnail.jpg");
  expect(scenarios.find((scenario) => scenario.id === "present-tense")?.thumbnail).toBe("/images/present-tense-thumbnail.jpg");
  expect(scenarios.find((scenario) => scenario.id === "future-tense")?.thumbnail).toBe("/images/future-tense-thumbnail.jpg");
});

test("keeps the start-practice composer compact on large screens", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");

  await expect(page.locator(".prompt-composer")).toHaveCSS("width", "760px");
});

test("uses a circular close control in the practice preview", async ({ page }) => {
  await openPreparation(page, "Market run");

  const closeButton = page.getByRole("button", { name: "Close setup" });
  await expect(closeButton).toHaveCSS("border-radius", "50%");
  const box = await closeButton.boundingBox();
  expect(box).not.toBeNull();
  expect(box!.width).toBeCloseTo(box!.height, 1);
});

test("renders the tense lessons as responsive image thumbnails", async ({ page }) => {
  await page.goto("/");

  const tenseCards = page.locator(".tense-practice-card");
  const tenseMedia = page.locator(".tense-practice-media");
  const tenseThumbnails = page.locator(".tense-practice-thumbnail");
  await expect(tenseCards).toHaveCount(3);
  await expect(tenseMedia).toHaveCount(3);
  await expect(tenseThumbnails.nth(0)).toHaveCSS("background-image", /present-tense-thumbnail\.jpg/);
  await expect(tenseThumbnails.nth(1)).toHaveCSS("background-image", /past-tense-thumbnail\.jpg/);
  await expect(tenseThumbnails.nth(2)).toHaveCSS("background-image", /future-tense-thumbnail\.jpg/);
  await expect(page.locator(".tense-practice-arabic")).toHaveCount(0);
  await expect(tenseCards.nth(0).getByText("Present tense", { exact: true })).toBeVisible();
  await expect(tenseCards.nth(0).getByText("Talk about what you’re doing today and right now.", { exact: true })).toBeVisible();

  await page.setViewportSize({ width: 752, height: 844 });
  const [present, past, future] = await Promise.all([tenseCards.nth(0).boundingBox(), tenseCards.nth(1).boundingBox(), tenseCards.nth(2).boundingBox()]);
  expect(present).not.toBeNull();
  expect(past).not.toBeNull();
  expect(future).not.toBeNull();
  expect(present!.y).toBeCloseTo(past!.y, 1);
  expect(past!.y).toBeCloseTo(future!.y, 1);
  expect(present!.x).toBeLessThan(past!.x);
  expect(past!.x).toBeLessThan(future!.x);
  expect(past!.x - (present!.x + present!.width)).toBeCloseTo(22, 1);
  const presentMedia = await tenseMedia.nth(0).boundingBox();
  expect(presentMedia).not.toBeNull();
  expect(presentMedia!.width / presentMedia!.height).toBeCloseTo(16 / 9, 1);

  // The "Practise now" pill was removed; the whole card is the action.
  await expect(tenseCards.nth(0).getByText("Practise now")).toHaveCount(0);
  await tenseCards.nth(0).hover();
  // Hover zooms the image but keeps it sharp; nothing sits on top that needs a blur.
  await expect(tenseThumbnails.nth(0)).toHaveCSS("filter", "none");
  await expect(tenseThumbnails.nth(0)).toHaveCSS("transform", /matrix\(1\.07/);
  await page.mouse.move(0, 0);

  await page.setViewportSize({ width: 390, height: 844 });
  const [mobilePresent, mobilePast] = await Promise.all([tenseCards.nth(0).boundingBox(), tenseCards.nth(1).boundingBox()]);
  expect(mobilePresent).not.toBeNull();
  expect(mobilePast).not.toBeNull();
  expect(mobilePresent!.y).toBeCloseTo(mobilePast!.y, 1);
  expect(mobilePresent!.x).toBeLessThan(mobilePast!.x);
});

test("keeps the hotel reservation conversation contained from mobile to ultrawide", async ({ page }) => {
  for (const viewport of [
    { width: 390, height: 844 },
    { width: 1440, height: 900 },
    { width: 2560, height: 1440 },
  ]) {
    await page.setViewportSize(viewport);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/", { waitUntil: "domcontentloaded" });

    const conversation = page.locator(".sahra-product-shot-conversation");
    await conversation.scrollIntoViewIfNeeded();
    await expect(conversation).toBeVisible();
    await expect(conversation).toContainText("I have a reservation under Ahmad’s name.");
    await expect(conversation).toContainText("Yes, please. I’d like to check in.");
    await expect(conversation.locator("img[alt='Maryam']")).toBeVisible();
    await expect(conversation.locator(".sahra-conversation-profile > span")).toHaveCSS("display", "flex");

    const layout = await conversation.evaluate((element) => {
      const frame = element.getBoundingClientRect();
      const messageList = element.querySelector<HTMLElement>(".sahra-conversation-messages")!;
      const shown = [...element.querySelectorAll<HTMLElement>(".sahra-conversation-message")]
        .filter((message) => getComputedStyle(message).display !== "none");
      const messages = shown.map((message) => {
        const rect = message.getBoundingClientRect();
        return {
          left: rect.left - frame.left,
          right: frame.right - rect.right,
          top: rect.top - frame.top,
          bottom: frame.bottom - rect.bottom,
        };
      });
      return {
        scrollWidth: element.scrollWidth,
        clientWidth: element.clientWidth,
        scrollHeight: element.scrollHeight,
        clientHeight: element.clientHeight,
        messages,
        messageGap: Number.parseFloat(getComputedStyle(messageList).rowGap),
      };
    });

    expect(layout.scrollWidth).toBe(layout.clientWidth);
    expect(layout.scrollHeight).toBe(layout.clientHeight);
    expect(layout.messageGap).toBeGreaterThanOrEqual(12);
    for (const message of layout.messages) {
      expect(message.left).toBeGreaterThanOrEqual(-1);
      expect(message.right).toBeGreaterThanOrEqual(-1);
      expect(message.top).toBeGreaterThanOrEqual(-1);
      expect(message.bottom).toBeGreaterThanOrEqual(-1);
    }
    // The card sizes to its messages. A fixed aspect ratio used to leave
    // hundreds of pixels under the last one on wide screens.
    expect(layout.messages.at(-1)!.bottom, `dead space at ${viewport.width}px`).toBeLessThanOrEqual(72);
  }
});

test("cycles the product preview through market, coffee and taxi scenarios", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/", { waitUntil: "domcontentloaded" });

  const shot = page.locator(".sahra-product-shot-video");
  await shot.scrollIntoViewIfNeeded();
  const media = shot.locator(".sahra-scenario-video-thumbnail");
  await expect(media).toHaveCSS("object-fit", "cover");
  await expect(media).toHaveAttribute("src", "/images/scenario-thumbnails/market-avatar-poster.jpg");
  await expect(shot.locator("video")).toHaveAttribute("src", "/videos/avatars/market-avatar.mp4");
  await expect(shot).toContainText("Sami · Market run");

  await expect.poll(() => shot.locator("video").getAttribute("src"), { timeout: 9_500 }).toBe("/videos/avatars/cafe-avatar.mp4");
  await expect(shot).toContainText("Leen · Coffee, please");
  await expect.poll(() => shot.locator("video").getAttribute("src"), { timeout: 9_500 }).toBe("/videos/avatars/taxi-avatar.mp4");
  await expect(shot).toContainText("Musa · Taking a taxi");

  const layout = await shot.evaluate((frame) => {
    const frameRect = frame.getBoundingClientRect();
    const mediaRect = frame.querySelector<HTMLElement>(".sahra-scenario-video-thumbnail")!.getBoundingClientRect();
    return {
      frame: { width: frameRect.width, height: frameRect.height },
      media: { width: mediaRect.width, height: mediaRect.height, naturalWidth: (frame.querySelector<HTMLImageElement>(".sahra-scenario-video-thumbnail")!).naturalWidth },
    };
  });

  // The frame's 1px border is outside the absolutely positioned media.
  expect(layout.frame.width - layout.media.width).toBeLessThanOrEqual(3);
  expect(layout.frame.height - layout.media.height).toBeLessThanOrEqual(3);
  expect(layout.media.naturalWidth).toBeGreaterThanOrEqual(1);
});

test("keeps tutor circles out of the landing-page copy at every responsive width", async ({ page }) => {
  for (const viewport of [
    { width: 390, height: 844 },
    { width: 760, height: 900 },
    { width: 1092, height: 768 },
    { width: 2560, height: 1440 },
  ]) {
    await page.setViewportSize(viewport);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/", { waitUntil: "domcontentloaded" });

    const layout = await page.evaluate(() => {
      const box = (element: Element) => {
        const rect = element.getBoundingClientRect();
        return { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom };
      };
      const title = document.querySelector("#sahra-access-title");
      const description = document.querySelector(".sahra-access-description");
      const picker = document.querySelector(".sahra-voice-picker");
      if (!title || !description || !picker) throw new Error("Landing hero is incomplete");
      return {
        title: box(title),
        description: box(description),
        picker: box(picker),
        tutors: [...picker.querySelectorAll("button")].map(box),
      };
    });

    for (const tutor of layout.tutors) {
      const overlapsTitle = tutor.left < layout.title.right && tutor.right > layout.title.left && tutor.top < layout.title.bottom && tutor.bottom > layout.title.top;
      const overlapsDescription = tutor.left < layout.description.right && tutor.right > layout.description.left && tutor.top < layout.description.bottom && tutor.bottom > layout.description.top;
      expect(overlapsTitle).toBe(false);
      expect(overlapsDescription).toBe(false);
    }

    if (viewport.width <= 860) expect(layout.picker.top).toBeGreaterThanOrEqual(layout.description.bottom);
  }
});

test("loads all six tutor-circle entrances in order on mobile", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/", { waitUntil: "domcontentloaded" });

  const tutors = page.locator(".sahra-voice-picker > button:not(.sahra-selected-voice)");
  await expect(tutors).toHaveCount(6);

  const animation = await tutors.evaluateAll((elements) => elements.map((element) => {
    const style = getComputedStyle(element);
    return {
      name: style.animationName,
      delay: Number.parseFloat(style.animationDelay) * 1000,
    };
  }));

  expect(animation.map(({ name }) => name)).toEqual(Array(6).fill("sahra-tutor-row-enter"));
  expect(animation.map(({ delay }) => Math.round(delay))).toEqual([0, 150, 300, 450, 600, 750]);

  await page.waitForTimeout(1400);
  await expect.poll(() => tutors.evaluateAll((elements) => elements.every((element) => Number.parseFloat(getComputedStyle(element).opacity) > .99))).toBe(true);
});

test("honours reduced-motion for every animated homepage treatment", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/", { waitUntil: "domcontentloaded" });

  await page.locator(".sahra-product-shot-live").scrollIntoViewIfNeeded();
  await page.locator(".sahra-product-shot-conversation").scrollIntoViewIfNeeded();
  await page.locator(".sahra-product-shot-video").scrollIntoViewIfNeeded();

  const styles = await page.evaluate(() => {
    const animation = (selector: string, pseudo = "") => {
      const element = document.querySelector(selector);
      if (!element) throw new Error(`Missing ${selector}`);
      return getComputedStyle(element, pseudo).animationName;
    };
    return {
      marquee: animation(".sahra-access-marquee-track"),
      tutors: [...document.querySelectorAll(".sahra-voice-picker > button:not(.sahra-selected-voice)")].map((element) => getComputedStyle(element).animationName),
      // Section entrances are keyframe animations, which `transition: none`
      // does not stop. This slipped through once already.
      reveals: [...document.querySelectorAll("[data-sahra-reveal]")].map((element) => getComputedStyle(element).animationName),
      revealOpacity: [...document.querySelectorAll("[data-sahra-reveal]")].map((element) => getComputedStyle(element).opacity),
      productShots: [...document.querySelectorAll(".sahra-product-feature .sahra-product-shot")].map((element) => getComputedStyle(element).animationName),
      messages: animation(".sahra-conversation-message"),
      tutorCaption: animation(".sahra-scenario-video-caption.is-tutor"),
      learnerCaptionDisplay: getComputedStyle(document.querySelector(".sahra-scenario-video-caption.is-learner")!).display,
    };
  });

  expect(styles.marquee).toBe("none");
  expect(styles.tutors).toEqual(Array(6).fill("none"));
  expect(new Set(styles.reveals)).toEqual(new Set(["none"]));
  expect(new Set(styles.revealOpacity)).toEqual(new Set(["1"]));
  expect(new Set(styles.productShots)).toEqual(new Set(["none"]));
  expect(styles.messages).toBe("none");
  expect(styles.tutorCaption).toBe("none");
  expect(styles.learnerCaptionDisplay).toBe("none");
});

test("requires a valid email before enabling the Sahra sign-in link", async ({ page }) => {
  await page.goto("/", { waitUntil: "domcontentloaded" });
  const dialog = page.getByRole("dialog", { name: "Feel ready to speak." });
  await openAccessDialog(page.getByRole("button", { name: "Get started for free" }).first(), dialog);
  const email = dialog.getByLabel("Email address");
  const submit = dialog.getByRole("button", { name: "Email me" });

  await expect(dialog.getByText("Start today")).toBeVisible();
  await expect(dialog.getByText("Get 10 gifted voice minutes to practise a real-life moment privately.")).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Continue as guest" })).toBeVisible();
  await expect(submit).toBeDisabled();

  await email.fill("not-an-email");
  await expect(email).toHaveAttribute("aria-invalid", "true");
  await expect(submit).toBeDisabled();

  await email.fill("learner@example.com");
  await expect(email).toHaveAttribute("aria-invalid", "false");
  await expect(submit).toBeEnabled();
});

test("words the dialog for returning learners when they press Sign in", async ({ page }) => {
  await page.goto("/", { waitUntil: "domcontentloaded" });
  const dialog = page.getByRole("dialog", { name: "Sign in to keep practising." });
  await openAccessDialog(page.getByRole("button", { name: "Sign in" }), dialog);
  await expect(dialog.getByText("Welcome back")).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Email me" })).toBeVisible();
  // A returning learner already has an account, so guest browsing is not offered.
  await expect(dialog.getByRole("button", { name: "Continue as guest" })).toHaveCount(0);
});

test("shows an email icon and a check-your-inbox message once the sign-in link is sent", async ({ page }) => {
  // Fake Supabase's reply so no real email goes out and the hourly email limit stays untouched.
  await page.route("**/auth/v1/otp*", (route) => route.fulfill({ status: 200, contentType: "application/json", body: "{}" }));

  await page.goto("/", { waitUntil: "domcontentloaded" });
  const dialog = page.getByRole("dialog");
  await openAccessDialog(page.getByRole("button", { name: "Get started for free" }).first(), dialog);
  await dialog.getByLabel("Email address").fill("learner@example.com");
  await dialog.getByRole("button", { name: "Email me" }).click();

  // The form is replaced by a confirmation: mail icon, "Email sent", and where to look.
  await expect(dialog.getByRole("heading", { name: "Email sent" })).toBeVisible();
  await expect(dialog.locator(".sahra-signin-sent-icon svg")).toBeVisible();
  await expect(dialog.getByText("Check your inbox")).toBeVisible();
  await expect(dialog.getByText("learner@example.com")).toBeVisible();
  await expect(dialog.getByLabel("Email address")).toHaveCount(0);
  // The next step is the inbox, so the confirmation offers nothing but a resend.
  await expect(dialog.getByRole("button", { name: "Continue as guest" })).toHaveCount(0);
  await expect(dialog.getByRole("button", { name: "Use a different email" })).toHaveCount(0);
});

test("lets a learner resend the sign-in email once Supabase's 60-second limit has passed", async ({ page }) => {
  let otpRequests = 0;
  await page.route("**/auth/v1/otp*", (route) => {
    otpRequests += 1;
    return route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
  });
  await page.clock.install();

  await page.goto("/", { waitUntil: "domcontentloaded" });
  const dialog = page.getByRole("dialog");
  await openAccessDialog(page.getByRole("button", { name: "Get started for free" }).first(), dialog);
  await dialog.getByLabel("Email address").fill("learner@example.com");
  await dialog.getByRole("button", { name: "Email me" }).click();
  await expect(dialog.getByRole("heading", { name: "Email sent" })).toBeVisible();

  // Straight after sending, resending would hit the rate limit, so it counts down.
  const resend = dialog.locator(".sahra-signin-resend");
  await expect(resend).toBeDisabled();
  await expect(resend).toHaveText(/Resend email in \d+s/);

  // The countdown rounds up and ticks once a second, so give it a few
  // seconds' margin past the 60-second limit.
  await page.clock.runFor(65_000);
  await expect(resend).toHaveText("Resend email");
  await expect(resend).toBeEnabled();
  await resend.click();

  await expect(dialog.getByText("We sent you a new link.")).toBeVisible();
  await expect(resend).toBeDisabled();
  expect(otpRequests).toBe(2);
});

test("centres Sami exactly inside both live-practice signal rings", async ({ page }) => {
  await page.goto("/", { waitUntil: "domcontentloaded" });
  const preview = page.locator("[aria-label='Sahara speaking practice with Sami']");
  await preview.scrollIntoViewIfNeeded();
  await expect(preview.locator(".sahra-live-card-controls")).toHaveCount(0);

  const geometry = await page.locator(".sahra-live-speaker").evaluate((speaker) => {
    const speakerStyle = getComputedStyle(speaker);
    const avatar = speaker.querySelector("img")!.getBoundingClientRect();
    const before = getComputedStyle(speaker, "::before");
    const after = getComputedStyle(speaker, "::after");
    const numeric = (value: string) => Number.parseFloat(value);
    return {
      speakerSize: { width: numeric(speakerStyle.width), height: numeric(speakerStyle.height) },
      avatarSize: { width: avatar.width, height: avatar.height },
      before: {
        top: numeric(before.top),
        left: numeric(before.left),
        width: numeric(before.width),
        height: numeric(before.height),
        transform: before.transform,
      },
      after: {
        top: numeric(after.top),
        left: numeric(after.left),
        width: numeric(after.width),
        height: numeric(after.height),
        transform: after.transform,
      },
    };
  });

  for (const ring of [geometry.before, geometry.after]) {
    // Both rings are anchored at the speaker centre and shifted back by half
    // of their own dimensions, rather than inheriting the caption's height.
    expect(ring.left).toBeCloseTo(geometry.speakerSize.width / 2, 1);
    expect(ring.top).toBeCloseTo(geometry.speakerSize.height / 2, 1);
    expect(ring.width).toBeCloseTo(ring.height, 1);
    expect(ring.transform).not.toBe("none");
  }

  // An ancestor may scale this product card for a responsive viewport, but
  // Sami's visual box must still fill the same square as the ring anchor.
  expect(geometry.avatarSize.width).toBeCloseTo(geometry.avatarSize.height, 1);
});

test("shows multiple relevant phrases for an expanded preparation step", async ({ page }) => {
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Practise present tense" }).click();
  await expect(page.getByRole("dialog", { name: "Present tense" })).toBeVisible();
  await page.getByRole("button", { name: "01 Say what you are doing now." }).click();

  const presentHelp = page.locator("#preparation-point-present-tense-0");
  await expect(presentHelp.getByRole("article")).toHaveCount(5);
  await expect(presentHelp.getByText("Useful phrases for this scenario")).toHaveCount(0);
  await expect(presentHelp).toContainText("I’m working right now.");
  await expect(presentHelp).toContainText("I’m studying right now.");
  await expect(presentHelp).not.toContainText("I’m at home today.");

  const firstPhrase = presentHelp.getByRole("article").first();
  const [card, arabic, english] = await Promise.all([
    firstPhrase.boundingBox(),
    firstPhrase.locator("strong").boundingBox(),
    firstPhrase.locator("small").boundingBox(),
  ]);
  expect(card).not.toBeNull();
  expect(arabic).not.toBeNull();
  expect(english).not.toBeNull();
  // English sits directly under the Arabic, both on the card's right edge.
  expect(english!.y).toBeGreaterThanOrEqual(arabic!.y + arabic!.height - 2);
  expect(Math.abs(english!.x + english!.width - (arabic!.x + arabic!.width))).toBeLessThan(3);
  expect(arabic!.x + arabic!.width / 2).toBeGreaterThan(card!.x + card!.width / 2);
});

test("keeps expanded helper phrases Arabic-first with a compact accordion affordance", async ({ page }) => {
  await openPreparation(page, "Shawarma, please");
  await expect(page.getByRole("dialog", { name: "Shawarma, please" })).toBeVisible();

  const toggle = page.getByRole("button", { name: "01 Order a chicken shawarma." });
  const helper = page.locator("#preparation-point-shawarma-0");
  await toggle.click();

  await expect(helper.getByRole("article")).toHaveCount(2);
  await expect(helper.locator(".arabic-translit")).toHaveCount(0);
  await expect.poll(() => helper.evaluate((element) => getComputedStyle(element).transitionTimingFunction)).toContain("cubic-bezier(0.22, 1, 0.36, 1)");
  await expect.poll(() => toggle.evaluate((element) => getComputedStyle(element, "::after").width)).toBe("26px");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
});

test("keeps phrase rows free of unsupported playback controls", async ({ page }) => {
  await openPreparation(page, "Get a ticket");
  await page.getByRole("tab", { name: "Phrases to use" }).click();

  const phraseList = page.locator(".preparation-phrase-list");
  await expect(phraseList.getByRole("listitem")).toHaveCount(8);
  await expect(phraseList.getByRole("button")).toHaveCount(0);
  await expect(page.locator(".preparation-phrases-heading .icon")).toHaveCount(0);
  await expect(page.locator(".preparation-phrases-heading")).toHaveCount(0);
});

test("gives every tense lesson an expansive phrase library", async ({ page }) => {
  const tenseLessons = [
    { trigger: "Practise present tense", phrase: "I’m eating lunch right now." },
    { trigger: "Practise past tense", phrase: "I went out with my friends in the evening." },
    { trigger: "Practise future tense", phrase: "I’ll eat dinner with my family tomorrow." },
  ];

  for (const lesson of tenseLessons) {
    await page.goto("/");
    await page.waitForLoadState("networkidle");
    await page.getByRole("button", { name: lesson.trigger }).click();
    await page.getByRole("tab", { name: "Phrases to use" }).click();

    const phraseList = page.locator(".preparation-phrase-list");
    await expect(phraseList.getByRole("listitem")).toHaveCount(20);
    await expect(phraseList).toContainText(lesson.phrase);
  }
});

test("filters the dashboard by learner-facing level", async ({ page }) => {
  await page.goto("/");
  await page.waitForTimeout(500);

  await page.getByRole("button", { name: "Beginner" }).click();
  await expect(page.getByRole("button", { name: "Open Market run practice" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Open Get a ticket practice" })).toHaveCount(0);

  await page.getByRole("button", { name: "Intermediate" }).click();

  await expect(page.getByRole("button", { name: "Open Get a ticket practice" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Open Market run practice" })).toHaveCount(0);

  await page.getByRole("button", { name: "Advanced" }).click();
  await expect(page.getByRole("button", { name: "Open Family catch-up practice" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Open Market run practice" })).toHaveCount(0);
});

test("keeps Gemini billing in global settings and masks the configured key", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Open learner profile" }).click();
  await page.getByRole("button", { name: "Billing & API" }).click();

  const billing = page.getByTestId("gemini-billing-dialog");
  await expect(billing.getByRole("heading", { name: "Billing & API" })).toBeVisible();
  await expect(billing.getByRole("heading", { name: "Google Cloud Billing" })).toBeVisible();
  await expect(billing.getByLabel(/Gemini API key/)).toHaveValue("");
  await expect(billing.getByRole("link", { name: "View current spend" })).toHaveAttribute("href", "https://console.cloud.google.com/billing");
});

test("shows video previews for lunch with a colleague and the taxi lesson", async ({ page }) => {
  await page.goto("/");

  const lunchCard = page.getByRole("button", { name: "Open Lunch with a colleague practice" });
  await expect(lunchCard).toBeVisible();
  await expect(lunchCard.locator("video")).toHaveAttribute("src", "/videos/lunch-with-a-colleague-preview.mp4");

  const taxiCard = page.getByRole("button", { name: "Open Taking a taxi practice" });
  const taxi = scenarios.find((scenario) => scenario.id === "taxi");
  await expect(taxiCard.locator("video")).toHaveAttribute("src", "/videos/taking-a-taxi-preview.mp4");
  await expect(taxiCard.locator("video")).toHaveCSS("object-position", taxi?.previewPosition ?? "center 12%");
});

test("holds a paused card preview on its own frame instead of fading to the still", async ({ page }) => {
  await page.goto("/");

  const marketCard = page.getByRole("button", { name: "Open Market run practice" });
  const thumbnail = marketCard.locator("img.topic-video-thumbnail");
  const video = marketCard.locator("video.topic-video-preview");

  await expect(thumbnail).toHaveAttribute("src", "/images/scenario-thumbnails/market-run.jpg");
  // Cards play only while on screen, so the first frame arrives once it is visible.
  await marketCard.scrollIntoViewIfNeeded();
  await expect(video).toHaveClass(/is-playing/);
  await video.evaluate((element: HTMLVideoElement) => element.pause());
  // Fading out on pause blended the video with the still underneath and
  // ghosted the tutor's face, so a paused clip keeps showing its frame.
  await expect(video).toHaveClass(/is-playing/);
  await expect(video).toHaveCSS("opacity", "1");
});

test("pauses studio card previews that are off screen or behind the scenario dialog", async ({ page }) => {
  await page.goto("/");
  await page.waitForTimeout(800);
  const previews = page.locator("video.topic-video-preview");
  const playing = () => previews.evaluateAll((videos) => (videos as HTMLVideoElement[]).filter((video) => !video.paused).length);
  // The cards render after hydration; counting straight away could see none.
  await expect.poll(() => previews.count()).toBeGreaterThan(1);
  const total = await previews.count();
  await expect.poll(playing).toBeGreaterThan(0);
  expect(await playing()).toBeLessThan(total);

  await page.getByRole("button", { name: "Open Market run practice" }).click();
  await expect.poll(playing).toBe(0);
});

test("holds a paused preparation video on its own frame", async ({ page }) => {
  await openPreparation(page, "Market run");

  const thumbnail = page.locator("img.preparation-video-thumbnail");
  const video = page.locator("video.preparation-video-preview");

  await expect(video).toHaveClass(/is-playing/);
  await video.evaluate((element: HTMLVideoElement) => element.pause());
  await expect(thumbnail).toHaveAttribute("src", "/images/scenario-thumbnails/market-run.jpg");
  await expect(video).toHaveClass(/is-playing/);
  await expect(video).toHaveCSS("opacity", "1");
});

test("takes a breather after a long idle live session", async ({ page }) => {
  await page.clock.install();
  const liveSession = await startTestSession(page);
  await expect(liveSession).toHaveAttribute("data-status", "live");

  await page.clock.fastForward(120_001);
  await expect(liveSession).toHaveAttribute("data-status", "paused");
});

test("gives Gemini a two-minute thinking window before pausing", async ({ page }) => {
  await page.clock.install();
  const liveSession = await startTestSession(page);

  await page.clock.fastForward(15_001);
  await expect(liveSession).toHaveAttribute("data-status", "live");
  // The two-minute quiet window starts after Gemini's opening turn finishes,
  // not from the instant the route first mounts.
  await page.clock.fastForward(120_001);
  await expect(liveSession).toHaveAttribute("data-status", "paused");
});

test("takes a breather after a suggested phrase is followed by a long idle period", async ({ page }) => {
  await page.clock.install();
  const liveSession = await startTestSession(page);

  await page.clock.fastForward(10_000);
  await openLivePhrases(page);
  await page.getByRole("button", { name: /When is the next bus/i }).click();
  await page.clock.fastForward(120_001);
  await expect(liveSession).toHaveAttribute("data-status", "paused");
});

test("keeps phrases and close controls out of the bottom practice dock", async ({ page }) => {
  await startTestSession(page);

  await expect(page.getByRole("button", { name: "Phrases to use" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Leave practice" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Practice settings" })).toBeVisible();
});

test("puts settings first, pause in the middle, and microphone on the right", async ({ page }) => {
  await startTestSession(page, "&e2eInput=speaking");

  const dock = page.locator(".voice-orb-dock");
  const mic = page.getByRole("button", { name: "Mute microphone" });
  const controls = dock.getByRole("button");

  await expect(dock).toHaveCSS("width", "196px");
  await expect(controls.first()).toHaveAttribute("aria-label", "Practice settings");
  await expect(controls.nth(1)).toHaveAttribute("aria-label", "Take a breather");
  await expect(controls.last()).toHaveAttribute("aria-label", "Mute microphone");
  await expect(dock).toHaveClass(/is-speaking/);
  await expect(mic).not.toHaveClass(/is-speaking/);
  await expect.poll(() => dock.evaluate((element) => getComputedStyle(element, "::before").animationName)).toBe("voice-dock-near-ring");
  await expect.poll(() => dock.evaluate((element) => getComputedStyle(element, "::after").animationName)).toBe("voice-dock-far-ring");
  await expect.poll(() => dock.evaluate((element) => Number.parseFloat(getComputedStyle(element, "::before").inset))).toBeLessThanOrEqual(-4);
  await expect.poll(() => dock.evaluate((element) => Number.parseFloat(getComputedStyle(element, "::after").inset))).toBeLessThanOrEqual(-9);
  await expect.poll(() => dock.evaluate((element) => Number.parseFloat(getComputedStyle(element, "::before").borderTopWidth))).toBeGreaterThanOrEqual(1);
  await expect.poll(() => dock.evaluate((element) => Number.parseFloat(element.style.getPropertyValue("--voice-ring-scale")))).toBeGreaterThan(1);
  await expect(mic).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await expect(mic).toHaveCSS("box-shadow", "none");
  await expect(mic).not.toHaveCSS("box-shadow", /0px 0px 0px 7px/);
  await expect(mic.locator("svg")).toHaveCSS("width", "18px");
});

test("keeps the dock rings quiet until the learner is actually speaking", async ({ page }) => {
  await startTestSession(page);

  const dock = page.locator(".voice-orb-dock");

  await expect(dock).not.toHaveClass(/is-speaking/);
  await expect.poll(() => dock.evaluate((element) => getComputedStyle(element, "::before").animationName)).toBe("none");
});

test("shows the selected tutor portrait with sound rings while the tutor is speaking", async ({ page }) => {
  const liveSession = await startTestSession(page, "&e2eOutput=speaking");
  const tutorOrb = page.locator(".voice-tutor-orb");

  await expect(liveSession).toHaveAttribute("data-status", "speaking");
  await expect(tutorOrb).toHaveClass(/is-speaking/);
  await expect(tutorOrb).toHaveAttribute("role", "img");
  await expect(tutorOrb).toHaveAttribute("aria-label", /tutor speaking/i);
  await expect(tutorOrb).toHaveCSS("border-radius", "50%");
  const tutorAvatar = tutorOrb.locator("video.voice-tutor-orb-video");
  const tutorAvatarMedia = tutorOrb.locator(".voice-tutor-orb-media");
  await expect(tutorAvatar).toBeVisible();
  await expect(tutorAvatarMedia).toHaveCSS("border-radius", "50%");
  await expect.poll(() => tutorAvatarMedia.evaluate((element) => getComputedStyle(element).animationName)).toBe("tutor-avatar-breathe");
  await expect(tutorAvatar).toHaveJSProperty("paused", false);
  await expect.poll(() => tutorOrb.evaluate((element) => getComputedStyle(element, "::before").animationName)).toBe("tutor-voice-near-ring");
  await expect.poll(() => tutorOrb.evaluate((element) => getComputedStyle(element, "::after").animationName)).toBe("tutor-voice-far-ring");
  await expect.poll(() => tutorOrb.evaluate((element) => Number.parseFloat(element.style.getPropertyValue("--tutor-ring-scale")))).toBeGreaterThan(1);

  const [orbBounds, avatarBounds] = await Promise.all([tutorOrb.boundingBox(), tutorAvatar.boundingBox()]);
  expect(orbBounds).not.toBeNull();
  expect(avatarBounds).not.toBeNull();
  expect(Math.abs(avatarBounds!.width - avatarBounds!.height)).toBeLessThanOrEqual(1);
  expect(orbBounds!.width - avatarBounds!.width).toBeGreaterThanOrEqual(18);
});

test("keeps the live caption free from playback highlights", async ({ page }) => {
  const liveSession = await startTestSession(page, "&e2eOutput=speaking");

  const caption = page.locator(".voice-orb-turn > p");
  await expect(liveSession).toHaveAttribute("data-status", "speaking");
  await expect(caption.locator(".speaking-cursor")).toHaveCount(0);
  await expect(caption.locator(".spoken-word")).toHaveCount(0);
});

test("uses the desktop help rail and keeps help inline on compact screens", async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 920 });
  await startTestSession(page);

  const desktopHelpPanel = page.locator(".voice-orb-side-panel");
  await expect(desktopHelpPanel).toHaveCSS("position", "fixed");
  await expect(desktopHelpPanel).toHaveCSS("right", "0px");

  for (const width of [610, 390]) {
    await page.setViewportSize({ width, height: 920 });
    const [responseCard, helpPanel] = await Promise.all([
      page.locator(".voice-orb-prompt-card").boundingBox(),
      page.locator(".voice-orb-side-panel").boundingBox(),
    ]);

    expect(responseCard).not.toBeNull();
    expect(helpPanel).not.toBeNull();
    await expect(page.locator(".voice-orb-side-panel")).toHaveCSS("position", "static");
    expect(helpPanel!.width).toBeCloseTo(responseCard!.width, 1);
  }
});

test("uses the homepage's near-black studio palette in live practice", async ({ page }) => {
  await startTestSession(page);

  const shell = page.locator(".voice-orb-shell");
  const stage = page.locator(".voice-orb-stage");
  const prompt = page.locator(".voice-orb-prompt-card");
  const sidePanel = page.locator(".voice-orb-side-panel");
  const dock = page.locator(".voice-orb-dock");

  await expect(shell).toHaveCSS("background-color", "rgb(8, 8, 9)");
  await expect(stage).toHaveCSS("background-image", /rgb\(23, 23, 23\).*rgb\(14, 14, 15\).*rgb\(7, 7, 8\)/);
  await expect(prompt).toHaveCSS("background-image", /rgba\(24, 25, 28, 0\.96\)/);
  await expect(sidePanel).toHaveCSS("background-color", "rgb(13, 13, 14)");
  await expect(dock).toHaveCSS("background-image", /rgb\(35, 37, 40\)/);
});

test("uses a wider, lighter tutor prompt without redundant tutor metadata", async ({ page }) => {
  await startTestSession(page);

  const promptCard = page.locator(".voice-orb-prompt-card");
  const arabicPrompt = promptCard.locator(".voice-orb-turn > p");

  await expect(promptCard).toHaveCSS("width", "640px");
  await expect(arabicPrompt).toHaveCSS("font-weight", "500");
  await expect(promptCard.getByText("Palestinian Levantine · A1")).toHaveCount(0);
  await expect(promptCard.locator(".voice-orb-prompt-header")).toHaveCount(0);
  await expect(promptCard.locator(".voice-orb-tutor-avatar")).toHaveCount(0);
});

test("lets beginners turn on harakat from practice settings", async ({ page }) => {
  await startTestSession(page);
  await openLivePhrases(page);

  await expect(page.getByText("Tap one to add it to the chat.")).toHaveCount(0);
  await expect(page.getByText("إيمتى الباص الجاي؟")).toBeVisible();

  await page.getByRole("button", { name: "Practice settings" }).click();
  const harakatToggle = page.getByRole("button", { name: "Vowel marks (harakat)" });
  await expect(harakatToggle).toHaveAttribute("aria-pressed", "false");

  await harakatToggle.click();
  await expect(harakatToggle).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("إِمْتى الْباص الْجاي؟")).toBeVisible();
});

test("keeps transliteration opt-in from practice settings", async ({ page }) => {
  // Fake the translation reply so the test needs no OpenRouter key and makes no paid call.
  await page.route("**/api/translate-turn", (route) => route.fulfill({
    status: 200, contentType: "application/json", body: JSON.stringify({ english: "Hello", transliteration: "marhaba" }),
  }));
  await startTestSession(page);

  const promptCard = page.locator(".voice-orb-prompt-card");
  await expect(promptCard.locator(".arabic-translit")).toHaveCount(0);

  await page.getByRole("button", { name: "Practice settings" }).click();
  const transliterationToggle = page.getByRole("button", { name: "Transliteration" });
  await expect(transliterationToggle).toHaveAttribute("aria-pressed", "false");

  await transliterationToggle.click();
  await expect(transliterationToggle).toHaveAttribute("aria-pressed", "true");
  await expect(promptCard.locator(".arabic-translit")).toHaveCount(1);

  await transliterationToggle.click();
  await expect(promptCard.locator(".arabic-translit")).toHaveCount(0);
});

test("restores the full phrase card when hints are turned back on", async ({ page }) => {
  await startTestSession(page);
  await openLivePhrases(page);

  const settings = page.getByRole("button", { name: "Practice settings" });
  const phraseList = page.locator(".voice-orb-prompt-list");
  await settings.click();

  const hintsToggle = page.locator(".voice-settings-popover").getByRole("button", { name: /Hints/ });
  await expect(hintsToggle).toHaveAttribute("aria-pressed", "true");
  await hintsToggle.click();
  await expect(hintsToggle).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByText("Hints are off. Turn them on in settings whenever you want a nudge.")).toBeVisible();

  await hintsToggle.click();
  await expect(page.locator(".voice-settings-popover")).toBeHidden();
  await expect(page.getByRole("tab", { name: "Phrases" })).toHaveAttribute("aria-selected", "true");
  await expect(phraseList.getByRole("button")).toHaveCount(3);
  await expect(phraseList).toBeVisible();
});

test("stacks each preparation phrase with its English under the Arabic", async ({ page }) => {
  await openPreparation(page, "Get a ticket");
  await page.getByRole("tab", { name: "Phrases to use" }).click();

  const firstPhrase = page.locator(".preparation-phrase").first();
  const [card, arabicBox, englishBox] = await Promise.all([
    firstPhrase.boundingBox(),
    firstPhrase.locator("strong").boundingBox(),
    firstPhrase.locator("p").boundingBox(),
  ]);

  expect(card).not.toBeNull();
  expect(arabicBox).not.toBeNull();
  expect(englishBox).not.toBeNull();
  expect(englishBox!.y).toBeGreaterThanOrEqual(arabicBox!.y + arabicBox!.height - 2);
  expect(Math.abs(englishBox!.x + englishBox!.width - (arabicBox!.x + arabicBox!.width))).toBeLessThan(3);
  expect(arabicBox!.x + arabicBox!.width / 2).toBeGreaterThan(card!.x + card!.width / 2);
});

test("keeps the preparation guide anchored while a discussion point expands", async ({ page }) => {
  await openPreparation(page, "Get a ticket");

  const modal = page.locator(".preparation-modal");
  const guide = page.locator(".preparation-tutor-card > p").first();
  const firstPoint = page.locator(".preparation-point-toggle").first();
  const helper = page.locator(".preparation-point-helper").first();
  const [modalBefore, guideBefore] = await Promise.all([modal.boundingBox(), guide.boundingBox()]);

  expect(modalBefore).not.toBeNull();
  expect(guideBefore).not.toBeNull();
  // Trigger the accordion without Playwright scrolling the modal to centre the
  // button; this isolates layout movement caused by the expansion itself.
  await firstPoint.evaluate((element: HTMLButtonElement) => element.click());
  await expect(firstPoint).toHaveAttribute("aria-expanded", "true");
  await expect.poll(async () => (await helper.boundingBox())?.height ?? 0).toBeGreaterThan(1);

  const [modalAfter, guideAfter] = await Promise.all([modal.boundingBox(), guide.boundingBox()]);
  expect(modalAfter).not.toBeNull();
  expect(guideAfter).not.toBeNull();
  expect(modalAfter!.y).toBeCloseTo(modalBefore!.y, 1);
  expect(guideAfter!.y).toBeCloseTo(guideBefore!.y, 1);
});

test("stacks live phrase hints with Arabic first and lighter English copy", async ({ page }) => {
  await startTestSession(page);
  await openLivePhrases(page);

  const phraseCard = page.locator(".voice-orb-side-panel .voice-orb-prompt").first();
  const arabic = phraseCard.locator("strong");
  const english = phraseCard.locator("small");

  await expect(phraseCard.locator(".arabic-translit")).toHaveCount(0);
  await expect(english).toHaveCSS("font-weight", "400");

  const [arabicBox, englishBox] = await Promise.all([arabic.boundingBox(), english.boundingBox()]);
  expect(arabicBox).not.toBeNull();
  expect(englishBox).not.toBeNull();
  expect(arabicBox!.y).toBeLessThan(englishBox!.y);
});

test("makes the desktop practice help rail fill the viewport height", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await startTestSession(page);

  const panel = page.locator(".voice-orb-side-panel");
  await expect(panel).toBeVisible();
  await expect(panel).toHaveCSS("top", "0px");
  await expect(panel).toHaveCSS("height", "900px");
  await expect(panel).toHaveCSS("right", "0px");

  const [panelBounds, finishButtonBounds] = await Promise.all([
    panel.boundingBox(),
    page.getByRole("button", { name: "Finish" }).boundingBox(),
  ]);
  expect(panelBounds).not.toBeNull();
  expect(finishButtonBounds).not.toBeNull();
  expect(panelBounds!.y).toBeCloseTo(0, 1);
  expect(panelBounds!.y + panelBounds!.height).toBeCloseTo(900, 1);
  expect(finishButtonBounds!.x + finishButtonBounds!.width).toBeLessThanOrEqual(panelBounds!.x);
});

test("keeps the practice help rail full height on tablet-width screens", async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 900 });
  await startTestSession(page);

  const panel = page.locator(".voice-orb-side-panel");
  await expect(panel).toHaveCSS("position", "fixed");
  await expect(panel).toHaveCSS("top", "0px");
  await expect(panel).toHaveCSS("height", "900px");
  await expect(panel).toHaveCSS("bottom", "0px");
});

test("keeps the practice help panel inline on compact screens", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await startTestSession(page);

  await expect(page.locator(".voice-orb-side-panel")).toHaveCSS("position", "static");
});

test("keeps the live dock sound waves close and compact while the learner speaks", async ({ page }) => {
  await startTestSession(page, "&e2eInput=speaking");

  const dock = page.locator(".voice-orb-dock");
  await expect(dock).toHaveClass(/is-speaking/);
  await expect.poll(() => dock.evaluate((element) => getComputedStyle(element, "::before").inset)).toBe("-4px");
  await expect.poll(() => dock.evaluate((element) => getComputedStyle(element, "::after").inset)).toBe("-9px");
});

test("tells a guest why voice practice needs an account and lets them keep browsing", async ({ page }) => {
  await page.goto("/");
  await page.locator(".sahra-access-nav-signup").click();
  await page.getByRole("button", { name: "Continue as guest" }).click();
  await page.waitForTimeout(500);
  await page.getByRole("button", { name: "Open Market run practice" }).click();
  await page.getByRole("button", { name: "Start practising" }).click();

  const dialog = page.getByRole("dialog", { name: "Feel ready to speak." });
  await expect(dialog).toContainText("Voice practice needs a free account.");
  await expect(dialog.getByRole("button", { name: "Continue as guest" })).toHaveCount(0);
  await dialog.getByRole("button", { name: "Keep browsing scenarios" }).click();

  await expect(dialog).toBeHidden();
  // The guest stays on the scenario they opened instead of losing their place.
  await expect(page.getByRole("button", { name: "Start practising" })).toBeVisible();
});

test("plays the hotel conversation one message at a time", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  const card = page.locator(".sahra-product-shot-conversation");
  const messages = card.locator(".sahra-conversation-message");
  await expect(messages).toHaveCount(4);
  await expect(card.locator(".sahra-message-wave")).toHaveCount(0);
  // Nothing plays until the card scrolls into view.
  await expect(messages.first()).toHaveCSS("animation-name", "none");

  await card.scrollIntoViewIfNeeded();
  await expect(card).toHaveClass(/is-inview/);
  const delays = await messages.evaluateAll((all) => all.map((message) => parseFloat(getComputedStyle(message).animationDelay)));
  delays.forEach((delay, i) => { if (i > 0) expect(delay, `message ${i + 1}`).toBeGreaterThan(delays[i - 1]); });

  // Every message ends with its words showing.
  for (const message of await messages.all()) {
    await expect.poll(() => message.evaluate((el) => getComputedStyle(el).opacity), { timeout: 8_000 }).toBe("1");
  }
});

test("shows the whole hotel conversation at once under reduced motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  const card = page.locator(".sahra-product-shot-conversation");
  await card.scrollIntoViewIfNeeded();
  for (const message of await card.locator(".sahra-conversation-message").all()) await expect(message).toHaveCSS("opacity", "1");
  for (const words of await card.locator(".sahra-conversation-message > strong").all()) await expect(words).toHaveCSS("opacity", "1");
});

test("spreads the desktop hero across the full page column", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await expect(page.locator(".sahra-access-nav")).toBeVisible();
  const hero = await page.evaluate(() => {
    const box = (selector: string) => document.querySelector(selector)!.getBoundingClientRect();
    const column = box(".sahra-access-nav");
    return {
      copyLeft: box(".sahra-access-copy").left,
      copyRight: box(".sahra-access-copy").right,
      orbitLeft: box("#voices").left,
      orbitRight: box("#voices").right,
      orbitSize: box("#voices").width,
      columnLeft: column.left,
      columnRight: column.right,
      headlineSize: parseFloat(getComputedStyle(document.querySelector(".sahra-access-copy h1")!).fontSize),
    };
  });
  // Copy starts at the page column's left edge and the tutor orbit ends at
  // its right edge, so the hero uses the full width instead of a tight
  // centred cluster.
  expect(Math.abs(hero.copyLeft - (hero.columnLeft + 24))).toBeLessThanOrEqual(2);
  expect(Math.abs(hero.orbitRight - (hero.columnRight - 24))).toBeLessThanOrEqual(2);
  expect(hero.orbitSize).toBeGreaterThanOrEqual(540);
  expect(hero.orbitLeft).toBeGreaterThan(hero.copyRight);
  expect(hero.headlineSize).toBeGreaterThanOrEqual(56);
});

test("keeps the feedback button clear of the live practice controls", async ({ page }) => {
  const overlaps = (a: DOMRect, b: DOMRect) => !(a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom);
  for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
    await page.setViewportSize(viewport);
    await startTestSession(page);
    await expect(page.getByRole("button", { name: "Send feedback or report a bug" })).toBeVisible();
    const layout = await page.evaluate(() => {
      const rect = (el: Element) => el.getBoundingClientRect().toJSON() as DOMRect;
      return {
        fab: rect(document.querySelector(".sfb-fab")!),
        bar: rect(document.querySelector(".voice-orb-controls")!),
        controls: [...document.querySelectorAll(".voice-orb-shell button")].map((el) => ({ label: (el.getAttribute("aria-label") || el.textContent || "").trim().slice(0, 30), box: rect(el), inBar: !!el.closest(".voice-orb-controls") })),
      };
    });
    // Nothing tappable sits under the button. On phones the phrase list
    // scrolls behind the bottom bar, so the button lives inside that bar,
    // beside the centred mic controls.
    const isPhone = viewport.width < 600;
    const blocked = layout.controls.filter(({ box, inBar }) => box.width > 0 && overlaps(box, layout.fab) && (!isPhone || inBar));
    expect(blocked.map(({ label }) => label), `at ${viewport.width}px`).toEqual([]);
    if (isPhone) expect(layout.fab.top, "inside the bottom bar").toBeGreaterThanOrEqual(layout.bar.top);
  }
});
