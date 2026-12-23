import { expect, test } from "@playwright/test";

test("serves a public privacy policy that names who processes learner data", async ({ page }) => {
  await page.goto("/privacy");
  await expect(page.getByRole("heading", { level: 1, name: "Your privacy at Sahara Studio" })).toBeVisible();
  await expect(page.getByRole("link", { name: "privacy@example.com" }).first()).toHaveAttribute("href", "mailto:privacy@example.com");
  for (const service of ["Supabase", "Google (Gemini)", "PostHog"]) {
    await expect(page.getByRole("cell", { name: service, exact: true })).toBeVisible();
  }
  await expect(page.getByRole("cell", { name: "Stripe", exact: true })).toHaveCount(0);
});

test("links to the privacy policy from the homepage footer", async ({ page }) => {
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await expect(page.locator("footer").getByRole("link", { name: "Privacy" })).toHaveAttribute("href", "/privacy");
});
