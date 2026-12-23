import { expect, test } from "@playwright/test";
import { googleSignInRedirectUrl } from "../app/google-sign-in";

test("sends Google sign-ins back to the existing callback, marked as Google", () => {
  const url = new URL(googleSignInRedirectUrl("https://example.com"));
  expect(url.origin + url.pathname).toBe("https://example.com/auth/callback");
  expect(url.searchParams.get("next")).toBe("/");
  expect(url.searchParams.get("via")).toBe("google");
});

test("explains a cancelled Google sign-in instead of blaming an email link", async ({ page }) => {
  await page.goto("/auth/callback?via=google&error=access_denied&next=/");
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("dialog").getByRole("alert")).toHaveText(/Google sign-in didn.t finish/);
});

test("sends a missing Google code to the Google message too", async ({ request }) => {
  const response = await request.get("/auth/callback?via=google", { maxRedirects: 0 });
  expect(response.status()).toBe(303);
  expect(response.headers()["location"]).toContain("/?auth=google");
});

test("starts Google sign-in through Supabase with PKCE when the button is enabled", async ({ page }) => {
  let authorizeUrl = "";
  await page.route("**/auth/v1/authorize**", (route) => {
    authorizeUrl = route.request().url();
    return route.fulfill({ status: 200, contentType: "text/html", body: "<p>google</p>" });
  });
  await page.goto("/", { waitUntil: "domcontentloaded" });
  const dialog = page.getByRole("dialog");
  await expect(async () => {
    await page.getByRole("button", { name: "Get started for free" }).first().click();
    await expect(dialog).toBeVisible({ timeout: 1_000 });
  }).toPass();

  const google = dialog.getByRole("button", { name: "Continue with Google" });
  // Hidden unless NEXT_PUBLIC_GOOGLE_SIGNIN_ENABLED=1 for the dev server.
  test.skip(await google.count() === 0, "Google sign-in is switched off in this environment");

  await google.click();
  await page.waitForURL("**/auth/v1/authorize**");
  const authorize = new URL(authorizeUrl);
  expect(authorize.searchParams.get("provider")).toBe("google");
  expect(authorize.searchParams.get("code_challenge_method")).toBe("s256");
  expect(new URL(authorize.searchParams.get("redirect_to")!).searchParams.get("via")).toBe("google");
});

test("explains a Google error that Supabase reports after the # on the home page", async ({ page }) => {
  await page.goto("/#error=access_denied&error_code=bad_oauth_state&error_description=OAuth+state+parameter+missing");
  await expect(page.getByRole("dialog").getByRole("alert")).toHaveText(/Google sign-in didn.t finish/);
  await expect(page).toHaveURL(/\/$/);
});
