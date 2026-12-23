import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  // Video autoplay and timing checks can be slow on shared CI machines; a real failure still fails three times.
  retries: process.env.CI ? 2 : 0,
  reporter: "list",
  use: {
    baseURL: "http://localhost:4527",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  webServer: {
    command: "npm run dev -- --port 4527",
    url: "http://localhost:4527",
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    // Production has Google sign-in on, so test the button too.
    env: { NEXT_PUBLIC_GOOGLE_SIGNIN_ENABLED: "1" },
  },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] }, testIgnore: /mobile-responsive\.spec/ },
    // Responsive checks run on the real mobile engines. WebKit matters most:
    // the iPhone-only reveal bug did not reproduce in Chromium.
    { name: "mobile-safari", use: { ...devices["iPhone 13"] }, testMatch: /mobile-responsive\.spec/ },
    { name: "mobile-chrome", use: { ...devices["Pixel 7"] }, testMatch: /mobile-responsive\.spec/ },
  ],
});
