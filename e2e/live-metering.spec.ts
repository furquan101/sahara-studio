import { expect, test, type Page, type WebSocketRoute } from "@playwright/test";

// Drives the real live-session path (not ?e2e=1, which skips it) with a fake
// microphone. The session API is mocked to hand out tiny reservations, and
// Gemini's socket is mocked so no model is called and nothing is billed.

test.use({
  permissions: ["microphone"],
  launchOptions: { args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] },
});

const SESSION_ID = "11111111-2222-4333-8444-555555555555";

test.beforeEach(async ({ context }) => {
  await context.addCookies([{ name: "sahra_local_preview", value: "1", url: "http://localhost:4527", httpOnly: true, sameSite: "Lax" }]);
});

type SessionReply = { status: number; body: Record<string, unknown> };

/** Mocks the session API and Gemini's socket, and records every settle call. */
async function mockLiveBackend(page: Page, replies: SessionReply[]) {
  const sessionRequests: unknown[] = [];
  const finished: string[] = [];
  let call = 0;
  await page.route("**/api/live-session", async (route) => {
    sessionRequests.push(route.request().postDataJSON());
    const reply = replies[Math.min(call, replies.length - 1)];
    call += 1;
    await route.fulfill({ status: reply.status, contentType: "application/json", body: JSON.stringify(reply.body) });
  });
  await page.route("**/api/live-session/finish", async (route) => {
    finished.push((route.request().postDataJSON() as { sessionId: string }).sessionId);
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true }) });
  });
  await page.routeWebSocket(/generativelanguage\.googleapis\.com/, (ws: WebSocketRoute) => {
    ws.onMessage((message) => {
      const text = typeof message === "string" ? message : message.toString();
      if (text.includes("\"setup\"")) ws.send(JSON.stringify({ setupComplete: {} }));
    });
  });
  return { sessionRequests, finished };
}

function grantedSession(grantedSeconds: number, remainingCredits: number): SessionReply {
  return {
    status: 200,
    body: {
      token: "auth_tokens/e2e-fake",
      model: "gemini-3.8-live",
      modelVariant: "gemini-3.8",
      vadVariant: "baseline",
      config: { systemInstruction: "E2E tutor." },
      sessionId: SESSION_ID,
      grantedSeconds,
      remainingCredits,
      plan: "free",
    },
  };
}

async function startConversation(page: Page) {
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(500);
  await page.getByRole("textbox", { name: "Describe the conversation you want to practise" }).fill("Order a coffee and ask for the bill");
  await page.getByRole("button", { name: "Start conversation" }).click();
}

test("tells a learner with no minutes left why, and when they renew", async ({ page }) => {
  await mockLiveBackend(page, [{ status: 402, body: { error: "You’re out of voice minutes for this month.", code: "out_of_minutes", remainingCredits: 0, plan: "free" } }]);
  await startConversation(page);

  const dialog = page.getByRole("dialog", { name: "That’s this month’s practice." });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText("Out of voice minutes")).toBeVisible();
  await expect(dialog.getByText(/Your minutes renew/)).toBeVisible();
  await expect(dialog.getByRole("button", { name: /Upgrade/ })).toHaveCount(0);

  await dialog.getByRole("button", { name: "Done for now" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Pick a moment" })).toBeVisible();
});

test("gives the real renewal date for a period that starts on the 31st", async ({ page }) => {
  // Postgres adds a month by clamping to the month's end: 31 Jan renews on 28 Feb, not 3 Mar.
  await page.route("**/api/entitlement", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ plan: "free", remainingCredits: 0, remainingMinutes: 0, periodCredits: 600, periodMinutes: 10, periodStart: "2027-01-31T12:00:00Z" }) }));
  await mockLiveBackend(page, [{ status: 402, body: { error: "You’re out of voice minutes for this month.", code: "out_of_minutes", remainingCredits: 0, plan: "free" } }]);
  await startConversation(page);

  const dialog = page.getByRole("dialog", { name: "That’s this month’s practice." });
  await expect(dialog.getByText(/Your minutes renew on (28 Feb|Feb 28)\b/)).toBeVisible();
});

test("stops the chat when the minutes run out and settles the session once", async ({ page }) => {
  const backend = await mockLiveBackend(page, [grantedSession(3, 0)]);
  await startConversation(page);

  await expect(page.locator(".voice-orb-header")).toBeVisible();
  const dialog = page.getByRole("dialog", { name: "That’s this month’s practice." });
  await expect(dialog).toBeVisible({ timeout: 10_000 });
  await expect.poll(() => backend.finished).toEqual([SESSION_ID]);
});

test("pauses at the session limit when minutes remain and starts again on request", async ({ page }) => {
  const backend = await mockLiveBackend(page, [grantedSession(3, 300), grantedSession(60, 240)]);
  await startConversation(page);

  const dialog = page.getByRole("dialog", { name: "That’s 15 minutes of practice." });
  await expect(dialog).toBeVisible({ timeout: 10_000 });
  await expect(dialog.getByRole("button", { name: /Sahara/ })).toHaveCount(0);
  await expect.poll(() => backend.finished).toEqual([SESSION_ID]);

  await dialog.getByRole("button", { name: "Start a new conversation" }).click();
  await expect(dialog).toHaveCount(0);
  await expect.poll(() => backend.sessionRequests.length).toBe(2);
});

test("refunds unused minutes when the learner finishes early", async ({ page }) => {
  const backend = await mockLiveBackend(page, [grantedSession(600, 0)]);
  await startConversation(page);

  await expect(page.locator(".voice-orb-header")).toBeVisible();
  await page.waitForTimeout(1_000);
  await page.locator(".voice-orb-header").getByRole("button", { name: "Finish" }).click();
  await expect.poll(() => backend.finished).toEqual([SESSION_ID]);
  await expect(page.getByRole("dialog", { name: "That’s this month’s practice." })).toHaveCount(0);
});

test("settles the session when the tab is closed mid-chat", async ({ page }) => {
  const backend = await mockLiveBackend(page, [grantedSession(600, 0)]);
  await startConversation(page);
  await expect(page.locator(".voice-orb-header")).toBeVisible();
  await page.waitForTimeout(1_000);

  // Playwright stops routing a page's requests once it closes, so fire the
  // browser's own unload signal while the page is still open. The app must
  // answer it with a sendBeacon carrying the session id.
  const beaconSent = await page.evaluate(() => {
    let sent = false;
    const original = navigator.sendBeacon.bind(navigator);
    navigator.sendBeacon = (url, data) => { sent = String(url).endsWith("/api/live-session/finish"); return original(url, data); };
    window.dispatchEvent(new PageTransitionEvent("pagehide", { persisted: false }));
    return sent;
  });
  expect(beaconSent).toBe(true);
  await expect.poll(() => backend.finished).toEqual([SESSION_ID]);
});

test("refuses live sessions without a signed-in account", async ({ request }) => {
  const live = await request.post("/api/live-session", {
    data: { scenarioId: "market" },
    headers: { cookie: "" },
  });
  expect(live.status()).toBe(401);

  const finish = await request.post("/api/live-session/finish", { data: { sessionId: "not-a-session" } });
  expect(finish.status()).toBe(400);
});

test("shows the monthly minutes in the profile menu with no upgrade or billing buttons", async ({ page, context }) => {
  await context.clearCookies();
  await page.route("**/api/auth/session", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ user: { id: "00000000-0000-4000-8000-000000000003", displayName: "learner@example.com", email: "learner@example.com", fullName: "learner@example.com" }, canStartPractice: true }) }));
  await page.route("**/api/entitlement", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ plan: "free", remainingCredits: 600, remainingMinutes: 10, periodCredits: 600, periodMinutes: 10, periodStart: "2026-10-03T14:00:00Z" }) }));

  await page.goto("/", { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(500);
  await page.getByRole("button", { name: "Open learner profile" }).click();
  await expect(page.getByText("Voice minutes", { exact: true })).toBeVisible();
  await expect(page.getByRole("progressbar", { name: "Voice minutes remaining this period" })).toBeVisible();
  await expect(page.getByRole("button", { name: /Get more minutes|Manage subscription/ })).toHaveCount(0);
});
