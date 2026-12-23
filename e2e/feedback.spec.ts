import { expect, test, type Page, type Route } from "@playwright/test";
import { issueFor, parseFeedbackRequest } from "../app/feedback/report";

/**
 * The feedback widget: the bug button, the report form, screenshots and
 * uploads, markup, and what reaches /api/feedback and GitHub.
 */

// The button is server-rendered, so a click can land before React has
// hydrated it. Retry until the panel opens.
const clickUntilOpen = async (page: Page) => {
  const panel = page.getByRole("dialog", { name: "Send feedback" });
  await expect(async () => {
    await page.getByRole("button", { name: "Send feedback or report a bug" }).click({ timeout: 2_000 });
    await expect(panel).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 15_000 });
  return panel;
};

const openPanel = async (page: Page) => {
  await page.goto("/");
  return clickUntilOpen(page);
};

test("opens from a round bug button and asks for details before sending", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  const fab = page.getByRole("button", { name: "Send feedback or report a bug" });
  const box = (await fab.boundingBox())!;
  expect(Math.round(box.width)).toBe(Math.round(box.height));
  await expect(fab).toHaveCSS("border-radius", "50%");

  const panel = await clickUntilOpen(page);
  await expect(panel.getByRole("combobox")).toHaveValue("bug");
  await panel.getByRole("button", { name: "Send feedback" }).click();
  await expect(panel.getByRole("alert")).toHaveText("Add a sentence about what happened (at least 20 characters).");
  // The counter shows how much is left, and clears once there's a sentence.
  await panel.locator("textarea").fill("Mic stops");
  await expect(panel.locator(".sfb-count")).toHaveText("11 more characters");
  await panel.locator("textarea").fill("The mic stops after ten seconds.");
  await expect(panel.locator(".sfb-count")).toHaveText("");

  // Escape closes it and focus returns to the bug button.
  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();
  await expect(fab).toBeFocused();
});

test("keeps the panel's type scale consistent", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const panel = await openPanel(page);
  const sizes = await panel.evaluate((root) => {
    const size = (selector: string) => getComputedStyle(root.querySelector(selector)!).fontSize;
    return {
      controls: [size("select"), size("textarea"), size(".sfb-tile strong"), size(".sfb-send"), size("input[type=email]")],
      title: size(".sfb-header h2"),
      label: size(".sfb-field > span"),
    };
  });
  expect(new Set(sizes.controls)).toEqual(new Set(["14px"]));
  expect(sizes.title).toBe("16px");
  expect(sizes.label).toBe("13px");
  const send = (await panel.locator(".sfb-send").boundingBox())!;
  const form = (await panel.locator(".sfb-form").boundingBox())!;
  expect(send.width).toBeGreaterThan(form.width - 40);
});

test("offers just a screenshot or an uploaded image, and sends both", async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  let payload: Record<string, unknown> | null = null;
  await page.route("**/api/feedback", async (route: Route) => {
    payload = route.request().postDataJSON();
    await route.fulfill({ contentType: "application/json", body: JSON.stringify({ ok: true, number: 7 }) });
  });
  const panel = await openPanel(page);
  await expect(panel.locator(".sfb-tile")).toHaveCount(2);
  await expect(panel.locator(".sfb-tile strong")).toHaveText(["Screenshot", "Upload image"]);
  // Stacked, each the full width of the form.
  const [shot, upload] = await panel.locator(".sfb-tile").evaluateAll((tiles) => tiles.map((tile) => tile.getBoundingClientRect().toJSON()));
  expect(upload.top).toBeGreaterThan(shot.bottom - 1);
  expect(Math.round(shot.width)).toBe(Math.round(upload.width));

  await panel.getByRole("button", { name: /Screenshot/ }).click();
  await expect(page.locator(".sfb-captures li")).toHaveCount(1, { timeout: 20_000 });

  // A real PNG, built in the page, uploaded through the file input.
  const png = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 40;
    canvas.height = 30;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#65d99e";
    ctx.fillRect(0, 0, 40, 30);
    return canvas.toDataURL("image/png").split(",")[1];
  });
  await page.locator(".sfb-panel input[type=file]").setInputFiles({ name: "phone.png", mimeType: "image/png", buffer: Buffer.from(png, "base64") });
  await expect(page.locator(".sfb-captures li")).toHaveCount(2, { timeout: 10_000 });

  await page.locator(".sfb-panel select").selectOption("arabic");
  await page.locator(".sfb-panel textarea").fill("The Arabic for tomatoes should be بندورة here.");
  await page.locator(".sfb-panel input[type=email]").fill("learner@example.com");
  await page.getByRole("button", { name: "Send feedback" }).click();
  await expect(page.getByRole("dialog", { name: "Thank you" })).toBeVisible();

  const sent = payload as unknown as { category: string; details: string; email: string; website: string; context: Record<string, unknown>; attachments: Array<{ kind: string; name: string; dataUrl: string }> };
  expect(sent.category).toBe("arabic");
  expect(sent.email).toBe("learner@example.com");
  expect(sent.website).toBe("");
  expect(sent.attachments.map((item) => item.kind)).toEqual(["screenshot", "upload"]);
  expect(sent.attachments[1].name).toBe("phone.png");
  expect(sent.attachments.every((item) => /^data:image\/jpeg;base64,/.test(item.dataUrl))).toBe(true);
  expect(sent.context.screen).toBe("Landing page");
  // The page address is sent without its query string.
  expect(String(sent.context.page)).not.toContain("?");
});

test("burns redaction into the image when a screenshot is marked up", async ({ page }) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 1280, height: 800 });
  const panel = await openPanel(page);
  await panel.getByRole("button", { name: /Screenshot/ }).click();
  const thumb = page.locator(".sfb-captures img").first();
  await expect(thumb).toBeVisible({ timeout: 20_000 });
  const before = await thumb.getAttribute("src");

  await page.getByRole("button", { name: "Mark up Screenshot" }).click();
  const canvas = page.locator(".sfb-annotator-stage canvas");
  await expect(canvas).toBeVisible();
  await page.getByRole("button", { name: "Hide" }).click();
  const area = (await canvas.boundingBox())!;
  await page.mouse.move(area.x + area.width * 0.2, area.y + area.height * 0.2);
  await page.mouse.down();
  await page.mouse.move(area.x + area.width * 0.6, area.y + area.height * 0.6, { steps: 6 });
  await page.mouse.up();
  await page.getByRole("button", { name: "Done" }).click();

  const after = await thumb.getAttribute("src");
  expect(after).not.toBe(before);
  // The middle of the redacted box is solid black in the exported image.
  const pixel = await page.evaluate(async (src) => {
    const image = new Image();
    image.src = src!;
    await image.decode();
    const canvasEl = document.createElement("canvas");
    canvasEl.width = image.naturalWidth;
    canvasEl.height = image.naturalHeight;
    const ctx = canvasEl.getContext("2d")!;
    ctx.drawImage(image, 0, 0);
    return [...ctx.getImageData(Math.round(image.naturalWidth * 0.4), Math.round(image.naturalHeight * 0.4), 1, 1).data].slice(0, 3);
  }, after);
  expect(Math.max(...pixel)).toBeLessThanOrEqual(12);
});

test("fits the panel as a bottom sheet on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const panel = await openPanel(page);
  // Measure after the panel's slide-up has finished.
  await panel.evaluate((el) => Promise.all(el.getAnimations().map((animation) => animation.finished)));
  const box = (await panel.boundingBox())!;
  expect(Math.round(box.x)).toBe(0);
  expect(Math.round(box.width)).toBe(390);
  expect(Math.round(box.y + box.height)).toBe(844);
  await expect(panel.locator("textarea")).toHaveCSS("font-size", "16px");
});

test("validates reports on the server and quietly drops spam", async ({ request }) => {
  const human = { secondsOpen: 20 };
  const bad = await request.post("/api/feedback", { data: { ...human, category: "nope", details: "Hello there" } });
  expect(bad.status()).toBe(400);

  const tooShort = await request.post("/api/feedback", { data: { ...human, category: "bug", details: "It broke" } });
  expect(tooShort.status()).toBe(400);

  // Each kind of spam gets the same calm "ok" and is never filed.
  const spam = [
    { ...human, category: "bug", details: "Buy cheap things at our store today", website: "https://spam.example" },
    { secondsOpen: 0.4, category: "bug", details: "Posted instantly by a script" },
    { ...human, category: "other", details: "https://a.example https://b.example https://c.example https://d.example" },
  ];
  for (const data of spam) {
    const response = await request.post("/api/feedback", { data });
    expect(response.status()).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
  }

  // Without a GitHub token, local development logs the report instead.
  const details = `More taxi scenarios please ${Date.now()}`;
  const good = await request.post("/api/feedback", { data: { ...human, category: "idea", details } });
  expect(good.status()).toBe(200);
  expect(await good.json()).toMatchObject({ ok: true, dev: true });

  // Sending the same thing again counts once.
  const repeat = await request.post("/api/feedback", { data: { ...human, category: "idea", details } });
  expect(await repeat.json()).toEqual({ ok: true });
});

test("writes a GitHub issue with labels, attachments and no live @mentions", () => {
  const parsed = parseFeedbackRequest({
    secondsOpen: 30,
    category: "bug",
    details: "Mic stops after 10s @someone please look\nSecond line",
    email: "",
    context: { screen: "Live practice", viewport: "390×844 @3x", recentErrors: ["TypeError: x is undefined"] },
    attachments: [{ kind: "screenshot", name: "Screenshot", dataUrl: "data:image/jpeg;base64,QUJD", note: "Live practice, scrolled 0px" }],
  });
  expect(parsed.ok).toBe(true);
  if (!parsed.ok) return;
  expect(parsed.isSpam).toBe(false);
  const issue = issueFor(parsed.report, ["https://github.com/o/r/blob/feedback-attachments/f/1.jpg?raw=true"], "abc1234");
  expect(issue.title).toBe("[Bug] Mic stops after 10s @​someone please look");
  expect(issue.labels).toEqual(["feedback", "bug"]);
  expect(issue.body).toContain("![Screenshot](https://github.com/o/r/blob/feedback-attachments/f/1.jpg?raw=true)");
  expect(issue.body).toContain("Live practice, scrolled 0px");
  expect(issue.body).toContain("| Screen | Live practice |");
  expect(issue.body).toContain("TypeError: x is undefined");
  expect(issue.body).not.toMatch(/@someone/);
});
