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
import { eq } from "drizzle-orm";
import type { Locator, Page, Route } from "playwright";
import type { MessageDescriptor } from "react-intl";
import { describe, expect, it, vi } from "vite-plus/test";

import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { overviewPageMessages } from "@/packages/workspace/viewing-overview/overview-page.messages";
import { jobActivityViewMessages } from "@/packages/jobs/following-jobs/job-activity-view.messages";
import { jobDueDateInputMessages } from "@/packages/jobs/editing-jobs/job-due-date-input.messages";
import { accountProfileFormMessages } from "@/packages/workspace/setting-preferences/account-details.messages";
import { preferencesFormMessages } from "@/packages/workspace/setting-preferences/app-preferences-form.messages";
import { navUserMessages } from "@/components/app-shell/nav-user.messages";
import { CONTENT_EDITOR_WORKSPACE_ID } from "@/components/content-editor/workspace/content-editor-workspace-dom";
import { localeDialogMessages } from "@/components/locale-toggle/locale-dialog.messages";
import { reportsFiltersMessages } from "@/packages/reports/filtering-reports/reports-filters.messages";
import { themeToggleMessages } from "@/components/theme-toggle/theme-toggle.messages";
import { loadErrorMessages } from "@/components/ui/load-error.messages";
import { userPreferencesProviderMessages } from "@/components/user-preferences/user-preferences-provider.messages";
import { formatAutomationTimeZoneLabel } from "@/lib/agents/automation-time-zones";
import type { AppLocale } from "@/lib/app-i18n/locales";
import { db, schema } from "@/lib/database/client";
import { updateJobs } from "@/lib/job-change-events/job-writes";

import { waitForDone } from "../helpers/done-mark";
import { organizationPath } from "../constants";
import {
  getE2ePage,
  loginAsAdmin,
  loginAsIdentity,
  openDialog,
  openPage,
  provisionWorkspaceMember,
  useE2eBrowser,
  waitForSettledPage,
} from "../fixtures/browser";
import { openSecondBrowser } from "../helpers/access-fixture";
import { openActivityLog, seedActivityEntries } from "../helpers/activity-log-fixture";
import {
  openContentEditor,
  provisionEditorFixture,
  SAVED,
  seedStringsTask,
} from "../helpers/content-editor-fixture";
import { activityRow, openJobPage, readJob } from "../helpers/job-page-fixture";
import { localIds, seedGlossary } from "../helpers/library-fixture";
import { memberRow, openMembersPage } from "../helpers/members";
import {
  choosePreference,
  chooseTimeZone,
  openPreferences,
  preferenceSelect,
  readPreferences,
  timeZoneField,
  waitForPreferences,
  waitForPreferencesForm,
} from "../helpers/preferences-fixture";
import { openReport, startReporting, utcDay } from "../helpers/reporting-fixture";
import { uiPattern, uiText } from "../helpers/ui-text";
import { expectFailure } from "../helpers/failure-notice";

const TEST_TIMEOUT_MS = 240_000;
const UI_TIMEOUT_MS = 30_000;
const PAGE_TIMEOUT_MS = 60_000;
const SPANISH = "es-ES" satisfies AppLocale;
/** Eleven hours behind UTC all year, so a morning in UTC is still the day before there. */
const PAGO_PAGO = "Pacific/Pago_Pago";

async function signInAdmin() {
  const page = getE2ePage();
  await page.context().clearCookies();
  const identity = await loginAsAdmin(page);
  const ids = await localIds(identity);
  // The first page saves the settings a person starts with. A choice made before that would race.
  await waitForPreferences(ids.userId, { locale: "en" });
  return { page, identity, slug: identity.organizationSlug, ...ids };
}

/** The request that saves a person's appearance settings. */
const isPreferencesSave = (url: URL) => url.pathname === "/v1/me/preferences";

/** Waits until the page is, or is not, in dark colors. */
async function expectDark(page: Page, dark: boolean) {
  await expect
    .poll(() => page.evaluate(() => document.documentElement.classList.contains("dark")), {
      timeout: UI_TIMEOUT_MS,
    })
    .toBe(dark);
}

/** Waits for a page in this language: its address, its `lang` and its title. */
async function expectOverviewIn(page: Page, locale: AppLocale) {
  await page.waitForURL((url) => url.pathname.startsWith(`/${locale}/org/`), {
    timeout: PAGE_TIMEOUT_MS,
  });
  await page
    .getByTestId("page-dashboard")
    .getByRole("heading", {
      name: uiText(overviewPageMessages.pageTitle, undefined, locale),
      exact: true,
    })
    .waitFor({ state: "visible", timeout: PAGE_TIMEOUT_MS });
  expect(await page.locator("html").getAttribute("lang")).toBe(locale);
}

/** Changes a name on the Account page, which must be open, and waits until it is saved. */
async function editName(page: Page, field: "firstName" | "lastName", value: string) {
  const label = uiText(accountProfileFormMessages[field]);
  const edit = page.getByRole("button", {
    name: uiText(accountProfileFormMessages.editField, { label }),
    exact: true,
  });
  await edit.click();
  await page.getByRole("textbox", { name: label, exact: true }).fill(value);
  await page
    .getByRole("button", { name: uiText(accountProfileFormMessages.save), exact: true })
    .click();
  await edit.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
}

/** The text of a time or date, with the narrow spaces that some versions of ICU put in it. */
function plainSpaces(text: string | null) {
  return text?.replace(/\s+/g, " ").trim();
}

/** What the tooltip of a time says. */
async function tooltipOf(page: Page, time: Locator) {
  // Moving away first opens the tooltip again when this is polled.
  await page.mouse.move(0, 0);
  await time.hover();
  return plainSpaces(await page.getByRole("tooltip").last().textContent());
}

describe("personal preferences", () => {
  useE2eBrowser();

  // @journey home.language
  it(
    "keeps the interface language after a reload, and after signing out and in again",
    async () => {
      const { page, identity, slug, userId } = await signInAdmin();

      await openPreferences(page, slug);
      const dialog = await openDialog(
        page,
        page.getByRole("button", {
          name: uiText(preferencesFormMessages.languageTitle),
        }),
        uiText(localeDialogMessages.title),
      );
      await dialog.locator(`button[lang="${SPANISH}"]`).click();

      // The app reloads the page in the language, and stays in it.
      const preferencesPath = `/${SPANISH}/org/${slug}/settings/preferences`;
      await page.waitForURL((url) => url.pathname === preferencesPath, {
        timeout: PAGE_TIMEOUT_MS,
      });
      await waitForPreferencesForm(page, SPANISH);
      await waitForPreferences(userId, { locale: SPANISH });
      await page.reload({ waitUntil: "domcontentloaded" });
      await waitForPreferencesForm(page, SPANISH);
      expect(await page.locator("html").getAttribute("lang")).toBe(SPANISH);

      await page
        .getByRole("button", { name: uiPattern(navUserMessages.openAccountMenu, {}, SPANISH) })
        .click();
      await page
        .getByRole("menuitem", { name: uiText(navUserMessages.logOut, undefined, SPANISH) })
        .click();
      await page.waitForURL(
        (url) => !url.pathname.includes("/org/") && !url.pathname.includes("/auth/sign-out"),
        { timeout: PAGE_TIMEOUT_MS },
      );

      // On a browser that never saw the language: it comes from the account, not from a cookie.
      await page.context().clearCookies();
      await loginAsIdentity(page, identity, { via: "form" });
      await expectOverviewIn(page, SPANISH);
      expect(await readPreferences(userId)).toMatchObject({ locale: SPANISH });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey home.time
  // @journey home.overview.done
  it(
    "shows a job's times and days in the chosen time zone and format, and Reports in UTC days",
    async () => {
      const { page, identity, slug, organizationId, userId } = await signInAdmin();
      const { project, file } = await provisionEditorFixture(identity, [
        { key: "checkout.pay", sourceText: "Pay now", text: "Payer", status: "needs_review" },
      ]);
      const jobId = await seedStringsTask(project, {
        ownerUserId: userId,
        keyIds: Object.values(file.keyIds),
        title: "Checkout strings",
        dueAt: new Date("2031-01-05T08:00:00Z"),
      });
      await updateJobs(db, {
        set: { createdAt: new Date("2026-01-05T08:30:00Z") },
        where: eq(schema.jobs.id, jobId),
      });
      const dueDate = page.getByRole("button", {
        // The date follows the label in the name.
        name: uiText(jobDueDateInputMessages.dueDateAriaLabel),
      });
      const createdAt = activityRow(page, uiText(jobActivityViewMessages.jobCreated)).locator(
        "time",
      );
      const expectJobDates = async (expected: { created: string; due: string }) => {
        await openJobPage(page, project, jobId);
        await expect
          .poll(
            async () => ({
              created: await tooltipOf(page, createdAt.first()),
              due: plainSpaces(await dueDate.textContent()),
            }),
            { timeout: UI_TIMEOUT_MS },
          )
          .toEqual(expected);
      };

      await openPreferences(page, slug);
      await chooseTimeZone(page, "Asia/Tokyo");
      await waitForPreferences(userId, { timezone: "Asia/Tokyo", hourCycle: "h12" });
      await expectJobDates({
        created: "Monday, Jan 5, 2026, 5:30 PMTokyo (GMT+9)",
        due: "Jan 5, 2031",
      });

      await openPreferences(page, slug);
      await chooseTimeZone(page, PAGO_PAGO);
      await waitForPreferences(userId, { timezone: PAGO_PAGO });
      await choosePreference(page, "clockLabel", uiText(preferencesFormMessages.clock24));
      await waitForPreferences(userId, { timezone: PAGO_PAGO, hourCycle: "h23" });
      await page.reload({ waitUntil: "domcontentloaded" });
      await waitForPreferencesForm(page);
      expect(await timeZoneField(page).inputValue()).toContain(
        formatAutomationTimeZoneLabel(PAGO_PAGO),
      );
      expect(await preferenceSelect(page, "clockLabel").textContent()).toContain(
        uiText(preferencesFormMessages.clock24),
      );
      // The day before the one in UTC.
      await expectJobDates({
        created: "Sunday, Jan 4, 2026, 21:30Pago Pago (GMT-11)",
        due: "Jan 4, 2031",
      });

      // A picked day ends at midnight in the chosen zone, not in the browser's.
      await dueDate.click();
      const typedDate = page.getByRole("textbox", {
        name: uiText(jobDueDateInputMessages.dueDateAriaLabel),
        exact: true,
      });
      await typedDate.fill("2031-01-08");
      await typedDate.press("Enter");
      await waitForDone(page, doneMarkMessages.saved);
      await vi.waitFor(async () => {
        expect((await readJob(jobId)).dueAt?.toISOString()).toBe("2031-01-09T10:59:59.000Z");
      }, SAVED);
      await expectJobDates({
        created: "Sunday, Jan 4, 2026, 21:30Pago Pago (GMT-11)",
        due: "Jan 8, 2031",
      });

      await startReporting(organizationId);
      const range = { from: utcDay(20), to: utcDay(10) };
      await openReport(page, slug, "activity", { range: "custom", ...range });
      const days = new Intl.DateTimeFormat("en", {
        day: "numeric",
        month: "short",
        year: "numeric",
        timeZone: "UTC",
      }).formatRange(new Date(range.from), new Date(range.to));
      await expect
        .poll(
          async () =>
            plainSpaces(
              await page
                .getByRole("button", { name: uiPattern(reportsFiltersMessages.dates) })
                .first()
                .textContent({ timeout: UI_TIMEOUT_MS }),
            ),
          { timeout: UI_TIMEOUT_MS },
        )
        .toBe(plainSpaces(days));
    },
    TEST_TIMEOUT_MS,
  );

  // @journey home.time
  it(
    "shows the activity log's and a list's times in the chosen time zone and format",
    async () => {
      const { page, slug, organizationId, userId } = await signInAdmin();
      const changedAt = new Date("2025-01-05T08:30:00Z");
      const entryName = "Preferences times project";
      await seedActivityEntries(organizationId, [
        { name: entryName, actorUserId: userId, createdAt: changedAt },
      ]);
      const glossary = await seedGlossary(organizationId, { name: "Preferences times glossary" });
      await db
        .update(schema.glossaries)
        .set({ updatedAt: changedAt })
        .where(eq(schema.glossaries.id, glossary.id));
      const expectTimes = async (expected: { entry: string; glossary: string }) => {
        await openActivityLog(page, slug);
        const entry = page
          .getByTestId("page-activity-logs")
          .getByRole("listitem")
          .filter({ hasText: entryName });
        await expect
          .poll(async () => tooltipOf(page, entry.locator("time")), {
            timeout: UI_TIMEOUT_MS,
          })
          .toBe(expected.entry);
        await openPage(page, organizationPath(slug, "/glossaries"), "page-glossaries");
        // From an earlier year, so the list shows the whole date.
        const row = page.getByRole("row").filter({ hasText: glossary.name });
        await expect
          .poll(async () => plainSpaces(await row.locator("time").textContent()), {
            timeout: UI_TIMEOUT_MS,
          })
          .toContain(expected.glossary);
      };

      await openPreferences(page, slug);
      await chooseTimeZone(page, "Asia/Tokyo");
      await waitForPreferences(userId, { timezone: "Asia/Tokyo", hourCycle: "h12" });
      await expectTimes({
        entry: "Sunday, Jan 5, 2025, 5:30 PMTokyo (GMT+9)",
        glossary: "Jan 5, 2025",
      });

      await openPreferences(page, slug);
      await chooseTimeZone(page, PAGO_PAGO);
      await waitForPreferences(userId, { timezone: PAGO_PAGO });
      await choosePreference(page, "clockLabel", uiText(preferencesFormMessages.clock24));
      await waitForPreferences(userId, { timezone: PAGO_PAGO, hourCycle: "h23" });
      // The day before the one in UTC.
      await expectTimes({
        entry: "Saturday, Jan 4, 2025, 21:30Pago Pago (GMT-11)",
        glossary: "Jan 4, 2025",
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey home.week
  it(
    "starts the weeks of a calendar on the chosen day, in this browser and in another",
    async () => {
      const { page, identity, slug, userId } = await signInAdmin();
      const { project, file } = await provisionEditorFixture(identity, [
        { key: "checkout.pay", sourceText: "Pay now", text: "Payer", status: "needs_review" },
      ]);
      const jobId = await seedStringsTask(project, {
        ownerUserId: userId,
        keyIds: Object.values(file.keyIds),
        title: "Checkout strings",
      });
      // The columns of the due date's calendar are headed by the days of the week.
      const expectWeeksFrom = async (on: Page, day: string) => {
        await openJobPage(on, project, jobId);
        await on
          .getByRole("button", { name: uiText(jobDueDateInputMessages.dueDateAriaLabel) })
          .click();
        const days = on.getByRole("columnheader");
        await days.first().waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
        expect(await days.count()).toBe(7);
        expect(await days.first().getAttribute("aria-label")).toBe(day);
      };

      // The app is in English, whose weeks start on Sunday.
      await openPreferences(page, slug);
      expect(await preferenceSelect(page, "weekStartLabel").textContent()).toContain(
        uiText(preferencesFormMessages.weekStartAuto, { weekday: "Sunday" }),
      );
      await expectWeeksFrom(page, "Sunday");

      await openPreferences(page, slug);
      await choosePreference(page, "weekStartLabel", "Monday");
      await waitForPreferences(userId, { weekStart: "monday", locale: "en" });
      await expectWeeksFrom(page, "Monday");

      const second = await openSecondBrowser(page);
      try {
        await loginAsIdentity(second.page, identity);
        await expectWeeksFrom(second.page, "Monday");
      } finally {
        await second.close();
      }

      await openPreferences(page, slug);
      await choosePreference(
        page,
        "weekStartLabel",
        uiText(preferencesFormMessages.weekStartAuto, { weekday: "Sunday" }),
      );
      await waitForPreferences(userId, { weekStart: "auto" });
      await expectWeeksFrom(page, "Sunday");
    },
    TEST_TIMEOUT_MS,
  );

  // @journey home.theme
  it(
    "turns dark, follows the device again on System, and leaves a colleague's settings alone",
    async () => {
      const { page, identity, slug, userId } = await signInAdmin();
      const colleague = await provisionWorkspaceMember(identity, "translator");
      const second = await openSecondBrowser(page);
      try {
        await loginAsIdentity(second.page, colleague);
        const { userId: colleagueId } = await localIds(colleague);
        const before = await waitForPreferences(colleagueId, { theme: "light", locale: "en" });

        await openPreferences(page, slug);
        await expectDark(page, false);
        await choosePreference(page, "themeLabel", uiText(themeToggleMessages.dark));
        await expectDark(page, true);
        await waitForPreferences(userId, { theme: "dark" });
        await page.reload({ waitUntil: "domcontentloaded" });
        await waitForPreferencesForm(page);
        await expectDark(page, true);
        await choosePreference(
          page,
          "clockLabel",
          uiText(preferencesFormMessages[before.hourCycle === "h12" ? "clock24" : "clock12"]),
        );
        await waitForPreferences(userId, {
          theme: "dark",
          hourCycle: before.hourCycle === "h12" ? "h23" : "h12",
        });

        await openPreferences(second.page, slug);
        await expectDark(second.page, false);
        expect(await preferenceSelect(second.page, "themeLabel").textContent()).toContain(
          uiText(themeToggleMessages.light),
        );
        expect(await readPreferences(colleagueId)).toEqual(before);
      } finally {
        await second.close();
      }

      await choosePreference(page, "themeLabel", uiText(themeToggleMessages.system));
      await waitForPreferences(userId, { theme: "system" });
      try {
        await page.emulateMedia({ colorScheme: "dark" });
        await page.reload({ waitUntil: "domcontentloaded" });
        await waitForPreferencesForm(page);
        await expectDark(page, true);
        expect(await preferenceSelect(page, "themeLabel").textContent()).toContain(
          uiText(themeToggleMessages.system),
        );
        await page.emulateMedia({ colorScheme: "light" });
        await expectDark(page, false);
      } finally {
        await page.emulateMedia({ colorScheme: null });
      }
    },
    TEST_TIMEOUT_MS,
  );

  // @journey home.name
  it(
    "shows a changed name on the Members page",
    async () => {
      const { page, identity, slug, userId } = await signInAdmin();
      const openAccount = async () => {
        await openPage(page, organizationPath(slug, "/settings/account"), "page-settings-account");
        // The edit buttons do nothing before the page hydrates.
        await waitForSettledPage(page);
      };

      await openAccount();
      await editName(page, "firstName", "Marisol");
      await editName(page, "lastName", "Okafor");
      const [saved] = await db
        .select({ firstName: schema.users.firstName, lastName: schema.users.lastName })
        .from(schema.users)
        .where(eq(schema.users.id, userId));
      expect(saved).toEqual({ firstName: "Marisol", lastName: "Okafor" });

      await openAccount();
      const accountPage = page.getByTestId("page-settings-account");
      await accountPage.getByText("Marisol", { exact: true }).waitFor({ state: "visible" });
      await accountPage.getByText("Okafor", { exact: true }).waitFor({ state: "visible" });

      await openMembersPage(page, identity);
      await memberRow(page, identity.email)
        .getByText(/^Marisol Okafor/)
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey home.rows
  it(
    "lays out the editor's rows as chosen on the Preferences page",
    async () => {
      const { page, identity, slug, userId } = await signInAdmin();
      const { project, file } = await provisionEditorFixture(identity, [
        { key: "checkout.pay", sourceText: "Pay now", text: "Payer", status: "needs_review" },
        { key: "checkout.cancel", sourceText: "Cancel order" },
      ]);
      const oneLine = page.getByRole("switch", {
        name: uiText(preferencesFormMessages.oneLineLabel),
        exact: true,
      });
      const workspace = page.locator(`[data-density]:has(#${CONTENT_EDITOR_WORKSPACE_ID})`);
      const expectRows = async (density: string, clipped: boolean) => {
        await openContentEditor(page, project, file.sourcePath);
        await expect
          .poll(
            async () => ({
              density: await workspace.first().getAttribute("data-density"),
              clipped: (await workspace.first().getAttribute("data-one-line")) === "true",
            }),
            { timeout: UI_TIMEOUT_MS },
          )
          .toEqual({ density, clipped });
      };
      // What a new account starts with.
      await waitForPreferences(userId, { editorDensity: "compact", editorOneLine: false });
      await expectRows("compact", false);

      await openPreferences(page, slug);
      await choosePreference(
        page,
        "densityLabel",
        uiText(preferencesFormMessages.rowSizeComfortable),
      );
      await waitForPreferences(userId, { editorDensity: "comfortable" });
      await oneLine.click();
      await waitForPreferences(userId, { editorDensity: "comfortable", editorOneLine: true });
      // The account decides, not what this browser remembers of the editor.
      await page.evaluate(() => localStorage.clear());
      await expectRows("comfortable", true);

      await openPreferences(page, slug);
      expect(await oneLine.getAttribute("aria-checked")).toBe("true");
      await oneLine.click();
      await waitForPreferences(userId, { editorDensity: "comfortable", editorOneLine: false });
      await expectRows("comfortable", false);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey home.unsaved
  it(
    "shows the saved choice again when a change is not saved",
    async () => {
      const { page, slug, userId } = await signInAdmin();
      await openPreferences(page, slug);
      const before = await readPreferences(userId);
      const refuseSaves = (route: Route) =>
        route.request().method() === "PATCH"
          ? route.fulfill({ status: 500, json: { error: "internal_error" } })
          : route.fallback();
      await page.route(isPreferencesSave, refuseSaves);
      await choosePreference(page, "themeLabel", uiText(themeToggleMessages.dark));
      await expectFailure(page, uiText(userPreferencesProviderMessages.saveError));
      await expectDark(page, false);
      await expect
        .poll(() => preferenceSelect(page, "themeLabel").textContent(), { timeout: UI_TIMEOUT_MS })
        .toContain(uiText(themeToggleMessages.light));
      expect(await readPreferences(userId)).toEqual(before);

      await page.unroute(isPreferencesSave);
      await choosePreference(page, "themeLabel", uiText(themeToggleMessages.dark));
      await waitForPreferences(userId, { ...before!, theme: "dark" });
      await expectDark(page, true);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey home.unsaved
  it(
    "says that the settings did not load, and keeps every one of them",
    async () => {
      const { page, slug, userId } = await signInAdmin();
      const chosen = {
        theme: "dark",
        timezone: "Asia/Tokyo",
        hourCycle: "h23",
        editorDensity: "comfortable",
        editorOneLine: true,
      } as const;
      await db
        .update(schema.userPreferences)
        .set(chosen)
        .where(eq(schema.userPreferences.userId, userId));
      const before = await readPreferences(userId);
      const isAccount = (url: URL) => url.pathname === "/v1/me";

      await page.route(isAccount, (route) => route.abort());
      await openPage(
        page,
        organizationPath(slug, "/settings/preferences"),
        "page-settings-preferences",
      );
      // The page asks a few times before it gives up.
      const alert = page
        .getByTestId("page-settings-preferences")
        .getByRole("alert")
        .filter({ hasText: uiText(preferencesFormMessages.loadError) });
      await alert.waitFor({ state: "visible", timeout: PAGE_TIMEOUT_MS });
      // Settings that are not theirs would be saved over their own with the next change.
      expect(await preferenceSelect(page, "clockLabel").count()).toBe(0);

      await page.unroute(isAccount);
      await alert
        .getByRole("button", { name: uiText(loadErrorMessages.retry), exact: true })
        .click();
      await waitForPreferencesForm(page);
      await expectDark(page, true);
      await choosePreference(page, "clockLabel", uiText(preferencesFormMessages.clock12));
      await waitForPreferences(userId, { ...before!, hourCycle: "h12" });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey home.name
  it(
    "refuses an empty first name, keeps the old one on Cancel, and lets the last name go",
    async () => {
      const { page, slug, userId } = await signInAdmin();
      const readName = async () => {
        const [saved] = await db
          .select({ firstName: schema.users.firstName, lastName: schema.users.lastName })
          .from(schema.users)
          .where(eq(schema.users.id, userId));
        return saved;
      };
      const accountPage = page.getByTestId("page-settings-account");
      const button = (message: MessageDescriptor) =>
        accountPage.getByRole("button", { name: uiText(message), exact: true });
      const openAccount = async () => {
        await openPage(page, organizationPath(slug, "/settings/account"), "page-settings-account");
        await waitForSettledPage(page);
      };

      await openAccount();
      await editName(page, "firstName", "Marisol");
      await editName(page, "lastName", "Okafor");
      const firstName = uiText(accountProfileFormMessages.firstName);
      await accountPage
        .getByRole("button", {
          name: uiText(accountProfileFormMessages.editField, { label: firstName }),
          exact: true,
        })
        .click();
      const field = accountPage.getByRole("textbox", { name: firstName, exact: true });
      await field.fill("   ");
      await button(accountProfileFormMessages.save).click();
      await expectFailure(page, uiText(accountProfileFormMessages.firstNameRequired));
      expect(await field.inputValue()).toBe("Marisol");
      await field.fill("Someone else");
      await button(accountProfileFormMessages.cancel).click();
      await accountPage.getByText("Marisol", { exact: true }).waitFor({ state: "visible" });
      expect(await readName()).toEqual({ firstName: "Marisol", lastName: "Okafor" });

      await editName(page, "lastName", "");
      expect((await readName())?.lastName ?? "").toBe("");
      await openAccount();
      await accountPage.getByText("Marisol", { exact: true }).waitFor({ state: "visible" });
      expect(await accountPage.getByText("Okafor").count()).toBe(0);
    },
    TEST_TIMEOUT_MS,
  );
});
