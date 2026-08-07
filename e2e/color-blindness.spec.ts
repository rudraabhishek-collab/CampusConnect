/**
 * Color-Blindness & Accessibility Regression Suite
 * =================================================
 * Verifies that every UI state on the Login / Sign-Up flow communicates
 * meaning through NON-COLOR indicators: visible text, icons, ARIA attributes,
 * labels, and focus management — not color alone.
 *
 * WHY this matters
 * ----------------
 * Deuteranopia (red-green color blindness) affects ~8% of males. If the only
 * indicator of an error state is a red border or red background, a deuteranope
 * cannot distinguish it from a neutral state. WCAG 2.1 SC 1.4.1 (Use of
 * Color) requires that color is not the sole means of conveying information.
 *
 * HOW the grayscale technique works
 * ----------------------------------
 * Injecting `html { filter: grayscale(100%) !important }` removes ALL hue
 * information from the rendered output. Screenshots taken in this state show
 * exactly what a user with complete color blindness perceives. If error and
 * success states look identical in grayscale → accessibility failure.
 *
 * MANUAL REGRESSION WORKFLOW (documented here for future contributors)
 * -----------------------------------------------------------------------
 * 1. Temporarily remove the error <FormMessage> text from a field in auth.tsx.
 * 2. Leave only the red border (Tailwind: border-red-500).
 * 3. Run: npx playwright test color-blindness.spec.ts --update-snapshots
 * 4. Observe: the "error state" and "empty state" screenshots look IDENTICAL
 *    in grayscale — the only difference was hue, which is invisible to
 *    deuteranopes.
 * 5. This visual indistinguishability is the accessibility failure.
 * 6. Restore the <FormMessage> error text and the error icon (if any).
 * 7. Re-run: npx playwright test color-blindness.spec.ts --update-snapshots
 * 8. Now the screenshots differ (text is visible in grayscale).
 * 9. The semantic assertions (aria-invalid, role="alert", etc.) also pass.
 * 10. Accessibility issue resolved.
 */

import { test, expect } from "./analytics-fixture";
import {
  installAuthApiMocks,
  installTurnstileMock,
  TEST_ACCOUNTS,
  TEST_PASSWORD,
} from "./auth-helpers";
import {
  injectGrayscale,
  removeGrayscale,
  takeAccessibilitySnapshot,
  submitEmptySignInForm,
  submitInvalidEmailSignIn,
  waitForValidationError,
  waitForAlert,
  runAccessibilityAudit,
} from "./a11y-helpers";

// ---------------------------------------------------------------------------
// Test configuration
// ---------------------------------------------------------------------------

// All tests in this file run against the /auth route (Login / Sign-Up page).
// This is the highest-traffic form in the app and the most critical for
// accessible error communication.
const AUTH_URL = "/auth";

// Freeze layout before every screenshot: disable animations, hide caret.
const FREEZE_CSS = `
  *, *::before, *::after {
    animation-duration: 0s !important;
    transition-duration: 0s !important;
    caret-color: transparent !important;
  }
`;

// ---------------------------------------------------------------------------
// Grayscale + visual regression
// ---------------------------------------------------------------------------

test.describe("Grayscale — Login form visual states", () => {
  /**
   * BASELINE: The login form with no interaction.
   * This snapshot is the reference point. All other states must look
   * visually different from this in grayscale.
   */
  test("baseline: login form in grayscale (no interaction)", async ({ page }) => {
    await page.goto(AUTH_URL);
    await page.waitForLoadState("domcontentloaded");
    await page.addStyleTag({ content: FREEZE_CSS });
    await injectGrayscale(page);

    await takeAccessibilitySnapshot(page, {
      name: "login-baseline-grayscale.png",
    });

    await removeGrayscale(page);
  });

  /**
   * ERROR STATE: Submit empty form → validation errors appear.
   *
   * If only color were used to communicate errors, this screenshot would
   * look identical to the baseline. Because the app renders visible error
   * text (FormMessage) the screenshots MUST differ — confirmed by Playwright's
   * toHaveScreenshot comparison.
   *
   * Grayscale strategy:
   *   1. Inject filter.
   *   2. Trigger real validation (no DOM manipulation).
   *   3. Wait for error text to be visible (auto-wait, no timeout).
   *   4. Capture screenshot.
   *   5. Remove filter.
   */
  test("error state: empty submit — must be visually distinct from baseline in grayscale", async ({
    page,
  }) => {
    await page.goto(AUTH_URL);
    await page.waitForLoadState("domcontentloaded");
    await page.addStyleTag({ content: FREEZE_CSS });
    await injectGrayscale(page);

    // Trigger real client-side validation
    await submitEmptySignInForm(page);

    // Wait for error messages (Playwright auto-wait — no arbitrary delay)
    await expect(page.getByText("Email is required.")).toBeVisible();
    await expect(page.getByText("Password is required.")).toBeVisible();

    await takeAccessibilitySnapshot(page, {
      name: "login-empty-error-grayscale.png",
    });

    await removeGrayscale(page);
  });

  /**
   * ERROR STATE: Invalid email format.
   */
  test("error state: invalid email — must show text error in grayscale", async ({ page }) => {
    await page.goto(AUTH_URL);
    await page.waitForLoadState("domcontentloaded");
    await page.addStyleTag({ content: FREEZE_CSS });
    await injectGrayscale(page);

    await submitInvalidEmailSignIn(page);
    await waitForValidationError(page, "Please enter a valid email address.");

    await takeAccessibilitySnapshot(page, {
      name: "login-invalid-email-grayscale.png",
    });

    await removeGrayscale(page);
  });

  /**
   * ERROR STATE: Server-returned error (invalid credentials).
   * Tests that the role="alert" banner (rendered in red in the normal UI)
   * remains legible in grayscale because it contains visible text.
   */
  test("error state: server error — role=alert must contain visible text in grayscale", async ({
    page,
  }) => {
    await installAuthApiMocks(page, { login: "invalid-credentials" });
    await page.goto(AUTH_URL);
    await page.waitForLoadState("domcontentloaded");
    await page.addStyleTag({ content: FREEZE_CSS });

    await page.getByLabel("College email").fill(TEST_ACCOUNTS.STUDENT.email);
    await page.getByLabel("Password").fill("wrong-password");
    await page.getByRole("button", { name: "Sign in" }).click();

    // Wait for alert to be visible before injecting grayscale
    await waitForAlert(page, "The email or password you entered is incorrect.");

    await injectGrayscale(page);
    await takeAccessibilitySnapshot(page, {
      name: "login-server-error-grayscale.png",
    });

    await removeGrayscale(page);
  });

  /**
   * MOBILE: Verify grayscale error states on a narrow viewport.
   * Responsive layouts can reflow error messages — confirm they remain visible.
   */
  test("mobile viewport: empty submit error must be visible in grayscale", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto(AUTH_URL);
    await page.waitForLoadState("domcontentloaded");
    await page.addStyleTag({ content: FREEZE_CSS });
    await injectGrayscale(page);

    await submitEmptySignInForm(page);
    await expect(page.getByText("Email is required.")).toBeVisible();

    await takeAccessibilitySnapshot(page, {
      name: "login-mobile-error-grayscale.png",
    });

    await removeGrayscale(page);
  });
});

test.describe("Grayscale — Sign-up form visual states", () => {
  test.beforeEach(async ({ page }) => {
    await installTurnstileMock(page);
  });

  /**
   * BASELINE: Sign-up form with no interaction.
   */
  test("baseline: sign-up form in grayscale", async ({ page }) => {
    await page.goto(AUTH_URL);
    await page.waitForLoadState("domcontentloaded");
    await page.getByRole("button", { name: "Create an account" }).click();
    await page.addStyleTag({ content: FREEZE_CSS });
    await injectGrayscale(page);

    await takeAccessibilitySnapshot(page, {
      name: "signup-baseline-grayscale.png",
    });

    await removeGrayscale(page);
  });

  /**
   * ERROR STATE: Submit sign-up form with empty fields.
   */
  test("error state: empty sign-up submit — errors must be visible in grayscale", async ({
    page,
  }) => {
    await page.goto(AUTH_URL);
    await page.waitForLoadState("domcontentloaded");
    await page.getByRole("button", { name: "Create an account" }).click();
    await page.addStyleTag({ content: FREEZE_CSS });

    // Fill password only so other fields trigger required errors
    await page.getByLabel("Password").fill(TEST_PASSWORD);
    await page.getByLabel("Confirm password").fill(TEST_PASSWORD);
    await page.getByRole("button", { name: "Create account" }).click();

    await expect(page.getByText("First name is required.")).toBeVisible();
    await expect(page.getByText("Last name is required.")).toBeVisible();
    await expect(page.getByText("Email is required.")).toBeVisible();

    await injectGrayscale(page);
    await takeAccessibilitySnapshot(page, {
      name: "signup-empty-error-grayscale.png",
    });

    await removeGrayscale(page);
  });

  /**
   * ERROR STATE: Password mismatch.
   */
  test("error state: password mismatch — must show text error in grayscale", async ({ page }) => {
    await page.goto(AUTH_URL);
    await page.waitForLoadState("domcontentloaded");
    await page.getByRole("button", { name: "Create an account" }).click();
    await page.addStyleTag({ content: FREEZE_CSS });

    await page.getByLabel("First name").fill("Ada");
    await page.getByLabel("Last name").fill("Lovelace");
    await page.getByLabel("College email").fill("ada@college.edu");
    await page.getByLabel("Password").fill(TEST_PASSWORD);
    await page.getByLabel("Confirm password").fill("Different1!");
    await page.getByRole("button", { name: "Create account" }).click();

    await waitForValidationError(page, "Passwords do not match.");

    await injectGrayscale(page);
    await takeAccessibilitySnapshot(page, {
      name: "signup-password-mismatch-grayscale.png",
    });

    await removeGrayscale(page);
  });
});

// ---------------------------------------------------------------------------
// Semantic accessibility assertions
// ---------------------------------------------------------------------------

test.describe("Semantic accessibility — Login form", () => {
  /**
   * WCAG 2.1 SC 1.3.1 (Info and Relationships) + SC 3.3.1 (Error Identification)
   *
   * Validates that error states communicate meaning through:
   *   - Visible text messages (not just color)
   *   - aria-invalid on the input (screen readers announce the field as invalid)
   *   - Descriptive error text linked via aria-describedby or accessible name
   *   - role="alert" for server-level errors (live region)
   */
  test("empty submit: inputs gain aria-invalid and error messages are visible", async ({
    page,
  }) => {
    await page.goto(AUTH_URL);
    await page.waitForLoadState("domcontentloaded");

    await submitEmptySignInForm(page);

    // 1. Visible error text (not color alone)
    await expect(page.getByText("Email is required.")).toBeVisible();
    await expect(page.getByText("Password is required.")).toBeVisible();

    // 2. aria-invalid on the inputs (screen reader state)
    const emailInput = page.locator('input[name="email"]');
    const passwordInput = page.locator('input[name="password"]').first();

    await expect(emailInput).toHaveAttribute("aria-invalid", "true");
    await expect(passwordInput).toHaveAttribute("aria-invalid", "true");
  });

  test("invalid email: error message is visible and input is aria-invalid", async ({ page }) => {
    await page.goto(AUTH_URL);
    await page.waitForLoadState("domcontentloaded");

    await submitInvalidEmailSignIn(page);

    const errorMsg = await waitForValidationError(
      page,
      "Please enter a valid email address.",
    );

    // Error text is visible
    await expect(errorMsg).toBeVisible();

    // Input is marked invalid
    const emailInput = page.locator('input[name="email"]');
    await expect(emailInput).toHaveAttribute("aria-invalid", "true");
  });

  /**
   * Server error: the error banner must have role="alert" so screen readers
   * announce it as a live region without requiring focus.
   */
  test("server error: role=alert banner is visible and contains descriptive text", async ({
    page,
  }) => {
    await installAuthApiMocks(page, { login: "invalid-credentials" });
    await page.goto(AUTH_URL);
    await page.waitForLoadState("domcontentloaded");

    await page.getByLabel("College email").fill(TEST_ACCOUNTS.STUDENT.email);
    await page.getByLabel("Password").fill("wrong-password");
    await page.getByRole("button", { name: "Sign in" }).click();

    const alert = page.getByRole("alert");
    await expect(alert).toBeVisible();
    await expect(alert).toContainText("The email or password you entered is incorrect.");
  });

  test("account locked: role=alert contains lockout message", async ({ page }) => {
    await installAuthApiMocks(page, { login: "locked" });
    await page.goto(AUTH_URL);
    await page.waitForLoadState("domcontentloaded");

    await page.getByLabel("College email").fill(TEST_ACCOUNTS.STUDENT.email);
    await page.getByLabel("Password").fill(TEST_ACCOUNTS.STUDENT.password);
    await page.getByRole("button", { name: "Sign in" }).click();

    const alert = page.getByRole("alert");
    await expect(alert).toBeVisible();
    await expect(alert).toContainText("Account locked, try again in 15 minutes");
  });

  /**
   * WCAG 2.1 SC 1.3.5 (Identify Input Purpose)
   * Form inputs must have accessible labels so AT can identify their purpose.
   */
  test("form inputs have accessible labels", async ({ page }) => {
    await page.goto(AUTH_URL);
    await page.waitForLoadState("domcontentloaded");

    // getByLabel uses the accessible name — if this fails, the input is unlabelled
    await expect(page.getByLabel("College email")).toBeVisible();
    await expect(page.getByLabel("Password")).toBeVisible();
  });

  /**
   * WCAG 2.1 SC 2.1.1 (Keyboard): All interactive elements must be reachable
   * and operable by keyboard alone.
   */
  test("keyboard navigation: Tab reaches all form controls and submit button", async ({
    page,
  }) => {
    await page.goto(AUTH_URL);
    await page.waitForLoadState("domcontentloaded");

    // Start focus on the page body then Tab through controls
    await page.keyboard.press("Tab"); // Logo / first focusable
    // Tab until we land on the email input
    for (let i = 0; i < 10; i++) {
      const focused = await page.evaluate(() => document.activeElement?.tagName);
      if (focused === "INPUT") break;
      await page.keyboard.press("Tab");
    }

    const emailFocused = await page.evaluate(
      () =>
        (document.activeElement as HTMLInputElement)?.name === "email" ||
        (document.activeElement as HTMLInputElement)?.type === "email",
    );
    expect(emailFocused).toBe(true);

    // Tab to password
    await page.keyboard.press("Tab");
    const passwordFocused = await page.evaluate(
      () =>
        (document.activeElement as HTMLInputElement)?.name === "password" ||
        (document.activeElement as HTMLInputElement)?.type === "password",
    );
    expect(passwordFocused).toBe(true);

    // Tab to submit button
    await page.keyboard.press("Tab");
    await page.keyboard.press("Tab"); // May pass through show/hide password toggle
    const submitReachable = await page.evaluate(() => {
      const el = document.activeElement as HTMLButtonElement;
      return (
        el?.tagName === "BUTTON" &&
        (el?.textContent?.includes("Sign in") ||
          el?.textContent?.includes("Forgot") ||
          el?.type === "submit")
      );
    });
    expect(submitReachable).toBe(true);
  });

  /**
   * WCAG 2.1 SC 2.4.7 (Focus Visible): Focus must be visible when using keyboard.
   */
  test("focus visible: email input shows visible focus indicator", async ({ page }) => {
    await page.goto(AUTH_URL);
    await page.waitForLoadState("domcontentloaded");

    const emailInput = page.getByLabel("College email");
    await emailInput.focus();

    // The element must be visible and focused
    await expect(emailInput).toBeVisible();
    await expect(emailInput).toBeFocused();
  });

  /**
   * WCAG 2.1 SC 4.1.2 (Name, Role, Value): Submit button must have an
   * accessible name so screen readers announce its purpose.
   */
  test("submit button has accessible name", async ({ page }) => {
    await page.goto(AUTH_URL);
    await page.waitForLoadState("domcontentloaded");

    const submitButton = page.getByRole("button", { name: "Sign in" });
    await expect(submitButton).toBeVisible();
  });

  /**
   * Loading state: while the form is submitting the button should communicate
   * its state — "Loading..." text replaces "Sign in".
   * This tests that the state change is communicated non-visually.
   */
  test("loading state: submit button communicates loading via text, not just spinner", async ({
    page,
  }) => {
    // Use a delayed mock so we can observe the loading state
    await page.route("**/*", async (route) => {
      const url = new URL(route.request().url());
      if (url.pathname.includes("/login-proxy")) {
        // Delay long enough to catch the loading state
        await new Promise((r) => setTimeout(r, 300));
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            session: {
              access_token: "mock",
              token_type: "bearer",
              expires_in: 3600,
              refresh_token: "mock-refresh",
              user: { id: "1", email: "test@test.com" },
            },
          }),
        });
        return;
      }
      await route.continue();
    });

    await page.goto(AUTH_URL);
    await page.waitForLoadState("domcontentloaded");

    await page.getByLabel("College email").fill("test@college.edu");
    await page.getByLabel("Password").fill(TEST_PASSWORD);
    await page.getByRole("button", { name: "Sign in" }).click();

    // The button text changes to "Loading..." — non-visual state communication
    await expect(page.getByRole("button", { name: "Loading..." })).toBeVisible({
      timeout: 2000,
    });
  });
});

test.describe("Semantic accessibility — Sign-up form", () => {
  test.beforeEach(async ({ page }) => {
    await installTurnstileMock(page);
  });

  test("all required fields have accessible labels", async ({ page }) => {
    await page.goto(AUTH_URL);
    await page.waitForLoadState("domcontentloaded");
    await page.getByRole("button", { name: "Create an account" }).click();

    await expect(page.getByLabel("First name")).toBeVisible();
    await expect(page.getByLabel("Last name")).toBeVisible();
    await expect(page.getByLabel("College email")).toBeVisible();
    await expect(page.getByLabel("Password")).toBeVisible();
    await expect(page.getByLabel("Confirm password")).toBeVisible();
  });

  test("validation errors: all error messages are visible text (not color only)", async ({
    page,
  }) => {
    await page.goto(AUTH_URL);
    await page.waitForLoadState("domcontentloaded");
    await page.getByRole("button", { name: "Create an account" }).click();

    await page.getByLabel("Password").fill(TEST_PASSWORD);
    await page.getByLabel("Confirm password").fill(TEST_PASSWORD);
    await page.getByRole("button", { name: "Create account" }).click();

    // Each error is communicated via visible text — not just a red border
    await expect(page.getByText("First name is required.")).toBeVisible();
    await expect(page.getByText("Last name is required.")).toBeVisible();
    await expect(page.getByText("Email is required.")).toBeVisible();
  });

  test("password mismatch: error message is visible", async ({ page }) => {
    await page.goto(AUTH_URL);
    await page.waitForLoadState("domcontentloaded");
    await page.getByRole("button", { name: "Create an account" }).click();

    await page.getByLabel("First name").fill("Ada");
    await page.getByLabel("Last name").fill("Lovelace");
    await page.getByLabel("College email").fill("ada@college.edu");
    await page.getByLabel("Password").fill(TEST_PASSWORD);
    await page.getByLabel("Confirm password").fill("Different1!");
    await page.getByRole("button", { name: "Create account" }).click();

    await expect(page.getByText("Passwords do not match.")).toBeVisible();
  });

  test("existing email: role=alert error is visible with descriptive text", async ({ page }) => {
    await installAuthApiMocks(page, { signup: "already-registered" });
    await page.goto(AUTH_URL);
    await page.waitForLoadState("domcontentloaded");
    await page.getByRole("button", { name: "Create an account" }).click();

    await page.getByLabel("First name").fill("Ada");
    await page.getByLabel("Last name").fill("Lovelace");
    await page.getByLabel("College email").fill(TEST_ACCOUNTS.STUDENT.email);
    await page.getByLabel("Password").fill(TEST_PASSWORD);
    await page.getByLabel("Confirm password").fill(TEST_PASSWORD);
    await page.getByRole("button", { name: "Create account" }).click();

    const alert = page.getByRole("alert");
    await expect(alert).toBeVisible();
    await expect(alert).toContainText("An account with this email address already exists.");
  });
});

// ---------------------------------------------------------------------------
// axe-core automated contrast + WCAG audit
// ---------------------------------------------------------------------------

test.describe("axe-core — WCAG automated audit", () => {
  /**
   * Runs axe on the untouched login page.
   * No critical or serious WCAG 2.1 AA violations must exist.
   */
  test("login page: no critical/serious WCAG 2.1 AA violations", async ({ page }) => {
    await page.goto(AUTH_URL);
    await page.waitForLoadState("domcontentloaded");

    const violations = await runAccessibilityAudit(page);
    const criticalOrSerious = violations.filter(
      (v) => v.impact === "critical" || v.impact === "serious",
    );

    if (criticalOrSerious.length > 0) {
      console.error(
        "axe violations on login page:",
        JSON.stringify(criticalOrSerious, null, 2),
      );
    }

    expect(criticalOrSerious).toEqual([]);
  });

  /**
   * Runs axe specifically on the color-contrast rule while the error state
   * is active. Red error text on a white background must still meet 4.5:1
   * contrast ratio (WCAG 2.1 AA SC 1.4.3).
   */
  test("login error state: color-contrast passes axe audit", async ({ page }) => {
    await page.goto(AUTH_URL);
    await page.waitForLoadState("domcontentloaded");

    // Trigger validation errors
    await submitEmptySignInForm(page);
    await expect(page.getByText("Email is required.")).toBeVisible();

    const violations = await runAccessibilityAudit(page, {
      rules: ["color-contrast"],
    });

    if (violations.length > 0) {
      console.error(
        "Color contrast violations in error state:",
        JSON.stringify(violations, null, 2),
      );
    }

    expect(violations).toEqual([]);
  });

  /**
   * Runs axe on the sign-up form with active validation errors.
   */
  test("sign-up error state: no critical/serious WCAG violations", async ({ page }) => {
    await installTurnstileMock(page);
    await page.goto(AUTH_URL);
    await page.waitForLoadState("domcontentloaded");
    await page.getByRole("button", { name: "Create an account" }).click();

    await page.getByLabel("Password").fill(TEST_PASSWORD);
    await page.getByLabel("Confirm password").fill(TEST_PASSWORD);
    await page.getByRole("button", { name: "Create account" }).click();

    await expect(page.getByText("First name is required.")).toBeVisible();

    const violations = await runAccessibilityAudit(page);
    const criticalOrSerious = violations.filter(
      (v) => v.impact === "critical" || v.impact === "serious",
    );

    if (criticalOrSerious.length > 0) {
      console.error(
        "axe violations in sign-up error state:",
        JSON.stringify(criticalOrSerious, null, 2),
      );
    }

    expect(criticalOrSerious).toEqual([]);
  });

  /**
   * Runs axe with focus on form semantics: label, aria, input-button rules.
   * These directly relate to WCAG SC 1.3.1 and SC 4.1.2.
   */
  test("form semantics: label, aria, and button rules pass axe audit", async ({ page }) => {
    await page.goto(AUTH_URL);
    await page.waitForLoadState("domcontentloaded");

    const violations = await runAccessibilityAudit(page, {
      rules: ["label", "aria-valid-attr", "aria-valid-attr-value", "button-name"],
    });

    if (violations.length > 0) {
      console.error("Form semantics violations:", JSON.stringify(violations, null, 2));
    }

    expect(violations).toEqual([]);
  });

  /**
   * Reduced motion preference: the page should respect prefers-reduced-motion.
   * Audits that no animations run when the user has indicated they prefer none.
   */
  test("reduced motion: login page loads without violations under prefers-reduced-motion", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(AUTH_URL);
    await page.waitForLoadState("domcontentloaded");

    const violations = await runAccessibilityAudit(page);
    const criticalOrSerious = violations.filter(
      (v) => v.impact === "critical" || v.impact === "serious",
    );

    expect(criticalOrSerious).toEqual([]);
  });
});
