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
import { asc, eq } from "drizzle-orm";
import type { Locator, Page } from "playwright";
import type { MessageDescriptor } from "react-intl";
import { describe, expect, it } from "vite-plus/test";

import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { issueSheetCreateIssueDialogMessages } from "@/packages/queries/creating-queries/create-issue-dialog.messages";
import { issueSheetPageContentMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/issue-sheet/_components/issue-sheet-page-content.messages";
import { projectSettingsPageContentMessages } from "@/packages/projects/editing-project-settings/project-settings.messages";
import { projectDialogMessages } from "@/packages/projects/editing-projects/project-dialog.messages";
import { createJobDialogMessages } from "@/packages/jobs/creating-jobs/new-job-dialog.messages";
import { projectDueDateMessages } from "@/packages/projects/tracking-projects/project-due-date.messages";
import { projectFormMessages } from "@/packages/projects/editing-projects/project-form.messages";
import { projectPinButtonMessages } from "@/packages/projects/tracking-projects/project-pin-button.messages";
import { projectsPageViewMessages } from "@/packages/projects/tracking-projects/projects-page-view.messages";
import { projectsTableMessages } from "@/packages/projects/tracking-projects/projects-table.messages";
import { dateInputMessages } from "@/components/ui/date-input.messages";
import { dueDateMessages } from "@/components/ui/due-date.messages";
import { formDialogMessages } from "@/components/ui/form-dialog.messages";
import { propertyMenuMessages } from "@/components/ui/property-menu.messages";
import { nothingFoundMessages, nothingFoundTitles } from "@/components/ui/nothing-found.messages";
import { db, schema } from "@/lib/database/client";
import type { OrganizationMembershipRole } from "@/lib/database/types";
import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";
import { updateJobs } from "@/lib/job-change-events/job-writes";

import { waitForDone } from "../helpers/done-mark";
import { e2eUrl, organizationPath, organizationProjectsPath } from "../constants";
import {
  getE2ePage,
  loginAsAdmin,
  openDialog,
  openPage,
  useE2eBrowser,
  waitForSettledPage,
} from "../fixtures/browser";
import {
  provisionEditorFixture,
  seedSourceFile,
  signInMember,
} from "../helpers/content-editor-fixture";
import { fillTitle, pickDueDate, pickLocales } from "../helpers/create-job-dialog";
import { openCreateJobDialog, submitCreateJob } from "../helpers/job-template-fixture";
import { attachGlossary } from "../helpers/glossary-access-fixture";
import {
  provisionNativeProjectFixture,
  type NativeProjectFixture,
} from "../helpers/issue-sheet-fixture";
import { expectAsksBeforeLeaving } from "../helpers/leave-guard";
import { chooseMenuItem, localIds, seedGlossary } from "../helpers/library-fixture";
import { openMembersPage, orgRequest } from "../helpers/members";
import { chooseProperty, propertyField, toggleProperties } from "../helpers/property-menu";
import { textSettingButton } from "../helpers/text-setting";
import { uiText } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 240_000;
const UI_TIMEOUT_MS = 30_000;

/** The languages a new project starts with in the dialog. */
const SUGGESTED_TARGETS = ["fr-FR", "de-DE"];

/** Signs in a new admin with a workspace of their own. */
async function signInNewAdmin() {
  const page = getE2ePage();
  await page.context().clearCookies();
  const identity = await loginAsAdmin(page);
  return { page, identity, slug: identity.organizationSlug };
}

async function openProjects(page: Page, slug: string) {
  await openPage(page, organizationProjectsPath(slug), "page-projects");
  // Buttons and menus do nothing before the page hydrates.
  await waitForSettledPage(page);
}

/** The table of projects, without the recently opened ones above it. */
function projectsTable(page: Page) {
  return page.getByRole("table", { name: uiText(projectsPageViewMessages.pageTitle) });
}

/** The link to a project in the table. */
function projectLink(page: Page, name: string) {
  return projectsTable(page).getByRole("link", { name, exact: true });
}

function createProjectButton(page: Page) {
  return page.getByRole("button", {
    name: uiText(projectsPageViewMessages.createProject),
    exact: true,
  });
}

async function openCreateDialog(page: Page) {
  return openDialog(
    page,
    createProjectButton(page),
    uiText(projectsPageViewMessages.createProjectTitle),
  );
}

/** The button that opens a project's menu. */
function projectActions(page: Page, projectName: string) {
  return page.getByRole("button", {
    name: uiText(projectsTableMessages.actionsForProject, { projectName }),
    exact: true,
  });
}

/** Opens a project's edit form from the Projects page, which must be open. */
async function openEditDialog(page: Page, projectName: string) {
  await chooseMenuItem(
    page,
    projectActions(page, projectName),
    uiText(projectsTableMessages.editProject),
  );
  const dialog = page.getByRole("dialog", {
    name: uiText(projectsPageViewMessages.editProjectTitle),
  });
  await dialog.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
  return dialog;
}

function button(scope: Page | Locator, message: MessageDescriptor) {
  return scope.getByRole("button", { name: uiText(message), exact: true });
}

function nameField(dialog: Locator) {
  return dialog.getByRole("textbox", { name: uiText(projectDialogMessages.nameLabel) });
}

/** The source language on the open locale settings, where it can change. */
function sourceLocalePicker(page: Page) {
  return propertyField(
    page.getByTestId("page-project-settings"),
    uiText(projectSettingsPageContentMessages.sourceLocaleDetail),
  );
}

/** Picks a source language in the project form. */
function chooseSourceLocale(dialog: Locator, locale: string) {
  return chooseProperty(dialog, uiText(projectDialogMessages.sourceLocaleLabel), locale);
}

/** Adds target languages in the project form, or removes the ones that are chosen. */
function toggleTargetLocales(dialog: Locator, locales: readonly string[]) {
  return toggleProperties(dialog, uiText(projectDialogMessages.targetLocalesLabel), locales);
}

/** go-svc's answer to the next save that this click sends. */
async function saveAnswer(page: Page, method: "POST" | "PATCH", click: () => Promise<void>) {
  const [response] = await Promise.all([
    page.waitForResponse(
      (candidate) =>
        candidate.request().method() === method &&
        /\/v1\/orgs\/[^/]+\/projects(\/[^/]+)?$/.test(new URL(candidate.url()).pathname),
      { timeout: UI_TIMEOUT_MS },
    ),
    click(),
  ]);
  const body = (await response.json()) as { error?: string };
  return { status: response.status(), error: body.error };
}

async function openSettings(
  page: Page,
  project: Pick<NativeProjectFixture, "organizationSlug" | "projectId">,
  section: "general" | "locales",
) {
  await openPage(
    page,
    organizationPath(
      project.organizationSlug,
      `/projects/${project.projectId}/settings?section=${section}`,
    ),
    "page-project-settings",
  );
  await waitForSettledPage(page);
}

function identifierField(page: Page) {
  return page.getByRole("textbox", {
    name: uiText(projectSettingsPageContentMessages.identifierLabel),
    exact: true,
  });
}

function saveIdentifierButton(page: Page) {
  return textSettingButton(
    page,
    "save",
    uiText(projectSettingsPageContentMessages.identifierLabel),
  );
}

/** Opens a project's settings and saves this identifier. */
async function saveIdentifier(page: Page, project: NativeProjectFixture, identifier: string) {
  await openSettings(page, project, "general");
  await identifierField(page).fill(identifier);
  const answer = await saveAnswer(page, "PATCH", () => saveIdentifierButton(page).click());
  expect(answer).toEqual({ status: 200, error: undefined });
  // Until the page says so, leaving it asks first.
  await waitForDone(page, doneMarkMessages.saved);
}

/** Opens a project by its link in the list and waits for its page to show the name. */
async function openProjectFromList(page: Page, name: string) {
  await projectLink(page, name).click();
  await page
    .getByRole("heading", { name, exact: true })
    .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
}

/** Creates an issue on the project's issue sheet, which must be open. */
async function createIssue(page: Page, title: string) {
  const dialog = await openDialog(
    page,
    button(page, issueSheetPageContentMessages.issue),
    uiText(issueSheetCreateIssueDialogMessages.title),
  );
  await dialog
    .getByRole("textbox", {
      name: uiText(issueSheetCreateIssueDialogMessages.titleLabel),
      exact: true,
    })
    .fill(title);
  await button(dialog, issueSheetCreateIssueDialogMessages.submit).click();
  await dialog.waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
}

async function openIssueSheet(page: Page, project: NativeProjectFixture) {
  await page.goto(
    e2eUrl(
      organizationPath(project.organizationSlug, `/projects/${project.projectId}/issue-sheet`),
    ),
    { waitUntil: "domcontentloaded", timeout: 60_000 },
  );
  await button(page, issueSheetPageContentMessages.issue).waitFor({
    state: "visible",
    timeout: UI_TIMEOUT_MS,
  });
  await waitForSettledPage(page);
}

async function readProject(projectId: string) {
  const [project] = await db
    .select({
      name: schema.projects.name,
      identifier: schema.projects.identifier,
      description: schema.projects.description,
      sourceLocale: schema.projects.sourceLocale,
      targetLocales: schema.projects.targetLocales,
    })
    .from(schema.projects)
    .where(eq(schema.projects.id, projectId));
  return project!;
}

/** The names of a workspace's projects, sorted. */
async function readProjectNames(organizationId: string) {
  const rows = await db
    .select({ name: schema.projects.name })
    .from(schema.projects)
    .where(eq(schema.projects.organizationId, organizationId));
  return rows.map(({ name }) => name).sort();
}

/** A project's issues as `[ID, title]`, oldest first. */
async function readIssues(projectId: string) {
  const rows = await db
    .select({
      identifier: schema.issueSheetIssues.identifier,
      title: schema.issueSheetIssues.title,
    })
    .from(schema.issueSheetIssues)
    .where(eq(schema.issueSheetIssues.projectId, projectId))
    .orderBy(asc(schema.issueSheetIssues.number));
  return rows.map(({ identifier, title }) => [identifier, title]);
}

describe("creating, editing and finding projects", () => {
  useE2eBrowser();

  // @journey project.create
  it(
    "creates a project with the details and languages that were chosen",
    async () => {
      const { page, slug } = await signInNewAdmin();
      const name = `Storefront E2E ${Date.now()}`;
      const description = "Checkout and account pages";

      await openProjects(page, slug);
      const dialog = await openCreateDialog(page);
      await nameField(dialog).fill(name);
      await chooseSourceLocale(dialog, "en-GB");
      // Swaps one of the suggested languages, so the test does not pass on the defaults.
      await toggleTargetLocales(dialog, ["de-DE", "it-IT"]);
      await dialog
        .getByRole("textbox", { name: uiText(projectDialogMessages.descriptionLabel) })
        .fill(description);
      expect(
        await saveAnswer(page, "POST", () =>
          button(dialog, projectDialogMessages.createProject).click(),
        ),
      ).toEqual({ status: 201, error: undefined });
      await dialog.waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });

      const [created] = await db
        .select({ id: schema.projects.id })
        .from(schema.projects)
        .where(eq(schema.projects.name, name));
      const projectId = created!.id;
      const saved = await readProject(projectId);
      expect(saved).toMatchObject({ name, description, sourceLocale: "en-GB" });
      expect([...saved.targetLocales].sort()).toEqual(["fr-FR", "it-IT"]);

      await openProjectFromList(page, name);
      const project = { organizationSlug: slug, projectId };
      await openSettings(page, project, "general");
      expect(
        await page
          .getByRole("textbox", {
            name: uiText(projectSettingsPageContentMessages.nameLabel),
            exact: true,
          })
          .inputValue(),
      ).toBe(name);
      expect(
        await page
          .getByRole("textbox", {
            name: uiText(projectSettingsPageContentMessages.descriptionLabel),
            exact: true,
          })
          .inputValue(),
      ).toBe(description);

      await openSettings(page, project, "locales");
      expect(await sourceLocalePicker(page).textContent()).toContain(
        formatLocaleDisplayName({ formatMessage: (message) => uiText(message) }, "en-GB"),
      );
      const settings = page.getByTestId("page-project-settings");
      for (const [locale, count] of [
        ["fr-FR", 1],
        ["it-IT", 1],
        ["de-DE", 0],
      ] as const) {
        expect(await settings.getByText(locale, { exact: true }).count(), locale).toBe(count);
      }
    },
    TEST_TIMEOUT_MS,
  );

  // @journey project.edit
  it(
    "shows a new name and identifier where the project is listed and opened",
    async () => {
      const { page, identity, slug } = await signInNewAdmin();
      const project = await provisionNativeProjectFixture(identity, "Before rename E2E");
      const name = `After rename E2E ${Date.now()}`;

      await openProjects(page, slug);
      const dialog = await openEditDialog(page, project.projectName);
      await nameField(dialog).fill(name);
      expect(
        await saveAnswer(page, "PATCH", () =>
          button(dialog, projectDialogMessages.saveProject).click(),
        ),
      ).toEqual({ status: 200, error: undefined });
      await dialog.waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
      await projectLink(page, name).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      expect(await projectLink(page, project.projectName).count()).toBe(0);

      // Typed in lower case: an identifier is always saved in capitals.
      await saveIdentifier(page, project, "shop2");
      expect(await readProject(project.projectId)).toMatchObject({ name, identifier: "SHOP2" });

      await openSettings(page, project, "general");
      expect(await identifierField(page).inputValue()).toBe("SHOP2");
      await openProjects(page, slug);
      await openProjectFromList(page, name);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey project.edit.leave
  it(
    "asks before the settings are left with changes that are not saved",
    async () => {
      const { page, identity } = await signInNewAdmin();
      const project = await provisionNativeProjectFixture(identity, "Leave settings E2E");
      await saveIdentifier(page, project, "KEPT");
      await identifierField(page).fill("LOST");
      await expectAsksBeforeLeaving(
        page,
        page.getByRole("link", { name: uiText(projectsPageViewMessages.pageTitle) }).first(),
        async () => expect(await identifierField(page).inputValue()).toBe("LOST"),
      );
      await projectLink(page, project.projectName).waitFor({
        state: "visible",
        timeout: UI_TIMEOUT_MS,
      });
      expect(await readProject(project.projectId)).toMatchObject({ identifier: "KEPT" });
      await openSettings(page, project, "general");
      expect(await identifierField(page).inputValue()).toBe("KEPT");
    },
    TEST_TIMEOUT_MS,
  );

  // @journey project.edit.issues
  it(
    "keeps the IDs of issues made before the identifier changed",
    async () => {
      const { page, identity } = await signInNewAdmin();
      const project = await provisionNativeProjectFixture(identity, "Issue IDs E2E");
      await saveIdentifier(page, project, "OLD");

      await openIssueSheet(page, project);
      await createIssue(page, "Made before");
      expect(await readIssues(project.projectId)).toEqual([["OLD-1", "Made before"]]);

      await saveIdentifier(page, project, "NEW");
      await openIssueSheet(page, project);
      await createIssue(page, "Made after");
      expect(await readIssues(project.projectId)).toEqual([
        ["OLD-1", "Made before"],
        ["NEW-2", "Made after"],
      ]);
      for (const id of ["OLD-1", "NEW-2"]) {
        await page
          .getByText(id, { exact: true })
          .first()
          .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      }
    },
    TEST_TIMEOUT_MS,
  );

  // @journey project.find.pin
  it(
    "keeps a pinned project at the top for the person who pinned it only",
    async () => {
      const { page, identity, slug } = await signInNewAdmin();
      const apple = await provisionNativeProjectFixture(identity, "Apple E2E");
      const banana = await provisionNativeProjectFixture(identity, "Banana E2E");
      const pinnedGroup = () =>
        page
          .getByTestId("page-projects")
          .getByRole("rowgroup")
          .filter({ hasText: uiText(projectsPageViewMessages.pinned) });
      const pinButton = (projectName: string) =>
        page.getByRole("button", {
          name: uiText(projectPinButtonMessages.pinProject, { projectName }),
          exact: true,
        });
      const pinSaved = () =>
        page.waitForResponse(
          (response) => response.url().endsWith("/pin") && response.request().method() === "PUT",
        );

      await openProjects(page, slug);
      await projectLink(page, apple.projectName).waitFor({
        state: "visible",
        timeout: UI_TIMEOUT_MS,
      });
      for (const { projectName } of [banana, apple]) {
        const saved = pinSaved();
        await pinButton(projectName).click();
        expect((await saved).status()).toBe(200);
      }

      // The pins are saved for the account, not in this page. They sort by name.
      await openProjects(page, slug);
      await pinnedGroup().waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      expect(
        await pinnedGroup().getByRole("rowheader").getByRole("link").allTextContents(),
      ).toEqual([apple.projectName, banana.projectName]);

      const saved = pinSaved();
      await pinButton(apple.projectName).click();
      expect((await saved).status()).toBe(200);
      await openProjects(page, slug);
      await pinnedGroup().waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      expect(
        await pinnedGroup().getByRole("rowheader").getByRole("link").allTextContents(),
      ).toEqual([banana.projectName]);

      await signInMember(page, identity, "localization_manager");
      await openProjects(page, slug);
      await projectLink(page, banana.projectName).waitFor({
        state: "visible",
        timeout: UI_TIMEOUT_MS,
      });
      expect(await pinnedGroup().count()).toBe(0);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey project.find
  it(
    "finds projects by name and lists the recently opened ones, latest first",
    async () => {
      const { page, identity, slug } = await signInNewAdmin();
      const checkout = await provisionNativeProjectFixture(identity, "Checkout E2E");
      const helpCenter = await provisionNativeProjectFixture(identity, "Help center E2E");
      const bothShown = async () => {
        for (const { projectName } of [checkout, helpCenter]) {
          await projectLink(page, projectName).waitFor({
            state: "visible",
            timeout: UI_TIMEOUT_MS,
          });
        }
      };

      await openProjects(page, slug);
      await bothShown();
      const search = page.getByTestId("page-projects").getByRole("searchbox", {
        name: uiText(projectsPageViewMessages.searchLabel),
        exact: true,
      });
      await search.fill("CHECKOUT");
      await projectLink(page, helpCenter.projectName).waitFor({ state: "hidden" });
      expect(await projectLink(page, checkout.projectName).count()).toBe(1);

      await search.fill("no project has this name");
      await projectLink(page, checkout.projectName).waitFor({ state: "hidden" });
      await page
        .getByText(uiText(nothingFoundTitles.projects, { query: "no project has this name" }))
        .waitFor();
      const clearLabel = uiText(nothingFoundMessages.clearSearch);
      // The search field has a clear button with the same name, which shows only an icon.
      await page
        .getByRole("button", { name: clearLabel, exact: true })
        .filter({ hasText: clearLabel })
        .click();
      await bothShown();
      expect(await search.inputValue()).toBe("");

      // The ids of the recently opened projects, in the order the page shows them.
      const recentIds = () =>
        page
          .locator("section")
          .filter({ hasText: uiText(projectsPageViewMessages.recentlyOpened) })
          .locator("a")
          .evaluateAll((links) =>
            links.map((link) => link.getAttribute("href")?.split("/projects/")[1]),
          );
      expect(await recentIds()).toEqual([]);

      const steps = [
        { open: checkout, recent: [checkout] },
        { open: helpCenter, recent: [helpCenter, checkout] },
        { open: checkout, recent: [checkout, helpCenter] },
      ];
      for (const { open, recent } of steps) {
        await openProjectFromList(page, open.projectName);
        await openProjects(page, slug);
        await expect
          .poll(recentIds, { timeout: UI_TIMEOUT_MS })
          .toEqual(recent.map(({ projectId }) => projectId));
      }
    },
    TEST_TIMEOUT_MS,
  );

  // @journey project.create.refused
  it(
    "refuses a project without a name or target language, or with its source as a target",
    async () => {
      const { page, identity, slug } = await signInNewAdmin();
      const { organizationId } = await localIds(identity);
      const authorization = await openMembersPage(page, identity);

      await openProjects(page, slug);
      const dialog = await openCreateDialog(page);
      const save = button(dialog, projectDialogMessages.createProject);
      const showsError = (message: MessageDescriptor) =>
        dialog
          .getByRole("alert")
          .filter({ hasText: uiText(message) })
          .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });

      await save.click();
      await showsError(projectFormMessages.nameRequired);

      await nameField(dialog).fill("Refused E2E");
      await toggleTargetLocales(dialog, SUGGESTED_TARGETS);
      await save.click();
      await showsError(projectFormMessages.targetLocalesRequired);

      // The source language is not among the targets, and typing its code finds nothing either.
      await propertyField(dialog, uiText(projectDialogMessages.targetLocalesLabel)).click();
      await page.getByRole("option").first().waitFor({ state: "visible" });
      expect(await page.getByRole("option").filter({ hasText: "en-US" }).count()).toBe(0);
      await page.keyboard.type("en-US");
      await page
        .getByText(uiText(propertyMenuMessages.empty), { exact: true })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      await page.keyboard.press("Escape");
      expect(await readProjectNames(organizationId)).toEqual([]);

      // The server checks the same, for a caller that skips the form.
      const valid = { name: "Refused E2E", sourceLocale: "en-US", targetLocales: ["fr-FR"] };
      for (const wrong of [
        { name: "  " },
        { targetLocales: [] },
        { targetLocales: ["fr-FR", "en-US"] },
      ]) {
        expect(
          await orgRequest(authorization, slug, "POST", "/projects", { ...valid, ...wrong }),
          JSON.stringify(wrong),
        ).toMatchObject({ status: 400, body: { error: "invalid_project_payload" } });
      }
      expect(await readProjectNames(organizationId)).toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey project.create.refused
  it(
    "refuses an identifier that is in use, starts with a digit or is too long",
    async () => {
      const { page, identity, slug } = await signInNewAdmin();
      const authorization = await openMembersPage(page, identity);
      const other = await provisionNativeProjectFixture(identity, "Has identifier E2E");
      const project = await provisionNativeProjectFixture(identity, "Wants identifier E2E");
      const { identifier: taken } = await readProject(other.projectId);
      const { identifier: original } = await readProject(project.projectId);

      await openSettings(page, project, "general");
      const save = saveIdentifierButton(page);
      await identifierField(page).fill(taken);
      expect(await saveAnswer(page, "PATCH", () => save.click())).toEqual({
        status: 409,
        error: "identifier_taken",
      });
      // go-svc writes this text.
      await page
        .getByTestId("page-project-settings")
        .getByRole("alert")
        .filter({ hasText: "This project identifier is already in use" })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });

      for (const wrong of ["1SHOP", "ABCDEFGHIJK"]) {
        await identifierField(page).fill(wrong);
        await save.click();
        await page
          .getByTestId("page-project-settings")
          .getByRole("alert")
          .filter({ hasText: uiText(projectFormMessages.invalidIdentifier) })
          .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
        expect(
          await orgRequest(authorization, slug, "PATCH", `/projects/${project.projectId}`, {
            identifier: wrong,
          }),
          wrong,
        ).toMatchObject({ status: 400, body: { error: "invalid_identifier" } });
      }
      expect((await readProject(project.projectId)).identifier).toBe(original);
      // Leaves nothing unsaved, or the page asks before the next test leaves it.
      await identifierField(page).fill(original);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey project.edit.source
  it(
    "changes the source language only while no file or glossary depends on it",
    async () => {
      const { page, identity, slug } = await signInNewAdmin();
      const empty = await provisionNativeProjectFixture(identity, "Empty E2E");
      const withGlossary = await provisionNativeProjectFixture(identity, "Glossary E2E");
      const glossary = await seedGlossary(withGlossary.organizationId, { sourceLocale: "en-US" });
      await attachGlossary(withGlossary, glossary.id);
      const { project: withFile } = await provisionEditorFixture(identity, [
        { key: "home.hello", sourceText: "Hello" },
      ]);

      await openSettings(page, withFile, "locales");
      await page
        .getByText(uiText(projectSettingsPageContentMessages.sourceLocaleLockedDescription))
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      expect(await sourceLocalePicker(page).count()).toBe(0);

      const showsFailure = (text: string) =>
        page
          .getByRole("dialog")
          .getByRole("alert")
          .filter({ hasText: text })
          .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });

      // The edit form on the Projects page leaves the check to the server.
      const changeSource = async (project: NativeProjectFixture) => {
        await openProjects(page, slug);
        const dialog = await openEditDialog(page, project.projectName);
        await chooseSourceLocale(dialog, "en-GB");
        const answer = await saveAnswer(page, "PATCH", () =>
          button(dialog, projectDialogMessages.saveProject).click(),
        );
        return { ...answer, sourceLocale: (await readProject(project.projectId)).sourceLocale };
      };
      expect(await changeSource(withFile)).toEqual({
        status: 409,
        error: "source_locale_locked",
        sourceLocale: "en-US",
      });
      // go-svc writes this text, and the next one.
      await showsFailure("The source locale cannot change once the project has strings");

      expect(await changeSource(withGlossary)).toEqual({
        status: 400,
        error: "project_source_locale_attached_glossaries",
        sourceLocale: "en-US",
      });
      await showsFailure("attached glossaries use a different source locale");

      expect(await changeSource(empty)).toEqual({
        status: 200,
        error: undefined,
        sourceLocale: "en-GB",
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey project.create.leave
  it(
    "asks before it discards what was typed in the form",
    async () => {
      const { page, identity, slug } = await signInNewAdmin();
      const { organizationId } = await localIds(identity);
      const typed = "Not saved E2E";
      const confirm = page.getByRole("alertdialog", {
        name: uiText(projectDialogMessages.discardTitle),
      });

      await openProjects(page, slug);
      const dialog = await openCreateDialog(page);
      await nameField(dialog).fill(typed);
      await page.keyboard.press("Escape");
      await button(confirm, projectDialogMessages.keepEditing).click();
      await confirm.waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
      expect(await nameField(dialog).inputValue()).toBe(typed);

      await button(dialog, formDialogMessages.cancel).click();
      await button(confirm, projectDialogMessages.discard).click();
      await confirm.waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
      await dialog.waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
      expect(await readProjectNames(organizationId)).toEqual([]);

      // The form is empty again, and closes at once when nothing was changed.
      await openCreateDialog(page);
      expect(await nameField(dialog).inputValue()).toBe("");
      await button(dialog, formDialogMessages.cancel).click();
      await dialog.waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
      expect(await confirm.count()).toBe(0);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey project.create.roles
  it(
    "lets admins, localization managers and developers create and edit, but not a translator",
    async () => {
      const { page, identity: admin, slug } = await signInNewAdmin();
      const { organizationId } = await localIds(admin);
      const expectedNames: string[] = [];

      const editors: OrganizationMembershipRole[] = ["admin", "localization_manager", "developer"];
      for (const role of editors) {
        if (role !== "admin") {
          await signInMember(page, admin, role);
        }
        const name = `Created by ${role}`;
        await openProjects(page, slug);
        const createDialog = await openCreateDialog(page);
        await nameField(createDialog).fill(name);
        const created = await saveAnswer(page, "POST", () =>
          button(createDialog, projectDialogMessages.createProject).click(),
        );
        expect(created.status, `${role} creates`).toBe(201);
        await createDialog.waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });

        const editDialog = await openEditDialog(page, name);
        await nameField(editDialog).fill(`${name}, then edited`);
        const edited = await saveAnswer(page, "PATCH", () =>
          button(editDialog, projectDialogMessages.saveProject).click(),
        );
        expect(edited.status, `${role} edits`).toBe(200);
        await editDialog.waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
        expectedNames.push(`${name}, then edited`);
        expect(await readProjectNames(organizationId)).toEqual([...expectedNames].sort());
      }

      const project = await provisionNativeProjectFixture(admin, "Not for translators E2E");
      expectedNames.push(project.projectName);
      const { identity: translator } = await signInMember(page, admin, "translator");
      await openProjects(page, slug);
      await projectLink(page, project.projectName).waitFor({
        state: "visible",
        timeout: UI_TIMEOUT_MS,
      });
      expect(await createProjectButton(page).count()).toBe(0);
      expect(await projectActions(page, project.projectName).count()).toBe(0);

      const authorization = await openMembersPage(page, translator);
      const forbidden = { status: 403, body: { error: "forbidden" } };
      expect(
        await orgRequest(authorization, slug, "POST", "/projects", {
          name: "Created by translator",
          sourceLocale: "en-US",
          targetLocales: ["fr-FR"],
        }),
      ).toMatchObject(forbidden);
      expect(
        await orgRequest(authorization, slug, "PATCH", `/projects/${project.projectId}`, {
          name: "Edited by translator",
        }),
      ).toMatchObject(forbidden);
      expect(await readProjectNames(organizationId)).toEqual([...expectedNames].sort());
    },
    TEST_TIMEOUT_MS,
  );

  // @journey project.due > project.due.jobs
  it(
    "sets a due date for the whole project, which new jobs start with and open jobs follow",
    async () => {
      const { page, identity, slug } = await signInNewAdmin();
      const project = await provisionNativeProjectFixture(identity, "Due E2E", {
        sourceLocale: "en-US",
        targetLocales: ["fr-FR"],
      });
      const { projectId } = project;
      await seedSourceFile(project, "app.json", [{ key: "hello", sourceText: "Hello", text: "" }]);
      const year = new Date().getUTCFullYear() + 1;
      const readDates = async () => {
        const [row] = await db
          .select({ dueAt: schema.projects.dueAt })
          .from(schema.projects)
          .where(eq(schema.projects.id, projectId));
        const jobs = await db
          .select({ dueAt: schema.jobs.dueAt })
          .from(schema.jobs)
          .where(eq(schema.jobs.projectId, projectId));
        return { project: row!.dueAt, jobs: jobs.map(({ dueAt }) => dueAt) };
      };
      const setDate = async (current: RegExp, day: string, jobsMoved: number) => {
        await openPage(
          page,
          `${organizationProjectsPath(slug)}/${projectId}`,
          "page-project-overview",
        );
        await waitForSettledPage(page);
        await page.getByRole("button", { name: current }).click();
        const field = page.getByRole("textbox", {
          name: uiText(projectDueDateMessages.label),
          exact: true,
        });
        await field.fill(day);
        await field.press("Enter");
        await waitForDone(page, projectDueDateMessages.saved, { count: jobsMoved });
      };

      await setDate(new RegExp(uiText(projectDueDateMessages.set)), `${year}-03-15`, 0);
      const first = (await readDates()).project;
      expect(first).not.toBeNull();

      const dialog = await openCreateJobDialog(page, project, ["app.json"]);
      await fillTitle(dialog, "Follows the project");
      await pickLocales(page, dialog, ["fr-FR"]);
      await submitCreateJob(dialog);
      await dialog.waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
      expect((await readDates()).jobs).toEqual([first]);
      const next = await openCreateJobDialog(page, project, ["app.json"]);
      const due = next.getByRole("button", { name: uiText(createJobDialogMessages.dueDateLabel) });
      expect(await due.textContent()).toContain("15");
      await due.click();
      await page
        .getByRole("dialog", { name: uiText(dateInputMessages.chooseDate) })
        .getByRole("button", { name: uiText(dateInputMessages.clear), exact: true })
        .click();
      await next
        .getByRole("button", { name: uiText(createJobDialogMessages.noDueDate), exact: true })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });

      // The job is finished or still open, depending on how fast the agent is: keep it open.
      await updateJobs(db, {
        set: { status: "waiting_for_review" },
        where: eq(schema.jobs.projectId, projectId),
      });
      await setDate(new RegExp(uiText(projectDueDateMessages.label)), `${year}-04-20`, 1);
      const moved = await readDates();
      expect(moved.project!.getTime()).toBeGreaterThan(first!.getTime());
      expect(moved.jobs).toEqual([moved.project]);

      await db
        .update(schema.projects)
        .set({ dueAt: new Date("2025-01-10T12:00:00Z") })
        .where(eq(schema.projects.id, projectId));
      await openProjects(page, slug);
      await projectsTable(page)
        .getByRole("row")
        .filter({ hasText: project.projectName })
        .locator('[data-slot="due-date"][data-urgency="overdue"]')
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey project.due.passed > manage.due.passed
  it(
    "warns about a due date in the past on a project and a new job, and saves both",
    async () => {
      const { page, identity, slug } = await signInNewAdmin();
      const project = await provisionNativeProjectFixture(identity, "Late E2E", {
        sourceLocale: "en-US",
        targetLocales: ["fr-FR"],
      });
      const { projectId } = project;
      await seedSourceFile(project, "app.json", [{ key: "hello", sourceText: "Hello", text: "" }]);
      const passed = (date: string) => uiText(dueDateMessages.passed, { date });

      await openPage(
        page,
        `${organizationProjectsPath(slug)}/${projectId}`,
        "page-project-overview",
      );
      await waitForSettledPage(page);
      await page
        .getByRole("button", { name: new RegExp(uiText(projectDueDateMessages.set)) })
        .click();
      const field = page.getByRole("textbox", {
        name: uiText(projectDueDateMessages.label),
        exact: true,
      });
      await field.fill("2025-03-15");
      await field.press("Enter");
      await page
        .getByText(passed("Mar 15, 2025"), { exact: true })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      const [saved] = await db
        .select({ dueAt: schema.projects.dueAt })
        .from(schema.projects)
        .where(eq(schema.projects.id, projectId));
      expect(saved!.dueAt?.toISOString()).toMatch(/^2025-03-1[56]T/);

      // A new job doesn't take over a date that has passed.
      const dialog = await openCreateJobDialog(page, project, ["app.json"]);
      await fillTitle(dialog, "Already late");
      await pickLocales(page, dialog, ["fr-FR"]);
      await pickDueDate(page, dialog, "2025-04-20");
      await dialog
        .getByText(passed("Apr 20, 2025"), { exact: true })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      await submitCreateJob(dialog);
      await dialog.waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
      const jobs = await db
        .select({ dueAt: schema.jobs.dueAt })
        .from(schema.jobs)
        .where(eq(schema.jobs.projectId, projectId));
      expect(jobs).toHaveLength(1);
      expect(jobs[0]!.dueAt?.toISOString()).toMatch(/^2025-04-2[01]T/);
    },
    TEST_TIMEOUT_MS,
  );
});
