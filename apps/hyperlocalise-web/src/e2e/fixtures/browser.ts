/*
 * Copyright (c) 2026 Hyperlocalise Pty Ltd
 *
 * Use of this software is governed by the Business Source License 1.1
 * included in this application's LICENSE file.
 *
 * Change Date: Four years after publication of the applicable version.
 *
 * On the Change Date, in accordance with the Business Source License, use
 * of this software will be governed by the GNU General Public License
 * Version 2.0 or later.
 */
import type { Browser, BrowserContext, Locator, Page } from "playwright";
import { afterAll, afterEach, beforeAll, beforeEach, inject, onTestFailed } from "vite-plus/test";

import {
  selectUpdateAnnouncement,
  UPDATE_ANNOUNCEMENTS,
} from "@/components/app-shell/update-announcer/update-announcements";
import { updateAnnouncerMessages } from "@/components/app-shell/update-announcer/update-announcer.messages";
import type { OrganizationMembershipRole } from "@/lib/database/types";

import { E2E_BASE_URL, organizationDashboardPath } from "../constants";
import {
  addEmulatorMembership,
  captureOnboardingWorkspace,
  cleanupEmulatorIdentities,
  provisionEmulatorIdentity,
  type EmulatorIdentity,
  type PersonName,
} from "../helpers/emulator-identity";
import { setSessionCookie } from "../helpers/session-cookie";
import { uiText } from "../helpers/ui-text";
import {
  createTestDiagnosticsSession,
  isTracingEnabled,
  type TestDiagnosticsSession,
} from "./diagnostics";
import { e2eBrowserType } from "./browser-type";
import { newE2eContext } from "./context";

export { captureOnboardingWorkspace };

const ONBOARDING_PATH = "/auth/onboarding";
const SIGN_IN_PATH = "/auth/sign-in";
const DIALOG_OPEN_ATTEMPTS = 3;
const DIALOG_OPEN_TIMEOUT_MS = 5_000;
const SETTLED_PAGE_TIMEOUT_MS = 15_000;

type E2eBrowserContext = {
  browser: Browser;
  browserContext: BrowserContext;
  page: Page;
  identities: EmulatorIdentity[];
  dismissedAnnouncerUserIds: Set<string>;
  tracingActive: boolean;
  diagnostics: TestDiagnosticsSession | null;
  currentTestFailed: boolean;
};

let sharedContext: E2eBrowserContext | null = null;

function hasActiveUpdateAnnouncement(): boolean {
  return (
    selectUpdateAnnouncement(UPDATE_ANNOUNCEMENTS, {
      now: new Date(),
      isDismissed: () => false,
    }) !== null
  );
}

function getSharedBrowserWsEndpoint(): string | undefined {
  try {
    return inject("e2eBrowserWsEndpoint" as never) as string | undefined;
  } catch {
    return undefined;
  }
}

/**
 * Signs in through the app's sign-in page and the emulator's login form. `organizationId` is the
 * WorkOS organization to sign in to, for a person in more than one.
 */
export async function completeEmulatorLogin(page: Page, email: string, organizationId?: string) {
  await page.goto(new URL(SIGN_IN_PATH, E2E_BASE_URL).toString(), {
    waitUntil: "domcontentloaded",
  });

  await submitEmulatorLogin(page, email, organizationId);
}

/**
 * Signs in on workos-emulate's interactive login page, where AuthKit sends the browser. Like
 * hosted AuthKit, the emulator then asks a person in more than one organization which one to sign
 * in to: `organizationId` answers it.
 */
export async function submitEmulatorLogin(page: Page, email: string, organizationId?: string) {
  await page.locator('input[name="email"]').waitFor({ state: "visible", timeout: 30_000 });
  await page.locator('input[name="email"]').fill(email);
  // Not the account picker's buttons, which also submit the form but carry a name.
  await page.locator('button[type="submit"]:not([name])').click();
  // The click waits for the navigation it starts: the page is now the picker, or past it.
  await page.waitForLoadState("domcontentloaded");
  const organizations = page.locator('button[name="organization_id"]');
  if (!(await organizations.first().isVisible())) {
    return;
  }
  if (!organizationId) {
    throw new Error(`${email} is in more than one organization: say which one to sign in to`);
  }
  await organizations.and(page.locator(`[value="${organizationId}"]`)).click();
}

export function useE2eBrowser() {
  beforeAll(async () => {
    const wsEndpoint = getSharedBrowserWsEndpoint();
    const browser = wsEndpoint
      ? await e2eBrowserType().connect(wsEndpoint)
      : await e2eBrowserType().launch({ headless: true });
    const browserContext = await newE2eContext(browser);
    let tracingActive = false;
    if (isTracingEnabled()) {
      await browserContext.tracing.start({ screenshots: true, snapshots: true });
      tracingActive = true;
    }
    const page = await browserContext.newPage();
    sharedContext = {
      browser,
      browserContext,
      page,
      identities: [],
      dismissedAnnouncerUserIds: new Set(),
      tracingActive,
      diagnostics: null,
      currentTestFailed: false,
    };
  });

  beforeEach(async (ctx) => {
    if (!sharedContext) {
      return;
    }

    const active = sharedContext;
    active.currentTestFailed = false;

    const fileName = ctx.task.file?.name ?? "unknown";
    const testName = ctx.task.name;

    if (active.tracingActive) {
      await active.browserContext.tracing.startChunk({ title: testName }).catch(() => {});
    }

    const session = createTestDiagnosticsSession({
      browserContext: active.browserContext,
      page: active.page,
      fileName,
      testName,
      tracingActive: active.tracingActive,
    });
    active.diagnostics = session;

    onTestFailed(async ({ task }) => {
      active.currentTestFailed = true;
      await session.captureFailure(task.result?.errors);
    });
  });

  afterEach(async (ctx) => {
    if (!sharedContext?.diagnostics) {
      return;
    }

    const session = sharedContext.diagnostics;
    sharedContext.diagnostics = null;
    const failed = sharedContext.currentTestFailed || ctx.task.result?.state === "fail";
    await session.finish(failed, ctx.task.result?.errors);
  });

  afterAll(async () => {
    const context = sharedContext;
    sharedContext = null;

    if (!context) {
      return;
    }

    try {
      await cleanupEmulatorIdentities(context.identities);
    } finally {
      if (context.tracingActive) {
        await context.browserContext.tracing.stop().catch(() => {});
      }
      await context.browserContext.close().catch(() => {});
      await context.browser.close();
    }
  });
}

export function getE2ePage() {
  if (!sharedContext) {
    throw new Error("E2E browser is not initialized");
  }

  return sharedContext.page;
}

/** Has the suite delete this identity's person and workspace at the end. */
export function trackIdentity(identity: EmulatorIdentity) {
  if (!sharedContext) {
    return;
  }

  sharedContext.identities.push(identity);
}

export async function loginForOnboarding(page: Page) {
  const identity = await provisionEmulatorIdentity({ mode: "onboarding" });
  trackIdentity(identity);

  await completeEmulatorLogin(page, identity.email);
  await page.waitForURL((url) => url.pathname.includes("/auth/onboarding"), {
    timeout: 30_000,
  });
  await page.goto(new URL(ONBOARDING_PATH, E2E_BASE_URL).toString(), {
    waitUntil: "domcontentloaded",
  });

  return identity;
}

export async function loginAsAdmin(page: Page, options: { via?: LoginMethod } = {}) {
  return loginWithRole(page, "admin", options);
}

export async function loginWithRole(
  page: Page,
  role: OrganizationMembershipRole,
  options: { via?: LoginMethod } = {},
) {
  const identity = await provisionWorkspaceIdentity(role);
  return loginAsIdentity(page, identity, options);
}

/** Provisions a user with its own workspace without signing in; cleaned up with the suite. */
export async function provisionWorkspaceIdentity(
  role: OrganizationMembershipRole = "admin",
  options: { emailDomain?: string } = {},
) {
  const identity = await provisionEmulatorIdentity({ mode: "admin", role, ...options });
  trackIdentity(identity);
  return identity;
}

/** Provisions a person with no workspace, without signing in; cleaned up with the suite. */
export async function provisionPerson() {
  const identity = await provisionEmulatorIdentity({ mode: "onboarding" });
  trackIdentity(identity);
  return identity;
}

/**
 * Provisions another member of this identity's workspace without signing in; cleaned up with the
 * suite. The member is in no team yet. Without a name, the app shows their email address until they
 * sign in, and then the same name as every other member added this way.
 */
export async function provisionWorkspaceMember(
  organization: EmulatorIdentity,
  role: OrganizationMembershipRole,
  name?: PersonName,
) {
  const member = await provisionEmulatorIdentity({ mode: "onboarding", name });
  trackIdentity(member);
  member.workosMembershipId = await addEmulatorMembership({ user: member, organization, role });
  member.workosOrganizationId = organization.workosOrganizationId;
  member.organizationName = organization.organizationName;
  member.organizationSlug = organization.organizationSlug;
  return member;
}

/**
 * How `loginAsIdentity` signs in. `cookie` puts an AuthKit session from the emulator's password
 * grant in the browser, which skips the login form and its redirects. `form` drives the
 * emulator's login page, as a person does. `E2E_LOGIN=form` makes every flow use the form.
 */
export type LoginMethod = "cookie" | "form";

function defaultLoginMethod(): LoginMethod {
  return process.env.E2E_LOGIN === "form" ? "form" : "cookie";
}

/** Signs in as an already provisioned identity and opens its workspace dashboard. */
export async function loginAsIdentity(
  page: Page,
  identity: EmulatorIdentity,
  options: { via?: LoginMethod } = {},
) {
  const dashboardPath = organizationDashboardPath(identity.organizationSlug);
  const via = options.via ?? defaultLoginMethod();

  if (via === "cookie") {
    await setSessionCookie(page.context(), identity);
    // "load", not "domcontentloaded": the scripts must have run before a test clicks, or a menu
    // trigger has no handler yet. The login form's redirects used to give the page that time.
    await page.goto(new URL(dashboardPath, E2E_BASE_URL).toString(), { waitUntil: "load" });
  } else {
    await completeEmulatorLogin(page, identity.email, identity.workosOrganizationId || undefined);
    await page.waitForURL(
      (url) =>
        url.pathname.includes(`/org/${identity.organizationSlug}/`) ||
        url.pathname.endsWith("/dashboard") ||
        url.pathname.includes("/dashboard"),
      { timeout: 30_000 },
    );
  }

  if (!page.url().includes(`/org/${identity.organizationSlug}/`)) {
    await page.goto(new URL(dashboardPath, E2E_BASE_URL).toString(), {
      waitUntil: "domcontentloaded",
    });
  }

  const shared = sharedContext?.browserContext === page.context() ? sharedContext : null;
  const alreadyDismissed = shared?.dismissedAnnouncerUserIds.has(identity.workosUserId);
  if (!alreadyDismissed) {
    await dismissUpdateAnnouncer(page);
    shared?.dismissedAnnouncerUserIds.add(identity.workosUserId);
  }

  return identity;
}

/** Opens an app path and waits for the page with this test ID, such as `page-glossaries`. */
export async function openPage(page: Page, path: string, testId: string) {
  await page.goto(new URL(path, E2E_BASE_URL).toString(), {
    waitUntil: "domcontentloaded",
    timeout: 60_000,
  });
  // While a page streams in, a hidden copy of it can be there for a moment.
  await page
    .getByTestId(testId)
    .filter({ visible: true })
    .waitFor({ state: "visible", timeout: 30_000 });
}

/**
 * Waits for client queries to finish so an absence check does not pass before the
 * data that would render the element has loaded.
 */
export async function waitForSettledPage(page: Page) {
  try {
    await page.waitForLoadState("networkidle", { timeout: SETTLED_PAGE_TIMEOUT_MS });
  } catch {
    // Long-polling pages never go idle; the page wait already proved the page rendered.
  }
}

/**
 * Clicks a dialog trigger until the dialog opens. The trigger renders before the page
 * hydrates, and a click that lands before hydration does nothing.
 */
export async function openDialog(page: Page, trigger: Locator, dialogName: string) {
  // A question is an `alertdialog`.
  const dialog = page
    .getByRole("dialog", { name: dialogName })
    .or(page.getByRole("alertdialog", { name: dialogName }));
  for (let attempt = 0; attempt < DIALOG_OPEN_ATTEMPTS; attempt += 1) {
    await dismissUpdateAnnouncer(page, 0);
    await trigger.click();
    try {
      await dialog.waitFor({ state: "visible", timeout: DIALOG_OPEN_TIMEOUT_MS });
      return dialog;
    } catch {
      // Retry below.
    }
  }

  await dialog.waitFor({ state: "visible", timeout: DIALOG_OPEN_TIMEOUT_MS });
  return dialog;
}

export async function dismissUpdateAnnouncer(page: Page, timeout = 5_000) {
  if (!hasActiveUpdateAnnouncement()) {
    return;
  }

  const dismiss = page.getByRole("button", { name: uiText(updateAnnouncerMessages.notNow) });
  try {
    if (timeout <= 0) {
      if (!(await dismiss.isVisible())) {
        return;
      }
    } else {
      await dismiss.waitFor({ state: "visible", timeout });
    }
    await dismiss.click();
    await dismiss.waitFor({ state: "hidden", timeout: 5_000 });
  } catch {
    // The product update card is optional and may already be dismissed.
  }
}
