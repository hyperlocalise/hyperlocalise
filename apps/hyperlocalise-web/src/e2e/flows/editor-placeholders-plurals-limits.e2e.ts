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
import { randomUUID } from "node:crypto";

import { and, eq } from "drizzle-orm";
import type { Locator, Page } from "playwright";
import type { MessageDescriptor } from "react-intl";
import { describe, expect, it, vi } from "vite-plus/test";

import { downloadTranslationsDialogMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/files/_components/download-translations-dialog.messages";
import { projectFileTreeContextMenuMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/files/_components/project-file-tree-context-menu.messages";
import { qaSettingsDialogMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/qa/_components/qa-project-settings-dialog.messages";
import { qaProjectMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/qa/qa-project.messages";
import { contentEditorQaSaveOverrideDialogMessages } from "@/components/content-editor/project-file/content-editor-qa-save-override-dialog.messages";
import { projectFileCatWorkspaceMessages } from "@/components/content-editor/project-file/project-file-content-editor-workspace.messages";
import {
  contentEditorEditorPanelMessages,
  contentEditorIntelligencePanelMessages,
  contentEditorQueuePanelMessages,
  contentEditorSideBySidePanelMessages,
  contentEditorTargetEditorMessages,
} from "@/components/content-editor/shared/content-editor.messages";
import { contentEditorPluralFormsMessages } from "@/components/content-editor/editor/content-editor-plural-forms.messages";
import { contentEditorViewTitleMessages } from "@/components/content-editor/workspace/views/content-editor-view-registry.messages";
import { qaMessages } from "@/components/qa/qa.messages";
import { db, schema } from "@/lib/database/client";
import { DEFAULT_QA_POLICY, type QaCheckPolicy } from "@/lib/qa/qa-policy";

import { e2eUrl, organizationPath } from "../constants";
import { getE2ePage, loginAsAdmin, useE2eBrowser } from "../fixtures/browser";
import {
  approveTranslation,
  chooseStringAction,
  editorRow,
  openContentEditor,
  openRow,
  provisionEditorFixture,
  readTranslations,
  SAVED,
  saveDraft,
  typeTranslation,
  filterQueue,
} from "../helpers/content-editor-fixture";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import { chooseFileAction, openFilesPage, readPlaywrightDownload } from "../helpers/project-files";
import {
  BACKGROUND_WORK,
  createApiKey,
  publicApiRequest,
  uploadSourceFile,
  waitForStrings,
} from "../helpers/public-api";
import { uiPattern, uiText } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 300_000;
const EDITOR_TIMEOUT_MS = 30_000;
const DOWNLOAD_TIMEOUT_MS = 60_000;
/** The most findings one row is expected to show here. */
const MAX_ROW_FINDINGS = 9;

const WELCOME_SOURCE = "Hello {name}, <b>welcome</b>";
const FAREWELL_SOURCE = "Goodbye {name}, <b>see you soon</b>";
const WELCOME_FR = "Bonjour {name}, <b>bienvenue</b>";

type ProjectSettings = { targetLocales?: string[]; qaPolicy?: Partial<QaCheckPolicy> };

/**
 * Signs in, makes a project and uploads a real JSON source file through the public API, so a
 * download is written from its bytes.
 */
async function provisionUploadedFile(
  source: Record<string, string>,
  settings: ProjectSettings = {},
) {
  const page = getE2ePage();
  await page.context().clearCookies();
  const identity = await loginAsAdmin(page);
  const project = await provisionNativeProjectFixture(identity, "Editor QA E2E", {
    targetLocales: settings.targetLocales ?? ["fr-FR"],
  });
  if (settings.qaPolicy) {
    await setQaPolicy(project.projectId, settings.qaPolicy);
  }
  const { secret } = await createApiKey(page, identity);
  const sourcePath = `locales/editor-qa-${randomUUID().slice(0, 8)}.json`;
  await uploadSourceFile(
    secret,
    project.projectId,
    sourcePath,
    `${JSON.stringify(source, null, 2)}\n`,
  );
  const strings = await waitForStrings(
    secret,
    project.projectId,
    sourcePath,
    Object.keys(source).length,
  );
  const keyIds = Object.fromEntries(strings.map((string) => [string.key, string.id]));
  return { page, project, sourcePath, keyIds, secret };
}

async function setQaPolicy(projectId: string, policy: Partial<QaCheckPolicy>) {
  await db
    .update(schema.projects)
    .set({ qaCheckPolicy: { ...DEFAULT_QA_POLICY, ...policy } })
    .where(eq(schema.projects.id, projectId));
}

/** The row's QA badge with this label, whatever number of findings it counts. */
function qaBadge(row: Locator, message: MessageDescriptor) {
  const names = Array.from({ length: MAX_ROW_FINDINGS }, (_, index) =>
    escapeRegExp(uiText(message, { count: index + 1 })),
  );
  return row.getByRole("button", { name: new RegExp(`^(?:${names.join("|")})$`) });
}

function escapeRegExp(text: string) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** The row's "checking" status, while it checks the text in it. */
function checking(row: Locator) {
  return row.getByRole("status", {
    name: uiText(contentEditorSideBySidePanelMessages.formatCheckLoading),
  });
}

/**
 * Waits for the check of text just typed to start, if it is not over already. A row keeps the
 * result for its earlier text until then.
 */
async function waitForCheckToStart(row: Locator) {
  await checking(row)
    .waitFor({ state: "visible", timeout: 2_000 })
    .catch(() => undefined);
}

/** Waits for the row to report no blocking finding for the text just typed. */
async function expectNoBlockingFinding(row: Locator) {
  await waitForCheckToStart(row);
  await row
    .getByRole("button", { name: uiText(contentEditorSideBySidePanelMessages.qaStatusClear) })
    .or(qaBadge(row, contentEditorSideBySidePanelMessages.formatCheckWarn))
    .waitFor({ timeout: EDITOR_TIMEOUT_MS });
  expect(await qaBadge(row, contentEditorSideBySidePanelMessages.formatCheckFail).count()).toBe(0);
}

/** Types a translation and waits for the row to report a blocking finding for it. */
/**
 * Shows a plural row's whole ICU message, so a test can type one. Plural rows open on one field
 * per form, and the choice is the row's own state: a row drawn again opens on the fields.
 */
async function showIcu(row: Locator) {
  await openRow(row);
  await row
    .getByRole("radio", { name: uiText(contentEditorPluralFormsMessages.rawView), exact: true })
    .click({ timeout: EDITOR_TIMEOUT_MS });
}

async function typeFailingTranslation(page: Page, row: Locator, text: string) {
  await typeTranslation(page, row, text);
  // Save once the check of the typed text is in: a check that ends after the save replaces the
  // reason for the refusal with its own result.
  await waitForCheckToStart(row);
  await qaBadge(row, contentEditorSideBySidePanelMessages.formatCheckFail).waitFor({
    timeout: EDITOR_TIMEOUT_MS,
  });
}

/** The dialog that offers to save past blocking QA findings. */
function overrideDialog(page: Page) {
  return page.getByRole("alertdialog").filter({
    hasText: uiText(contentEditorQaSaveOverrideDialogMessages.title),
  });
}

/** Saves the open row as a draft and waits for the Save with QA errors? dialog. */
async function saveIntoOverrideDialog(page: Page, row: Locator) {
  await chooseStringAction(page, row, contentEditorEditorPanelMessages.draftAction);
  const dialog = overrideDialog(page);
  await dialog.waitFor({ state: "visible", timeout: EDITOR_TIMEOUT_MS });
  return dialog;
}

async function keepEditing(page: Page, dialog: Locator) {
  await dialog
    .getByRole("button", { name: uiText(contentEditorQaSaveOverrideDialogMessages.cancel) })
    .click();
  await dialog.waitFor({ state: "hidden" });
  await page
    .getByText(uiPattern(projectFileCatWorkspaceMessages.qaBlockedSave))
    .first()
    .waitFor({ state: "visible", timeout: EDITOR_TIMEOUT_MS });
}

async function saveAnyway(dialog: Locator) {
  await dialog
    .getByRole("button", { name: uiText(contentEditorQaSaveOverrideDialogMessages.confirm) })
    .click();
  await dialog.waitFor({ state: "hidden" });
}

/** Saves the open row and waits for the editor to refuse it as Must fix. */
async function expectMustFixRefusal(page: Page, row: Locator) {
  await chooseStringAction(page, row, contentEditorEditorPanelMessages.draftAction);
  await page
    .getByText(uiPattern(projectFileCatWorkspaceMessages.qaMustFixSave))
    .first()
    .waitFor({ state: "visible", timeout: EDITOR_TIMEOUT_MS });
  expect(await overrideDialog(page).count()).toBe(0);
}

async function readDownload(page: Page, button: Locator) {
  const [download] = await Promise.all([
    page.waitForEvent("download", { timeout: DOWNLOAD_TIMEOUT_MS }),
    button.click(),
  ]);
  return (await readPlaywrightDownload(download)).toString("utf8");
}

/**
 * Downloads one language of a file from the Files page, as text. With `approvedOnly`, strings
 * without an approved translation fall back to their source.
 */
async function downloadFile(
  page: Page,
  project: Parameters<typeof openFilesPage>[1],
  sourcePath: string,
  locale: string,
  { approvedOnly = false }: { approvedOnly?: boolean } = {},
) {
  await openFilesPage(page, project, sourcePath);
  await chooseFileAction(page, sourcePath, projectFileTreeContextMenuMessages.download);
  const dialog = page.getByRole("dialog", {
    name: uiText(downloadTranslationsDialogMessages.title),
  });
  await dialog.getByRole("radio", { name: locale, exact: true }).check();
  if (approvedOnly) {
    await dialog
      .getByRole("checkbox", { name: uiText(downloadTranslationsDialogMessages.approvedOnly) })
      .check();
  }
  const text = await readDownload(
    page,
    dialog.getByRole("button", {
      name: uiText(downloadTranslationsDialogMessages.download),
      exact: true,
    }),
  );
  await dialog.waitFor({ state: "hidden" });
  return text;
}

/** Runs the project's QA scan from its QA page and waits for a finding of this type on a string. */
async function runQaScan(
  page: Page,
  project: Parameters<typeof openFilesPage>[1],
  translationKeyId: string,
  checkType: string,
) {
  await page.goto(
    e2eUrl(organizationPath(project.organizationSlug, `/projects/${project.projectId}/qa`)),
    { waitUntil: "domcontentloaded", timeout: 60_000 },
  );
  await page
    .getByRole("button", { name: uiText(qaProjectMessages.run) })
    .first()
    .click({ timeout: EDITOR_TIMEOUT_MS });
  await vi.waitFor(async () => {
    const findings = await db
      .select({
        checkType: schema.translationQaFindings.checkType,
        runStatus: schema.translationQaRuns.status,
      })
      .from(schema.translationQaFindings)
      .innerJoin(
        schema.translationQaRuns,
        eq(schema.translationQaRuns.id, schema.translationQaFindings.runId),
      )
      .where(
        and(
          eq(schema.translationQaFindings.projectId, project.projectId),
          eq(schema.translationQaFindings.translationKeyId, translationKeyId),
        ),
      );
    expect(findings).toContainEqual({ checkType, runStatus: "succeeded" });
  }, BACKGROUND_WORK);
}

/**
 * Shows only the strings with findings from the last QA scan: of every check, or of the one
 * check whose label is given.
 */
async function filterQaIssues(
  page: Page,
  check: MessageDescriptor = contentEditorQueuePanelMessages.filterSubmenuAll,
) {
  await filterQueue(page, contentEditorQueuePanelMessages.filterQaIssues, uiText(check));
}

async function readQaPolicy(projectId: string) {
  const [project] = await db
    .select({ qaCheckPolicy: schema.projects.qaCheckPolicy })
    .from(schema.projects)
    .where(eq(schema.projects.id, projectId));
  return project?.qaCheckPolicy;
}

/** Sets one check's level on the project's QA settings, as a manager does, and saves it. */
async function setQaCheckLevelInSettings(
  page: Page,
  project: Parameters<typeof openFilesPage>[1],
  check: MessageDescriptor,
  level: MessageDescriptor,
) {
  await page.goto(
    e2eUrl(organizationPath(project.organizationSlug, `/projects/${project.projectId}/qa`)),
    { waitUntil: "domcontentloaded", timeout: 60_000 },
  );
  await page
    .getByRole("button", { name: uiText(qaProjectMessages.openSettings) })
    .first()
    .click({ timeout: EDITOR_TIMEOUT_MS });
  const dialog = page.getByRole("dialog", { name: uiText(qaSettingsDialogMessages.title) });
  await dialog
    .getByRole("group", {
      name: uiText(qaSettingsDialogMessages.levelLabel, { check: uiText(check) }),
    })
    .getByRole("button", { name: uiText(level), exact: true })
    .click({ timeout: EDITOR_TIMEOUT_MS });
  await dialog.getByRole("button", { name: uiText(qaProjectMessages.saveSettings) }).click();
  await dialog.waitFor({ state: "hidden", timeout: EDITOR_TIMEOUT_MS });
}

/** Sets the open row's character limit from the Key details panel, as a manager does. */
async function setCharacterLimit(page: Page, row: Locator, maxLength: number) {
  await openRow(row);
  const edit = page.getByRole("button", {
    name: uiText(contentEditorIntelligencePanelMessages.maxLengthEdit),
  });
  // Clicking the tab of a panel that is already open tucks it into its rail, so open Key details
  // only when it is not open yet (a second limit in the same test).
  const keyDetailsOpen = await page.evaluate(() => {
    const tab = document.querySelector<HTMLElement>('[data-tab][data-tab-id="key"]');
    const tabset = tab?.closest("[data-tabset-id]");
    return Boolean(
      tab?.hasAttribute("data-tab-selected") && !tabset?.hasAttribute("data-tabset-collapsed"),
    );
  });
  if (!keyDetailsOpen) {
    await page
      .getByRole("tab", { name: uiPattern(contentEditorViewTitleMessages.key) })
      .click({ timeout: EDITOR_TIMEOUT_MS });
  }
  await edit.click({ timeout: EDITOR_TIMEOUT_MS });
  const input = page.getByRole("spinbutton", {
    name: uiText(contentEditorIntelligencePanelMessages.maxLengthTitle),
  });
  await input.fill(String(maxLength));
  await input.press("Enter");
  await input.waitFor({ state: "hidden", timeout: EDITOR_TIMEOUT_MS });
}

async function readMaxLength(translationKeyId: string) {
  const [key] = await db
    .select({ maxLength: schema.projectTranslationKeys.maxLength })
    .from(schema.projectTranslationKeys)
    .where(eq(schema.projectTranslationKeys.id, translationKeyId));
  return key?.maxLength ?? null;
}

/** The character meter's label for this count against a limit. */
function characterMeter(page: Page, count: number, maxLength: number) {
  return page
    .getByLabel(uiText(contentEditorTargetEditorMessages.characterCountAria, { count, maxLength }))
    .first();
}

describe("placeholders and tags in the editor", () => {
  useE2eBrowser();

  it(
    "saves a translation that keeps them, with no finding, and downloads the same tokens",
    async () => {
      const { page, project, sourcePath } = await provisionUploadedFile({
        welcome: WELCOME_SOURCE,
      });
      await openContentEditor(page, project, sourcePath);
      const row = editorRow(page, "Hello");

      await typeTranslation(page, row, WELCOME_FR);
      await expectNoBlockingFinding(row);
      await chooseStringAction(page, row, contentEditorEditorPanelMessages.draftAction);
      await vi.waitFor(async () => {
        expect(await readTranslations(project.projectId)).toEqual({
          welcome: { text: WELCOME_FR, status: "draft" },
        });
      }, SAVED);
      expect(await overrideDialog(page).count()).toBe(0);

      await approveTranslation(row);
      await vi.waitFor(async () => {
        expect((await readTranslations(project.projectId)).welcome?.status).toBe("approved");
      }, SAVED);

      const downloaded = JSON.parse(
        await downloadFile(page, project, sourcePath, "fr-FR", { approvedOnly: true }),
      );
      expect(downloaded).toEqual({ welcome: WELCOME_FR });
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "asks before saving a dropped placeholder, and keeps the finding after Save anyway",
    async () => {
      const { page, project, sourcePath, keyIds } = await provisionUploadedFile({
        welcome: WELCOME_SOURCE,
      });
      const dropped = "Bonjour, <b>bienvenue</b>";
      await openContentEditor(page, project, sourcePath);
      const row = editorRow(page, "Hello");

      await typeFailingTranslation(page, row, dropped);
      let dialog = await saveIntoOverrideDialog(page, row);
      // The finding names the placeholder the translation lost.
      expect(await dialog.textContent()).toContain("name");
      await keepEditing(page, dialog);
      expect(await readTranslations(project.projectId)).toEqual({});

      dialog = await saveIntoOverrideDialog(page, row);
      await saveAnyway(dialog);
      await vi.waitFor(async () => {
        expect(await readTranslations(project.projectId)).toEqual({
          welcome: { text: dropped, status: "draft" },
        });
      }, SAVED);

      await runQaScan(page, project, keyIds.welcome!, "placeholder_mismatch");
      await openContentEditor(page, project, sourcePath);
      await qaBadge(row, contentEditorSideBySidePanelMessages.formatCheckFail).waitFor({
        timeout: EDITOR_TIMEOUT_MS,
      });
      await filterQaIssues(page);
      await row.waitFor({ state: "visible", timeout: EDITOR_TIMEOUT_MS });
      expect(await page.locator("[data-segment-row]").count()).toBe(1);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "flags a wrong placeholder and broken markup, and still writes a well-formed file",
    async () => {
      const { page, project, sourcePath } = await provisionUploadedFile({
        welcome: WELCOME_SOURCE,
        farewell: FAREWELL_SOURCE,
      });
      await openContentEditor(page, project, sourcePath);

      // A placeholder renamed in translation.
      const welcome = editorRow(page, "Hello");
      await typeFailingTranslation(page, welcome, "Bonjour {nom}, <b>bienvenue</b>");
      await keepEditing(page, await saveIntoOverrideDialog(page, welcome));
      expect(await readTranslations(project.projectId)).toEqual({});
      // Fixing it saves at once.
      await saveDraft(page, welcome, WELCOME_FR);
      await vi.waitFor(async () => {
        expect(await readTranslations(project.projectId)).toEqual({
          welcome: { text: WELCOME_FR, status: "draft" },
        });
      }, SAVED);

      // A tag opened and never closed, then tags closed in the wrong order.
      const farewell = editorRow(page, "Goodbye");
      await typeFailingTranslation(page, farewell, "Au revoir {name}, <b>à bientôt</i></b>");
      await keepEditing(page, await saveIntoOverrideDialog(page, farewell));
      const unclosed = "Au revoir {name}, <b>à bientôt";
      await typeFailingTranslation(page, farewell, unclosed);
      await saveAnyway(await saveIntoOverrideDialog(page, farewell));
      await vi.waitFor(async () => {
        expect((await readTranslations(project.projectId)).farewell).toEqual({
          text: unclosed,
          status: "draft",
        });
      }, SAVED);

      const downloaded = await downloadFile(page, project, sourcePath, "fr-FR");
      const parsed = JSON.parse(downloaded) as Record<string, unknown>;
      expect(Object.keys(parsed).sort()).toEqual(["farewell", "welcome"]);
      expect(parsed.welcome).toBe(WELCOME_FR);
      expect(typeof parsed.farewell).toBe("string");
    },
    TEST_TIMEOUT_MS,
  );
});

describe("whitespace and ending punctuation", () => {
  useE2eBrowser();

  const BACK_SOURCE = "Welcome back.";
  const BACK = { back: BACK_SOURCE };

  it(
    "warns about a leading space and different ending punctuation without blocking the save",
    async () => {
      // No QA settings on the project: the default policy.
      const { page, project, sourcePath } = await provisionUploadedFile(BACK);
      await openContentEditor(page, project, sourcePath);
      const row = editorRow(page, "Welcome back");

      const spaced = " Bon retour";
      await typeTranslation(page, row, spaced);
      await waitForCheckToStart(row);
      await qaBadge(row, contentEditorSideBySidePanelMessages.formatCheckWarn).waitFor({
        timeout: EDITOR_TIMEOUT_MS,
      });
      expect(await qaBadge(row, contentEditorSideBySidePanelMessages.formatCheckFail).count()).toBe(
        0,
      );
      await chooseStringAction(page, row, contentEditorEditorPanelMessages.draftAction);
      await vi.waitFor(async () => {
        expect(await readTranslations(project.projectId)).toEqual({
          back: { text: spaced, status: "draft" },
        });
      }, SAVED);
      expect(await overrideDialog(page).count()).toBe(0);

      // Trailing non-space whitespace (trailing regular spaces are intentionally ignored by segmentvalidate).
      const trailing = "Bon retour.\n";
      await typeTranslation(page, row, trailing);
      await waitForCheckToStart(row);
      await qaBadge(row, contentEditorSideBySidePanelMessages.formatCheckWarn).waitFor({
        timeout: EDITOR_TIMEOUT_MS,
      });
      expect(await qaBadge(row, contentEditorSideBySidePanelMessages.formatCheckFail).count()).toBe(
        0,
      );
      await chooseStringAction(page, row, contentEditorEditorPanelMessages.draftAction);
      await vi.waitFor(async () => {
        expect(await readTranslations(project.projectId)).toEqual({
          back: { text: trailing, status: "draft" },
        });
      }, SAVED);
      expect(await overrideDialog(page).count()).toBe(0);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "still asks before saving broken markup in the same default project",
    async () => {
      const { page, project, sourcePath } = await provisionUploadedFile({
        ...BACK,
        welcome: WELCOME_SOURCE,
      });
      await openContentEditor(page, project, sourcePath);
      const row = editorRow(page, "Hello");

      // Whitespace is a warning now; that did not lower format, so an unclosed tag still blocks.
      await typeFailingTranslation(page, row, "Bonjour {name}, <b>bienvenue");
      await keepEditing(page, await saveIntoOverrideDialog(page, row));
      expect(await readTranslations(project.projectId)).toEqual({});
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "refuses a leading space in the editor and the public API when whitespace is Must fix",
    async () => {
      const { page, project, sourcePath, keyIds, secret } = await provisionUploadedFile(BACK, {
        qaPolicy: {
          whitespace_mismatch: { enabled: true, severity: "error", dismissible: false },
        },
      });
      const spaced = " Bon retour.";

      const refused = await publicApiRequest(
        secret,
        `/v1/projects/${project.projectId}/strings/${keyIds.back}/translations/fr-FR`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text: spaced, status: "draft" }),
        },
      );
      expect(refused.status).toBe(422);
      expect(await refused.json()).toMatchObject({ error: "qa_must_fix_failed" });
      expect(await readTranslations(project.projectId)).toEqual({});

      await openContentEditor(page, project, sourcePath);
      const row = editorRow(page, "Welcome back");
      await typeFailingTranslation(page, row, spaced);
      await expectMustFixRefusal(page, row);
      expect(await readTranslations(project.projectId)).toEqual({});
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "lists the leading space as a whitespace finding after a QA scan, under its own filter",
    async () => {
      const { page, project, sourcePath, keyIds } = await provisionUploadedFile({
        ...BACK,
        welcome: WELCOME_SOURCE,
      });
      await openContentEditor(page, project, sourcePath);
      const back = editorRow(page, "Welcome back");
      await saveDraft(page, back, " Bon retour.");
      await vi.waitFor(async () => {
        expect((await readTranslations(project.projectId)).back?.text).toBe(" Bon retour.");
      }, SAVED);
      const welcome = editorRow(page, "Hello");
      await saveDraft(page, welcome, WELCOME_FR);
      await vi.waitFor(async () => {
        expect((await readTranslations(project.projectId)).welcome?.text).toBe(WELCOME_FR);
      }, SAVED);

      await runQaScan(page, project, keyIds.back!, "whitespace_mismatch");
      const [finding] = await db
        .select({
          severity: schema.translationQaFindings.severity,
          status: schema.translationQaFindings.status,
        })
        .from(schema.translationQaFindings)
        .where(
          and(
            eq(schema.translationQaFindings.translationKeyId, keyIds.back!),
            eq(schema.translationQaFindings.checkType, "whitespace_mismatch"),
          ),
        );
      expect(finding).toEqual({ severity: "warning", status: "open" });

      await openContentEditor(page, project, sourcePath);
      await filterQaIssues(page, qaMessages.whitespace_mismatch);
      await back.waitFor({ state: "visible", timeout: EDITOR_TIMEOUT_MS });
      expect(await page.locator("[data-segment-row]").count()).toBe(1);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "asks before saving a leading space once a manager makes whitespace blocking",
    async () => {
      const { page, project, sourcePath } = await provisionUploadedFile(BACK);
      await setQaCheckLevelInSettings(
        page,
        project,
        qaMessages.whitespace_mismatch,
        qaSettingsDialogMessages.levelBlocking,
      );
      await vi.waitFor(async () => {
        expect((await readQaPolicy(project.projectId))?.whitespace_mismatch).toMatchObject({
          enabled: true,
          severity: "error",
        });
      }, SAVED);

      await openContentEditor(page, project, sourcePath);
      const row = editorRow(page, "Welcome back");
      await typeFailingTranslation(page, row, " Bon retour.");
      await keepEditing(page, await saveIntoOverrideDialog(page, row));
      expect(await readTranslations(project.projectId)).toEqual({});
    },
    TEST_TIMEOUT_MS,
  );
});

describe("placeholders used more or fewer times than in the source", () => {
  useE2eBrowser();

  const REPEATED = "Bonjour {name} {name}, <b>bienvenue</b>";
  const INVITED_SOURCE = "{name} invited {name}'s team";
  const PLURAL_SOURCE = "{count, plural, one {{name} has # item} other {{name} has # items}}";
  const PLURAL_POLISH =
    "{count, plural, one {{name} ma # element} few {{name} ma # elementy} many {{name} ma # elementów} other {{name} ma # elementu}}";
  const PLURAL_POLISH_REPEATED_FEW =
    "{count, plural, one {{name} ma # element} few {{name} i {name} mają # elementy} many {{name} ma # elementów} other {{name} ma # elementu}}";

  it(
    "asks before saving a repeated placeholder, and the QA scan lists it after Save anyway",
    async () => {
      const { page, project, sourcePath, keyIds } = await provisionUploadedFile({
        welcome: WELCOME_SOURCE,
      });
      await openContentEditor(page, project, sourcePath);
      const row = editorRow(page, "Hello");

      await typeFailingTranslation(page, row, REPEATED);
      let dialog = await saveIntoOverrideDialog(page, row);
      // The finding names the placeholder used twice.
      expect(await dialog.textContent()).toContain("{name}");
      await keepEditing(page, dialog);
      expect(await readTranslations(project.projectId)).toEqual({});

      dialog = await saveIntoOverrideDialog(page, row);
      await saveAnyway(dialog);
      await vi.waitFor(async () => {
        expect(await readTranslations(project.projectId)).toEqual({
          welcome: { text: REPEATED, status: "draft" },
        });
      }, SAVED);

      await runQaScan(page, project, keyIds.welcome!, "placeholder_mismatch");
      await openContentEditor(page, project, sourcePath);
      await qaBadge(row, contentEditorSideBySidePanelMessages.formatCheckFail).waitFor({
        timeout: EDITOR_TIMEOUT_MS,
      });
      await filterQaIssues(page);
      await row.waitFor({ state: "visible", timeout: EDITOR_TIMEOUT_MS });
      expect(await page.locator("[data-segment-row]").count()).toBe(1);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "flags a translation that drops one of two uses of a placeholder",
    async () => {
      const { page, project, sourcePath } = await provisionUploadedFile({
        invited: INVITED_SOURCE,
      });
      await openContentEditor(page, project, sourcePath);
      const row = editorRow(page, "invited");

      await typeFailingTranslation(page, row, "{name} a invité l'équipe");
      const dialog = await saveIntoOverrideDialog(page, row);
      expect(await dialog.textContent()).toContain("{name}");
      await keepEditing(page, dialog);
      expect(await readTranslations(project.projectId)).toEqual({});
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "flags a placeholder repeated inside one plural form, and accepts it once in every form",
    async () => {
      const { page, project, sourcePath } = await provisionUploadedFile(
        { items: PLURAL_SOURCE },
        { targetLocales: ["pl-PL"] },
      );
      const readPolish = () => readTranslations(project.projectId, "pl-PL");
      await openContentEditor(page, project, sourcePath, undefined, "pl-PL");
      const row = editorRow(page, "has");

      // {name} twice in `few` only.
      await showIcu(row);
      await typeFailingTranslation(page, row, PLURAL_POLISH_REPEATED_FEW);
      const dialog = await saveIntoOverrideDialog(page, row);
      expect(await dialog.textContent()).toContain("{name}");
      await keepEditing(page, dialog);
      expect(await readPolish()).toEqual({});

      // Polish has four forms where English has two; {name} once in each is correct.
      await showIcu(row);
      await typeTranslation(page, row, PLURAL_POLISH);
      await expectNoBlockingFinding(row);
      await chooseStringAction(page, row, contentEditorEditorPanelMessages.draftAction);
      await vi.waitFor(async () => {
        expect(await readPolish()).toEqual({ items: { text: PLURAL_POLISH, status: "draft" } });
      }, SAVED);
      expect(await overrideDialog(page).count()).toBe(0);
      await approveTranslation(row);
      await vi.waitFor(async () => {
        expect((await readPolish()).items?.status).toBe("approved");
      }, SAVED);

      const downloaded = JSON.parse(
        await downloadFile(page, project, sourcePath, "pl-PL", { approvedOnly: true }),
      );
      expect(downloaded).toEqual({ items: PLURAL_POLISH });
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "refuses a repeated placeholder in the editor and the public API when it is Must fix",
    async () => {
      const { page, project, sourcePath, keyIds, secret } = await provisionUploadedFile(
        { welcome: WELCOME_SOURCE },
        {
          qaPolicy: {
            placeholder_mismatch: { enabled: true, severity: "error", dismissible: false },
          },
        },
      );

      const refused = await publicApiRequest(
        secret,
        `/v1/projects/${project.projectId}/strings/${keyIds.welcome}/translations/fr-FR`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text: REPEATED, status: "draft" }),
        },
      );
      expect(refused.status).toBe(422);
      expect(await refused.json()).toMatchObject({ error: "qa_must_fix_failed" });
      expect(await readTranslations(project.projectId)).toEqual({});

      await openContentEditor(page, project, sourcePath);
      const row = editorRow(page, "Hello");
      await typeFailingTranslation(page, row, REPEATED);
      await expectMustFixRefusal(page, row);
      expect(await readTranslations(project.projectId)).toEqual({});
    },
    TEST_TIMEOUT_MS,
  );
});

describe("ICU plurals in the editor", () => {
  useE2eBrowser();

  const SOURCE = "{count, plural, one {# item} other {# items}}";
  const POLISH =
    "{count, plural, one {# element} few {# elementy} many {# elementów} other {# elementu}}";

  it(
    "needs every form the language uses, refuses broken ICU, and downloads valid ICU",
    async () => {
      const { page, project, sourcePath } = await provisionUploadedFile(
        { items: SOURCE },
        {
          targetLocales: ["pl-PL"],
          // Broken ICU must never be saved, so it cannot reach a downloaded file.
          qaPolicy: { format: { enabled: true, severity: "error", dismissible: false } },
        },
      );
      const readPolish = () => readTranslations(project.projectId, "pl-PL");
      await openContentEditor(page, project, sourcePath, undefined, "pl-PL");
      const row = editorRow(page, "item");

      // Polish needs `few` and `many` where English has only `one` and `other`.
      await showIcu(row);
      await typeFailingTranslation(
        page,
        row,
        "{count, plural, one {# element} many {# elementów} other {# elementu}}",
      );
      await expectMustFixRefusal(page, row);
      expect(await readPolish()).toEqual({});

      // An unclosed plural.
      await showIcu(row);
      await typeFailingTranslation(page, row, "{count, plural, one {# element}");
      await expectMustFixRefusal(page, row);
      expect(await readPolish()).toEqual({});

      await showIcu(row);
      await typeTranslation(page, row, POLISH);
      await expectNoBlockingFinding(row);
      await chooseStringAction(page, row, contentEditorEditorPanelMessages.draftAction);
      await vi.waitFor(async () => {
        expect(await readPolish()).toEqual({ items: { text: POLISH, status: "draft" } });
      }, SAVED);
      await approveTranslation(row);
      await vi.waitFor(async () => {
        expect((await readPolish()).items?.status).toBe("approved");
      }, SAVED);

      const downloaded = JSON.parse(
        await downloadFile(page, project, sourcePath, "pl-PL", { approvedOnly: true }),
      );
      expect(downloaded).toEqual({ items: POLISH });
    },
    TEST_TIMEOUT_MS,
  );
});

describe("character limits in the editor", () => {
  useE2eBrowser();

  it(
    "counts against a limit a manager sets, flags a longer translation, and rechecks approved ones",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const identity = await loginAsAdmin(page);
      const approved = "Livraison gratuite !";
      expect(approved).toHaveLength(20);
      const { project, file } = await provisionEditorFixture(identity, [
        { key: "cta.subscribe", sourceText: "Subscribe to our newsletter", text: "S'abonner" },
        {
          key: "promo.shipping",
          sourceText: "Free shipping on all orders",
          text: approved,
          status: "approved",
        },
      ]);
      await openContentEditor(page, project, file.sourcePath);
      const subscribe = editorRow(page, "Subscribe to our newsletter");

      await setCharacterLimit(page, subscribe, 20);
      await vi.waitFor(async () => {
        expect(await readMaxLength(file.keyIds["cta.subscribe"]!)).toBe(20);
      }, SAVED);

      const tooLong = "Abonnez-vous dès ce soir!";
      expect(tooLong).toHaveLength(25);
      await typeFailingTranslation(page, subscribe, tooLong);
      await characterMeter(page, 25, 20).waitFor({ timeout: EDITOR_TIMEOUT_MS });
      // The character limit is Must fix by default: no Save with QA errors? dialog.
      await expectMustFixRefusal(page, subscribe);
      expect((await readTranslations(project.projectId))["cta.subscribe"]).toEqual({
        text: "S'abonner",
        status: "needs_review",
      });

      const fits = "Abonnez-vous ce soir";
      expect(fits).toHaveLength(20);
      await typeTranslation(page, subscribe, fits);
      await characterMeter(page, 20, 20).waitFor({ timeout: EDITOR_TIMEOUT_MS });
      await expectNoBlockingFinding(subscribe);
      await chooseStringAction(page, subscribe, contentEditorEditorPanelMessages.draftAction);
      await vi.waitFor(async () => {
        expect((await readTranslations(project.projectId))["cta.subscribe"]).toEqual({
          text: fits,
          status: "draft",
        });
      }, SAVED);
      expect(await overrideDialog(page).count()).toBe(0);

      // A limit lowered under a translation that was already approved flags that string.
      const shipping = editorRow(page, "Free shipping on all orders");
      await setCharacterLimit(page, shipping, 15);
      await vi.waitFor(async () => {
        expect(await readMaxLength(file.keyIds["promo.shipping"]!)).toBe(15);
      }, SAVED);
      await openContentEditor(page, project, file.sourcePath);
      await qaBadge(shipping, contentEditorSideBySidePanelMessages.formatCheckFail).waitFor({
        timeout: EDITOR_TIMEOUT_MS,
      });
      expect((await readTranslations(project.projectId))["promo.shipping"]).toEqual({
        text: approved,
        status: "approved",
      });
    },
    TEST_TIMEOUT_MS,
  );
});
