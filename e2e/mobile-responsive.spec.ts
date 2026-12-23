import { expect, test, type Page } from "@playwright/test";

/**
 * Responsive checks for the marketing page on phones and tablets.
 *
 * Runs under both the WebKit (iOS Safari) and Chromium (Android) mobile
 * projects. Each assertion targets a bug that actually shipped: clipped tutor
 * rings, dead space in the conversation card, and scroll reveals that fired
 * before the section was on screen.
 */

const VIEWPORTS = [
  { name: "small phone", width: 320, height: 568 },
  { name: "iPhone SE", width: 375, height: 667 },
  { name: "iPhone 14", width: 390, height: 844 },
  { name: "Pro Max", width: 430, height: 932 },
  { name: "tablet", width: 768, height: 1024 },
];

// Apple's HIG minimum; Material asks for 48dp, so 44 is the floor.
const MIN_TAP_TARGET = 44;
// The nav pill is compact by design; WCAG 2.5.8 (AA) sets the floor at 24.
const NAV_TAP_TARGET = 36;
// The hero button was trimmed to 40px on request; still well above WCAG's 24.
const HERO_TAP_TARGET = 40;

async function openLanding(page: Page) {
  await page.goto("/");
  await expect(page.locator(".sahra-access-nav")).toBeVisible();
}

for (const viewport of VIEWPORTS) {
  test.describe(`${viewport.name} (${viewport.width}px)`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height }, isMobile: true, hasTouch: true });

    test("never scrolls sideways", async ({ page }) => {
      await openLanding(page);
      // Walk the whole page so lazily revealed sections are laid out too.
      await page.evaluate(async () => {
        for (let y = 0; y < document.body.scrollHeight; y += 400) {
          window.scrollTo(0, y);
          await new Promise((r) => setTimeout(r, 30));
        }
        window.scrollTo(0, 0);
      });
      const overflow = await page.evaluate(() => {
        const root = document.documentElement;
        const offenders: string[] = [];
        // Marquees and scroll rails overflow by design inside a clipped parent.
        const clippedAncestor = (el: Element) => {
          for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
            const o = getComputedStyle(p);
            if (o.overflowX === "hidden" || o.overflowX === "clip" || o.overflowX === "auto" || o.overflowX === "scroll") return true;
          }
          return false;
        };
        document.querySelectorAll("main *").forEach((el) => {
          const r = el.getBoundingClientRect();
          if (r.width === 0 || r.height === 0) return;
          if (r.right > root.clientWidth + 1 && !clippedAncestor(el)) {
            offenders.push(`${el.tagName.toLowerCase()}.${String(el.className).split(" ")[0]} right=${Math.round(r.right)}`);
          }
        });
        return { scrollWidth: root.scrollWidth, clientWidth: root.clientWidth, offenders: offenders.slice(0, 8) };
      });
      expect(overflow.offenders, `elements past the right edge: ${overflow.offenders.join(", ")}`).toEqual([]);
      expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.clientWidth + 1);
    });

    test("keeps the nav on one tidy row", async ({ page }) => {
      await openLanding(page);
      const nav = await page.evaluate(() => {
        const bar = document.querySelector(".sahra-access-nav")!.getBoundingClientRect();
        const brand = document.querySelector(".sahra-access-brand")!.getBoundingClientRect();
        const cta = [...document.querySelectorAll<HTMLElement>(".sahra-access-nav button, .sahra-access-nav a")]
          .filter((el) => el.offsetParent !== null)
          .map((el) => el.getBoundingClientRect());
        return {
          height: bar.height,
          brandRight: brand.right,
          viewport: window.innerWidth,
          controls: cta.map((r) => ({ left: r.left, right: r.right, top: r.top, bottom: r.bottom })),
          barTop: bar.top,
          barBottom: bar.bottom,
        };
      });
      expect(nav.height).toBeGreaterThanOrEqual(48);
      expect(nav.height).toBeLessThanOrEqual(80);
      for (const control of nav.controls) {
        expect(control.right).toBeLessThanOrEqual(nav.viewport + 1);
        // Every visible control sits inside the bar, i.e. nothing wrapped.
        expect(control.top).toBeGreaterThanOrEqual(nav.barTop - 1);
        expect(control.bottom).toBeLessThanOrEqual(nav.barBottom + 1);
      }
    });

    test("fits the hero headline and copy", async ({ page }) => {
      await openLanding(page);
      const hero = await page.evaluate(() => {
        const h1 = document.querySelector(".sahra-access-copy h1")!.getBoundingClientRect();
        const desc = document.querySelector(".sahra-access-description")!.getBoundingClientRect();
        return { h1Right: h1.right, h1Left: h1.left, descRight: desc.right, vw: window.innerWidth };
      });
      expect(hero.h1Left).toBeGreaterThanOrEqual(0);
      expect(hero.h1Right).toBeLessThanOrEqual(hero.vw + 1);
      expect(hero.descRight).toBeLessThanOrEqual(hero.vw + 1);
    });

    test("draws every tutor ring in full", async ({ page }) => {
      await openLanding(page);
      const rings = await page.evaluate(() => {
        const picker = document.querySelector(".sahra-voice-picker")!;
        const clips = getComputedStyle(picker).overflow !== "visible";
        const box = picker.getBoundingClientRect();
        // The selected ring is a box-shadow reaching 4px past the circle.
        const reach = 4;
        return [...picker.querySelectorAll<HTMLElement>(":scope > button")]
          .filter((b) => b.getBoundingClientRect().width > 0)
          .map((b) => {
            const r = b.getBoundingClientRect();
            return {
              label: b.getAttribute("aria-label"),
              clips,
              topOk: !clips || r.top - reach >= box.top - 0.5,
              bottomOk: !clips || r.bottom + reach <= box.bottom + 0.5,
              leftOk: !clips || r.left - reach >= box.left - 0.5,
              rightOk: !clips || r.right + reach <= box.right + 0.5,
            };
          });
      });
      expect(rings.length).toBeGreaterThan(0);
      for (const ring of rings) {
        expect(ring, `${ring.label} is cropped`).toMatchObject({ topOk: true, bottomOk: true, leftOk: true, rightOk: true });
      }
    });

    test("only reveals sections once they are on screen", async ({ page }) => {
      await openLanding(page);
      await page.waitForTimeout(1500);
      const offscreenRevealed = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>("[data-sahra-reveal]")]
        .filter((el) => el.getBoundingClientRect().top > window.innerHeight * 1.5)
        .filter((el) => el.classList.contains("is-revealed")).length);
      // A section well below the fold must not have played its entrance yet.
      expect(offscreenRevealed).toBe(0);

      const faq = page.locator("#faq");
      await faq.scrollIntoViewIfNeeded();
      await expect(faq).toHaveClass(/is-revealed/);
      await expect.poll(async () => Number(await faq.evaluate((el) => getComputedStyle(el).opacity))).toBeGreaterThan(0.99);
    });

    test("plays the conversation in view, with no dead space", async ({ page }) => {
      await openLanding(page);
      const card = page.locator(".sahra-product-shot-conversation");
      const messages = card.locator(".sahra-conversation-message");

      // Before the card is reached nothing has arrived yet.
      await page.waitForTimeout(1200);
      const hiddenBefore = await messages.evaluateAll((els) => els.map((el) => Number(getComputedStyle(el).opacity)));
      expect(Math.max(...hiddenBefore)).toBeLessThan(0.01);

      await card.scrollIntoViewIfNeeded();
      await expect(card).toHaveClass(/is-inview/);
      // The last message lands after its 2.7s delay plus a 0.55s entrance.
      await expect.poll(
        async () => Math.min(...await messages.evaluateAll((els) => els
          .filter((el) => getComputedStyle(el).display !== "none")
          .map((el) => Number(getComputedStyle(el).opacity)))),
        { timeout: 6000 },
      ).toBeGreaterThan(0.99);

      const spacing = await card.evaluate((el) => {
        const shown = [...el.querySelectorAll<HTMLElement>(".sahra-conversation-message")].filter((m) => getComputedStyle(m).display !== "none");
        const header = el.querySelector(".sahra-conversation-demo-heading")!.getBoundingClientRect();
        return {
          above: shown[0].getBoundingClientRect().top - header.bottom,
          below: el.getBoundingClientRect().bottom - shown[shown.length - 1].getBoundingClientRect().bottom,
        };
      });
      expect(spacing.below).toBeLessThanOrEqual(72);
      // The exchange sits centred: the gap under the header matches the gap
      // under the last message, within the card's 1px border.
      expect(Math.abs(spacing.above - spacing.below), `above ${spacing.above}px, below ${spacing.below}px`).toBeLessThanOrEqual(2);
    });

    test("keeps the live card's chip clear of the rings and its prompt inside", async ({ page }) => {
      await openLanding(page);
      const live = await page.locator(".sahra-product-shot-live").evaluate((shot) => {
        const card = shot.getBoundingClientRect();
        const chip = shot.querySelector(".sahra-live-card-topline small")!.getBoundingClientRect();
        const speaker = shot.querySelector(".sahra-live-speaker")!;
        const centre = speaker.getBoundingClientRect().top + speaker.getBoundingClientRect().height / 2;
        const outerRing = Number.parseFloat(getComputedStyle(speaker, "::after").height);
        const response = shot.querySelector(".sahra-live-response")!.getBoundingClientRect();
        return { gapUnderChip: centre - outerRing / 2 - chip.bottom, roomUnderPrompt: card.bottom - response.bottom };
      });
      // The scenario chip used to sit on the outer ring, and at 320px the
      // prompt and mic ran off the bottom of the card.
      expect(live.gapUnderChip, "outer ring overlaps the scenario chip").toBeGreaterThanOrEqual(4);
      expect(live.roomUnderPrompt, "prompt runs past the card").toBeGreaterThanOrEqual(4);
    });

    test("opens a sign-in dialog that fits the screen", async ({ page }) => {
      await openLanding(page);
      await page.locator(".sahra-access-nav").getByRole("button", { name: /get started|sign in/i }).first().click();
      const dialog = page.getByRole("dialog");
      await expect(dialog).toBeVisible();
      const fit = await dialog.evaluate((el) => {
        const r = el.getBoundingClientRect();
        const close = el.querySelector(".sahra-signin-modal-close")!.getBoundingClientRect();
        return { left: r.left, right: r.right, vw: window.innerWidth, closeVisible: close.top >= 0 && close.right <= window.innerWidth };
      });
      expect(fit.left).toBeGreaterThanOrEqual(0);
      expect(fit.right).toBeLessThanOrEqual(fit.vw + 1);
      expect(fit.closeVisible).toBe(true);
      await page.keyboard.press("Escape");
      await expect(dialog).toBeHidden();
    });

    test("puts the hero call to action right under the tutor circles", async ({ page }) => {
      await openLanding(page);
      const layout = await page.evaluate(() => {
        const cta = document.querySelector(".sahra-access-primary")!.getBoundingClientRect();
        const circles = document.getElementById("voices")!.getBoundingClientRect();
        return { ctaTop: cta.top, ctaHeight: cta.height, ctaRight: cta.right, circlesBottom: circles.bottom, width: innerWidth };
      });
      // Phones used to hide the hero button entirely.
      expect(layout.ctaHeight).toBeGreaterThanOrEqual(HERO_TAP_TARGET);
      expect(layout.ctaTop).toBeGreaterThanOrEqual(layout.circlesBottom);
      expect(layout.ctaTop - layout.circlesBottom).toBeLessThanOrEqual(48);
      expect(layout.ctaRight).toBeLessThanOrEqual(layout.width);
    });

    test("fits the closing call to action inside its card", async ({ page }) => {
      await openLanding(page);
      const cta = page.locator(".sahra-tatreez-cta");
      await cta.scrollIntoViewIfNeeded();
      const fit = await cta.evaluate((section) => {
        const card = section.getBoundingClientRect();
        return [...section.querySelectorAll<HTMLElement>(".sahra-tatreez-cta-content h2, .sahra-tatreez-cta-content > span")].map((el) => {
          const box = el.getBoundingClientRect();
          return { text: el.textContent?.slice(0, 20), left: box.left - card.left, right: card.right - box.right, clipped: el.scrollWidth > el.clientWidth + 1 };
        });
      });
      // The heading was nowrap and ran past the card, which clips overflow.
      for (const line of fit) {
        expect(line.left, `${line.text} left edge`).toBeGreaterThanOrEqual(0);
        expect(line.right, `${line.text} right edge`).toBeGreaterThanOrEqual(0);
        expect(line.clipped, `${line.text} clipped`).toBe(false);
      }
    });

    test("gives primary actions a thumb-sized tap target", async ({ page }) => {
      await openLanding(page);
      const small = await page.evaluate(({ content, nav, hero }) => {
        // Content CTAs get Apple's 44px. The nav pill is deliberately compact
        // at 36px so it sits inside the bar — still well above WCAG 2.5.8's
        // 24px minimum. Anything below these floors is a regression.
        const floors: Array<[string, number]> = [
          [".sahra-access-primary", hero],
          [".sahra-faq-list h3 button", content],
          [".sahra-access-nav-signup", nav],
          [".sahra-access-nav-button", nav],
        ];
        const out: string[] = [];
        for (const [sel, min] of floors) {
          document.querySelectorAll<HTMLElement>(sel).forEach((el) => {
            if (el.offsetParent === null) return;
            const r = el.getBoundingClientRect();
            if (r.height < min) out.push(`${sel} ${Math.round(r.height)}px (min ${min})`);
          });
        }
        return [...new Set(out)];
      }, { content: MIN_TAP_TARGET, nav: NAV_TAP_TARGET, hero: HERO_TAP_TARGET });
      expect(small, `targets too small: ${small.join(", ")}`).toEqual([]);
    });
  });
}
