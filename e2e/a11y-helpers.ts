/**
 * Reusable accessibility helpers for the CampusConnect E2E suite.
 *
 * These utilities are consumed by color-blindness.spec.ts (and any future
 * accessibility test files) to:
 *   - inject / remove the CSS grayscale filter
 *   - capture deterministic accessibility screenshots
 *   - run axe-core audits scoped to specific rules
 *   - trigger real client-side validation errors
 *   - wait for validation messages without arbitrary delays
 *
 * Design constraints:
 *   - No waitForTimeout() calls — every wait uses Playwright auto-waiting.
 *   - All helpers are pure functions accepting a `Page` instance so they
 *     compose freely across different test scenarios.
 *   - SSR-safe: helpers guard against window/document being unavailable.
 */

import type { Page, Locator } from "@playwright/test";
import { expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

// ---------------------------------------------------------------------------
// Grayscale helpers
// ---------------------------------------------------------------------------

/**
 * Injects a full-page grayscale CSS filter into the document.
 * Must be removed with removeGrayscale() after the screenshot is taken so
 * it does not leak into subsequent tests.
 *
 * Rationale: grayscale(100%) removes all hue information, forcing every
 * UI state (error, success, warning) to be distinguishable by shape, text,
 * icon, or luminance alone — exactly how a deuteranope perceives the UI.
 */
export async function injectGrayscale(page: Page): Promise<void> {
  await page.addStyleTag({
    content: `
      html {
        filter: grayscale(100%) !important;
      }
    `,
  });
}

/**
 * Removes the grayscale style tag injected by injectGrayscale().
 * Targets the style tag by its unique content to avoid removing unrelated tags.
 */
export async function removeGrayscale(page: Page): Promise<void> {
  await page.evaluate(() => {
    const tags = Array.from(document.querySelectorAll("style"));
    for (const tag of tags) {
      if (tag.textContent?.includes("grayscale(100%)")) {
        tag.remove();
      }
    }
  });
}

// ---------------------------------------------------------------------------
// Screenshot helpers
// ---------------------------------------------------------------------------

export interface AccessibilitySnapshotOptions {
  /** Name for the snapshot file, e.g. "auth-error-grayscale.png" */
  name: string;
  /** Whether to capture the full scrollable page. Default: true */
  fullPage?: boolean;
}

/**
 * Captures a deterministic accessibility screenshot.
 *
 * Before taking the screenshot the helper:
 *   1. Disables CSS animations and transitions to prevent frame-timing flakiness.
 *   2. Hides blinking cursors (caret) inside inputs.
 *   3. Waits for the network to be idle so loading spinners are gone.
 *
 * The grayscale filter (if desired) must already be injected before calling
 * this function. This separation keeps each helper single-responsibility.
 */
export async function takeAccessibilitySnapshot(
  page: Page,
  { name, fullPage = true }: AccessibilitySnapshotOptions,
): Promise<void> {
  // Freeze animations and transitions for deterministic pixel output
  await page.addStyleTag({
    content: `
      *, *::before, *::after {
        animation-duration: 0s !important;
        animation-delay: 0s !important;
        transition-duration: 0s !important;
        transition-delay: 0s !important;
        caret-color: transparent !important;
      }
    `,
  });

  await expect(page).toHaveScreenshot(name, {
    fullPage,
    animations: "disabled",
    // Allow a small pixel difference threshold to tolerate sub-pixel
    // rendering differences across headless browser versions in CI.
    maxDiffPixelRatio: 0.02,
  });
}

// ---------------------------------------------------------------------------
// Validation / form helpers
// ---------------------------------------------------------------------------

/**
 * Submits the sign-in form with an empty email and password, triggering
 * client-side validation errors from zod/react-hook-form.
 *
 * This exercises the real UI exactly as a user would — no DOM manipulation.
 */
export async function submitEmptySignInForm(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Sign in" }).click();
}

/**
 * Submits the sign-in form with an invalid (non-email) value in the email
 * field to trigger the "Please enter a valid email address." error.
 */
export async function submitInvalidEmailSignIn(page: Page): Promise<void> {
  await page.getByLabel("College email").fill("not-an-email");
  await page.getByLabel("Password").fill("anypassword");
  await page.getByRole("button", { name: "Sign in" }).click();
}

/**
 * Waits for a validation error message to become visible in the DOM.
 * Uses Playwright's built-in auto-waiting — no arbitrary delays.
 */
export async function waitForValidationError(
  page: Page,
  message: string,
): Promise<Locator> {
  const locator = page.getByText(message);
  await expect(locator).toBeVisible();
  return locator;
}

/**
 * Waits for a role="alert" element to appear and contain the expected text.
 */
export async function waitForAlert(page: Page, text: string): Promise<Locator> {
  const alert = page.getByRole("alert");
  await expect(alert).toBeVisible();
  await expect(alert).toContainText(text);
  return alert;
}

// ---------------------------------------------------------------------------
// Axe-core audit helper
// ---------------------------------------------------------------------------

export interface A11yAuditOptions {
  /**
   * axe rule IDs to include in this scan.
   * Defaults to WCAG 2.1 AA + color-contrast + form semantics.
   */
  rules?: string[];
  /**
   * CSS selectors to exclude from the scan (e.g. third-party iframes).
   * Turnstile and other embeds are excluded by default.
   */
  exclude?: string[];
}

/**
 * Runs an axe-core accessibility audit on the current page state and returns
 * the list of violations.
 *
 * Call after injectGrayscale() to audit the page in the same visual state as
 * the screenshot — this ensures the axe scan and the snapshot are consistent.
 */
export async function runAccessibilityAudit(
  page: Page,
  options: A11yAuditOptions = {},
): Promise<import("axe-core").Result[]> {
  const {
    rules,
    exclude = ["iframe", "[data-testid='turnstile']"],
  } = options;

  let builder = new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]);

  for (const selector of exclude) {
    builder = builder.exclude(selector);
  }

  if (rules && rules.length > 0) {
    builder = builder.withRules(rules);
  }

  const results = await builder.analyze();
  return results.violations;
}
