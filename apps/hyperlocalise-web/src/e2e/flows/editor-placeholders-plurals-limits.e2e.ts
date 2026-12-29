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

import { contentEditorQueueFilterCategoryMessages } from "@/packages/content-editor/filtering-strings/filter-categories.messages";
import { downloadTranslationsDialogMessages } from "@/packages/files/downloading-files/download-translations-dialog.messages";
import { projectFileTreeContextMenuMessages } from "@/packages/files/browsing-files/project-file-tree-context-menu.messages";
import { qaSettingsDialogMessages } from "@/packages/qa/setting-checks/qa-settings-dialog.messages";
import { qaProjectMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/qa/qa-project.messages";
import { contentEditorQaSaveOverrideDialogMessages } from "@/components/content-editor/project-file/content-editor-qa-save-override-dialog.messages";
import { projectFileCatWorkspaceMessages } from "@/components/content-editor/project-file/project-file-content-editor-workspace.messages";
import { translationActionsMessages } from "../../packages/content-editor/writing-translations/translation-actions.messages";
import { filterNameMessages } from "../../packages/content-editor/filtering-strings/filter-names.messages";
import { rowChecksMessages } from "../../packages/content-editor/showing-checks/row-checks.messages";
import { lengthLimitMessages } from "../../packages/content-editor/changing-strings/length-limit.messages";
import { characterMeterMessages } from "../../packages/strings/describing-strings/character-meter.messages";
import { pluralSuggestionCoverageMessages } from "@/packages/content-editor/reusing-translations/plural-suggestion-coverage.messages";
import { contentEditorPluralFormsMessages } from "@/packages/content-editor/translating-plurals/plural-forms.messages";
import { contentEditorViewTitleMessages } from "@/packages/content-editor/arranging-panels/panels.messages";
import { qaCheckMessages } from "@/packages/qa/setting-checks/qa-check-label.messages";
import { db, schema } from "@/lib/database/client";
import { DEFAULT_QA_POLICY, type QaCheckPolicy } from "@/packages/qa/setting-checks/qa-policy";

import { e2eUrl, organizationPath } from "../constants";
import { getE2ePage, loginAsAdmin, useE2eBrowser } from "../fixtures/browser";
import {
  approveButton,
  approveTranslation,
  chooseStringAction,
  editorRow,
  openContentEditor,
  openRow,
  pluralField,
  provisionEditorFixture,
  readTranslations,
  rowText,
  rowTextBox,
  SAVED,
  saveDraft,
  tickRows,
  typeTranslation,
  filterQueue,
} from "../helpers/content-editor-fixture";
import { expectNoBlockingFinding, setLimitOfSelected } from "../helpers/editor-actions";
import { openEditorTool, toolPanel } from "../helpers/editor-glossary-tm-fixture";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import { attachMemory, seedMemory, seedMemoryEntries } from "../helpers/library-fixture";
import {
  chooseApprovedOnly,
  chooseFileAction,
  openFilesPage,
  readPlaywrightDownload,
} from "../helpers/project-files";
import { chooseProperty } from "../helpers/property-menu";
import {
  BACKGROUND_WORK,
  createApiKey,
  publicApiRequest,
  uploadSourceFile,
  waitForStrings,
} from "../helpers/public-api";
import { readRunFindings, runScan } from "../helpers/qa-findings-fixture";
import { chooseQaLevel, qaLevelField } from "../helpers/qa-findings-fixture";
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

/**
 * Signs in, makes a project and uploads an Android `strings.xml` through the public API. Waits
 * until ingest has written the plural forms `forms` of `<plurals name="plural">`, the target-only
 * ones included.
 */
async function provisionAndroidFile(
  xml: string,
  plural: string,
  forms: readonly string[],
  targetLocales: string[],
) {
  const page = getE2ePage();
  await page.context().clearCookies();
  const identity = await loginAsAdmin(page);
  const project = await provisionNativeProjectFixture(identity, "Editor plurals E2E", {
    targetLocales,
  });
  const { secret } = await createApiKey(page, identity);
  const sourcePath = `res/values-${randomUUID().slice(0, 8)}/strings.xml`;
  await uploadSourceFile(secret, project.projectId, sourcePath, xml, "strings.xml");
  await vi.waitFor(async () => {
    const keys = await db
      .select({ key: schema.projectTranslationKeys.key })
      .from(schema.projectTranslationKeys)
      .where(eq(schema.projectTranslationKeys.projectId, project.projectId));
    expect(keys.map(({ key }) => key)).toEqual(
      expect.arrayContaining(forms.map((form) => `${plural}.${form}`)),
    );
  }, BACKGROUND_WORK);
  return { page, project, sourcePath };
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
  return row.getByRole("button", { name: new RegExp(`^(?:${names.join("|")})(?:\\s|$)`) });
}

function escapeRegExp(text: string) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** The row's "checking" status, while it checks the text in it. */
function checking(row: Locator) {
  return row.getByRole("status", {
    name: uiText(rowChecksMessages.formatCheckLoading),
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

/** Opens a plural row and types each form into its own field, leaving the others as they are. */
async function fillPluralForms(row: Locator, forms: Record<string, string>) {
  await openRow(row);
  for (const [form, text] of Object.entries(forms)) {
    const field = pluralField(row, form);
    await field.click({ timeout: EDITOR_TIMEOUT_MS });
    await field.fill(text);
  }
}

/** Switches an open ICU plural row between its fields and its whole ICU message. */
async function choosePluralView(row: Locator, view: MessageDescriptor) {
  await row.getByRole("radio", { name: uiText(view), exact: true }).click({
    timeout: EDITOR_TIMEOUT_MS,
  });
}

async function typeFailingTranslation(page: Page, row: Locator, text: string) {
  await typeTranslation(page, row, text);
  // Save once the check of the typed text is in: a check that ends after the save replaces the
  // reason for the refusal with its own result.
  await waitForCheckToStart(row);
  await qaBadge(row, rowChecksMessages.formatCheckFail).waitFor({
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
  await chooseStringAction(page, row, translationActionsMessages.draftAction);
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
  await chooseStringAction(page, row, translationActionsMessages.draftAction);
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
  await chooseProperty(
    dialog,
    uiText(downloadTranslationsDialogMessages.targetLocaleLabel),
    locale,
  );
  if (approvedOnly) {
    await chooseApprovedOnly(dialog);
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

/** Runs the project's QA scan, and checks that it has a finding of this type on a string. */
async function runQaScan(
  page: Page,
  project: Parameters<typeof runScan>[1],
  key: string,
  checkType: string,
) {
  const run = await runScan(page, project);
  expect(await readRunFindings(run.id)).toContainEqual(expect.objectContaining({ key, checkType }));
}

/**
 * Shows only the strings with findings from the last QA scan: of every check, or of the one
 * check whose label is given.
 */
async function filterQaIssues(
  page: Page,
  check: MessageDescriptor = contentEditorQueueFilterCategoryMessages.any,
) {
  await filterQueue(page, filterNameMessages.filterQaIssues, uiText(check));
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
  await dialog.waitFor({ state: "visible", timeout: EDITOR_TIMEOUT_MS });
  await chooseQaLevel(qaLevelField(dialog, uiText(check)), level);
  await dialog.getByRole("button", { name: uiText(qaSettingsDialogMessages.saveSettings) }).click();
  await dialog.waitFor({ state: "hidden", timeout: EDITOR_TIMEOUT_MS });
}

/** Sets the open row's character limit from the Key details panel, as a manager does. */
async function setCharacterLimit(page: Page, row: Locator, maxLength: number) {
  await openRow(row);
  const edit = page.getByRole("button", {
    name: uiText(lengthLimitMessages.maxLengthEdit),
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
  const input = page.getByRole("textbox", {
    name: uiText(lengthLimitMessages.maxLengthTitle),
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
    .getByLabel(uiText(characterMeterMessages.characterCountAria, { count, maxLength }))
    .first();
}

describe("placeholders and tags in the editor", () => {
  useE2eBrowser();

  // @journey editor.placeholder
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
      await chooseStringAction(page, row, translationActionsMessages.draftAction);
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

  // @journey editor.placeholder.lost
  it(
    "asks before saving a dropped placeholder, and keeps the finding after Save anyway",
    async () => {
      const { page, project, sourcePath } = await provisionUploadedFile({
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

      await runQaScan(page, project, "welcome", "placeholder_mismatch");
      await openContentEditor(page, project, sourcePath);
      await qaBadge(row, rowChecksMessages.formatCheckFail).waitFor({
        timeout: EDITOR_TIMEOUT_MS,
      });
      await filterQaIssues(page);
      await row.waitFor({ state: "visible", timeout: EDITOR_TIMEOUT_MS });
      expect(await page.locator("[data-segment-row]").count()).toBe(1);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey editor.placeholder.lost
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

  // @journey qa.check.space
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
      await qaBadge(row, rowChecksMessages.formatCheckWarn).waitFor({
        timeout: EDITOR_TIMEOUT_MS,
      });
      expect(await qaBadge(row, rowChecksMessages.formatCheckFail).count()).toBe(0);
      await chooseStringAction(page, row, translationActionsMessages.draftAction);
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
      await qaBadge(row, rowChecksMessages.formatCheckWarn).waitFor({
        timeout: EDITOR_TIMEOUT_MS,
      });
      expect(await qaBadge(row, rowChecksMessages.formatCheckFail).count()).toBe(0);
      await chooseStringAction(page, row, translationActionsMessages.draftAction);
      await vi.waitFor(async () => {
        expect(await readTranslations(project.projectId)).toEqual({
          back: { text: trailing, status: "draft" },
        });
      }, SAVED);
      expect(await overrideDialog(page).count()).toBe(0);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey qa.settings.block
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

  // @journey qa.settings.must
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

  // @journey qa.check.space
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

      await runQaScan(page, project, "back", "whitespace_mismatch");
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
      await filterQaIssues(page, qaCheckMessages.whitespace_mismatch);
      // The row is there before the filter too, so wait for the other one to go.
      await vi.waitFor(async () => {
        expect(await page.locator("[data-segment-row]").count()).toBe(1);
      }, SAVED);
      await back.waitFor({ state: "visible", timeout: EDITOR_TIMEOUT_MS });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey qa.settings.block
  it(
    "asks before saving a leading space once a manager makes whitespace blocking",
    async () => {
      const { page, project, sourcePath } = await provisionUploadedFile(BACK);
      await setQaCheckLevelInSettings(
        page,
        project,
        qaCheckMessages.whitespace_mismatch,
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
  const PLURAL_POLISH_FORMS = {
    one: "{name} ma # element",
    few: "{name} ma # elementy",
    many: "{name} ma # elementów",
    other: "{name} ma # elementu",
  };

  // @journey editor.placeholder.lost
  it(
    "asks before saving a repeated placeholder, and the QA scan lists it after Save anyway",
    async () => {
      const { page, project, sourcePath } = await provisionUploadedFile({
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

      await runQaScan(page, project, "welcome", "placeholder_mismatch");
      await openContentEditor(page, project, sourcePath);
      await qaBadge(row, rowChecksMessages.formatCheckFail).waitFor({
        timeout: EDITOR_TIMEOUT_MS,
      });
      await filterQaIssues(page);
      await row.waitFor({ state: "visible", timeout: EDITOR_TIMEOUT_MS });
      expect(await page.locator("[data-segment-row]").count()).toBe(1);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey editor.placeholder.lost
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

  // @journey editor.placeholder.lost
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

      // {name} twice in `few` only, typed form by form.
      await fillPluralForms(row, PLURAL_POLISH_FORMS);
      await fillPluralForms(row, { few: "{name} i {name} mają # elementy" });
      await waitForCheckToStart(row);
      await qaBadge(row, rowChecksMessages.formatCheckFail).waitFor({
        timeout: EDITOR_TIMEOUT_MS,
      });
      const dialog = await saveIntoOverrideDialog(page, row);
      expect(await dialog.textContent()).toContain("{name}");
      await keepEditing(page, dialog);
      expect(await readPolish()).toEqual({});

      // Polish has four forms where English has two; {name} once in each is correct.
      await fillPluralForms(row, PLURAL_POLISH_FORMS);
      await expectNoBlockingFinding(row);
      await chooseStringAction(page, row, translationActionsMessages.draftAction);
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

  // @journey qa.settings.must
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

  // @journey editor.plural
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
      await fillPluralForms(row, { one: "# element", many: "# elementów", other: "# elementu" });
      expect(await pluralField(row, "few").inputValue()).toBe("");
      await waitForCheckToStart(row);
      await qaBadge(row, rowChecksMessages.formatCheckFail).waitFor({
        timeout: EDITOR_TIMEOUT_MS,
      });
      await expectMustFixRefusal(page, row);
      expect(await readPolish()).toEqual({});

      // An unclosed plural.
      await showIcu(row);
      await typeFailingTranslation(page, row, "{count, plural, one {# element}");
      await expectMustFixRefusal(page, row);
      expect(await readPolish()).toEqual({});

      // Broken ICU stays in the ICU view; an empty translation opens on the fields again.
      await showIcu(row);
      await rowTextBox(row).click();
      await page.keyboard.press("ControlOrMeta+a");
      await page.keyboard.press("Backspace");
      await choosePluralView(row, contentEditorPluralFormsMessages.formsView);
      await fillPluralForms(row, {
        one: "# element",
        few: "# elementy",
        many: "# elementów",
        other: "# elementu",
      });
      await expectNoBlockingFinding(row);
      await chooseStringAction(page, row, translationActionsMessages.draftAction);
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

describe("plural forms, one field per form", () => {
  useE2eBrowser();

  const SOURCE = "{count, plural, one {# item} other {# items}}";

  // @journey editor.plural
  it(
    "translates into Polish form by form, switches to ICU and back, and downloads valid ICU",
    async () => {
      const { page, project, sourcePath } = await provisionUploadedFile(
        { items: SOURCE },
        { targetLocales: ["pl-PL"] },
      );
      const readPolish = () => readTranslations(project.projectId, "pl-PL");
      await openContentEditor(page, project, sourcePath, undefined, "pl-PL");
      const row = editorRow(page, "item");

      await fillPluralForms(row, { one: "# element", few: "# elementy" });
      // The ICU view shows what the fields hold, in CLDR order, with `other` kept for ICU.
      await choosePluralView(row, contentEditorPluralFormsMessages.rawView);
      expect(await rowText(row)).toBe("{count, plural, one {# element} few {# elementy} other {}}");
      await rowTextBox(row).click();
      await page.keyboard.press("ControlOrMeta+a");
      await page.keyboard.type(
        "{count, plural, one {# element} few {# elementy} other {# elementu}}",
      );
      // And the fields show what was typed in the ICU view.
      await choosePluralView(row, contentEditorPluralFormsMessages.formsView);
      expect(await pluralField(row, "one").inputValue()).toBe("# element");
      expect(await pluralField(row, "few").inputValue()).toBe("# elementy");
      expect(await pluralField(row, "many").inputValue()).toBe("");
      expect(await pluralField(row, "other").inputValue()).toBe("# elementu");

      await fillPluralForms(row, { many: "# elementów" });
      const polish =
        "{count, plural, one {# element} few {# elementy} many {# elementów} other {# elementu}}";
      await expectNoBlockingFinding(row);
      await chooseStringAction(page, row, translationActionsMessages.draftAction);
      await vi.waitFor(async () => {
        expect(await readPolish()).toEqual({ items: { text: polish, status: "draft" } });
      }, SAVED);
      await approveTranslation(row);
      await vi.waitFor(async () => {
        expect((await readPolish()).items?.status).toBe("approved");
      }, SAVED);

      const downloaded = JSON.parse(
        await downloadFile(page, project, sourcePath, "pl-PL", { approvedOnly: true }),
      );
      expect(downloaded).toEqual({ items: polish });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey editor.plural.keep
  it(
    "fills the forms a memory match has, and keeps the text in the others",
    async () => {
      const { page, project, sourcePath } = await provisionUploadedFile(
        { items: SOURCE },
        { targetLocales: ["pl-PL"] },
      );
      // An English-shaped match: Polish also needs `few` and `many`.
      const memory = await seedMemory(project.organizationId);
      await seedMemoryEntries(
        memory.id,
        { [SOURCE]: "{count, plural, one {# element} other {# elementu}}" },
        "pl-PL",
      );
      await attachMemory(project, memory.id);

      await openContentEditor(page, project, sourcePath, undefined, "pl-PL");
      const row = editorRow(page, "item");
      await fillPluralForms(row, { few: "# elementy", many: "# elementów", other: "old text" });
      await openEditorTool(page, "tm");
      // The match says beforehand what it fills and what it leaves.
      const list = (forms: string[]) =>
        new Intl.ListFormat("en", { type: "conjunction", style: "narrow" }).format(forms);
      await toolPanel(page, "tm")
        .getByText(
          uiText(pluralSuggestionCoverageMessages.suggestionFillsSomeForms, {
            filled: list(["one", "other"]),
            missing: list(["few", "many"]),
          }),
          { exact: true },
        )
        .waitFor({ state: "visible", timeout: EDITOR_TIMEOUT_MS });
      // From inside a form's field, as people press it while they type.
      await pluralField(row, "one").click();
      await page.keyboard.press("Alt+Digit1");

      const forms = {
        one: "# element",
        few: "# elementy",
        many: "# elementów",
        other: "# elementu",
      };
      await vi.waitFor(async () => {
        for (const [form, text] of Object.entries(forms)) {
          expect(await pluralField(row, form).inputValue(), form).toBe(text);
        }
      }, SAVED);
      await expectNoBlockingFinding(row);
      await chooseStringAction(page, row, translationActionsMessages.draftAction);
      await vi.waitFor(async () => {
        expect(await readTranslations(project.projectId, "pl-PL")).toEqual({
          items: {
            text: "{count, plural, one {# element} few {# elementy} many {# elementów} other {# elementu}}",
            status: "draft",
          },
        });
      }, SAVED);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey editor.plural.arabic
  it(
    "translates into Arabic with all six forms in CLDR order",
    async () => {
      const { page, project, sourcePath } = await provisionUploadedFile(
        { items: SOURCE },
        { targetLocales: ["ar"] },
      );
      await openContentEditor(page, project, sourcePath, undefined, "ar");
      const row = editorRow(page, "item");

      // Filled out of order: the saved message follows CLDR order all the same.
      await fillPluralForms(row, {
        other: "# عنصر",
        zero: "لا عناصر",
        two: "عنصران",
        one: "عنصر واحد",
        many: "# عنصرًا",
        few: "# عناصر",
      });
      await expectNoBlockingFinding(row);
      await approveTranslation(row);
      const arabic =
        "{count, plural, zero {لا عناصر} one {عنصر واحد} two {عنصران} few {# عناصر} many {# عنصرًا} other {# عنصر}}";
      await vi.waitFor(async () => {
        expect(await readTranslations(project.projectId, "ar")).toEqual({
          items: { text: arabic, status: "approved" },
        });
      }, SAVED);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey editor.plural.exact
  it(
    "keeps an exact =0 form and text around a plural through save and download",
    async () => {
      const exactSource = "{count, plural, =0 {No items} one {# item} other {# items}}";
      const aroundSource = "You have {count, plural, one {# file} other {# files}} left";
      const { page, project, sourcePath } = await provisionUploadedFile(
        { exact: exactSource, around: aroundSource },
        { targetLocales: ["pl-PL"] },
      );
      const readPolish = () => readTranslations(project.projectId, "pl-PL");
      await openContentEditor(page, project, sourcePath, undefined, "pl-PL");

      // `=0` gets its own field, before the categories.
      const exact = editorRow(page, "No items");
      await fillPluralForms(exact, {
        "=0": "Brak elementów",
        one: "# element",
        few: "# elementy",
        many: "# elementów",
        other: "# elementu",
      });
      await approveTranslation(exact);
      const exactPolish =
        "{count, plural, =0 {Brak elementów} one {# element} few {# elementy} many {# elementów} other {# elementu}}";
      await vi.waitFor(async () => {
        expect((await readPolish()).exact).toEqual({ text: exactPolish, status: "approved" });
      }, SAVED);

      // Text around the plural keeps the whole ICU message in one box.
      const around = editorRow(page, "You have");
      await openRow(around);
      expect(await pluralField(around, "few").count()).toBe(0);
      const aroundPolish =
        "Zostało {count, plural, one {# plik} few {# pliki} many {# plików} other {# pliku}}";
      await typeTranslation(page, around, aroundPolish);
      await expectNoBlockingFinding(around);
      await approveTranslation(around);
      await vi.waitFor(async () => {
        expect((await readPolish()).around).toEqual({ text: aroundPolish, status: "approved" });
      }, SAVED);

      const downloaded = JSON.parse(
        await downloadFile(page, project, sourcePath, "pl-PL", { approvedOnly: true }),
      );
      expect(downloaded).toEqual({ exact: exactPolish, around: aroundPolish });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey editor.plural.missing
  it(
    "flags a placeholder dropped from one form on that form",
    async () => {
      const { page, project, sourcePath } = await provisionUploadedFile(
        { items: "{count, plural, one {{name} has # item} other {{name} has # items}}" },
        { targetLocales: ["pl-PL"] },
      );
      await openContentEditor(page, project, sourcePath, undefined, "pl-PL");
      const row = editorRow(page, "has");

      await fillPluralForms(row, {
        one: "{name} ma # element",
        few: "Ma # elementy",
        many: "{name} ma # elementów",
        other: "{name} ma # elementu",
      });
      const few = pluralField(row, "few");
      await vi.waitFor(async () => {
        expect(await few.getAttribute("aria-invalid")).toBe("true");
      }, SAVED);
      for (const form of ["one", "many", "other"]) {
        expect(await pluralField(row, form).getAttribute("aria-invalid")).toBe("false");
      }
      await row
        .getByText(
          uiText(contentEditorPluralFormsMessages.formFinding, {
            form: "few",
            finding: uiText(contentEditorPluralFormsMessages.findingMissingToken, {
              token: "{name}",
            }),
          }),
        )
        .waitFor({ timeout: EDITOR_TIMEOUT_MS });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey editor.plural.missing
  it(
    "shows an Android <plurals> as one row, blocks Approve on an empty form, and exports every form",
    async () => {
      const xml = [
        '<?xml version="1.0" encoding="utf-8"?>',
        "<resources>",
        '  <plurals name="songs">',
        '    <item quantity="one">%d song</item>',
        '    <item quantity="other">%d songs</item>',
        "  </plurals>",
        "</resources>",
        "",
      ].join("\n");
      const polishForms = ["one", "few", "many", "other"];
      const { page, project, sourcePath } = await provisionAndroidFile(xml, "songs", polishForms, [
        "pl-PL",
      ]);
      const readPolish = () => readTranslations(project.projectId, "pl-PL");
      await openContentEditor(page, project, sourcePath, undefined, "pl-PL");

      // Four Polish forms, one row.
      await page
        .locator("[data-segment-row]")
        .first()
        .waitFor({ state: "visible", timeout: EDITOR_TIMEOUT_MS });
      expect(await page.locator("[data-segment-row]").count()).toBe(1);
      const row = editorRow(page, "song");

      await fillPluralForms(row, { one: "%d piosenka" });
      await approveButton(row).click({ timeout: EDITOR_TIMEOUT_MS });
      // Approve stops at the first empty form and approves none of them.
      await vi.waitFor(async () => {
        expect(
          await pluralField(row, "few").evaluate((field) => field === document.activeElement),
        ).toBe(true);
      }, SAVED);
      expect(
        Object.values(await readPolish()).filter(({ status }) => status === "approved"),
      ).toEqual([]);

      const polish = {
        one: "%d piosenka",
        few: "%d piosenki",
        many: "%d piosenek",
        other: "%d piosenki",
      };
      await fillPluralForms(row, polish);
      await approveButton(row).click({ timeout: EDITOR_TIMEOUT_MS });
      await vi.waitFor(async () => {
        expect(await readPolish()).toEqual(
          Object.fromEntries(
            polishForms.map((form) => [
              `songs.${form}`,
              { text: polish[form as keyof typeof polish], status: "approved" },
            ]),
          ),
        );
      }, SAVED);

      const downloaded = await downloadFile(page, project, sourcePath, "pl-PL", {
        approvedOnly: true,
      });
      expect(downloaded).toContain('<plurals name="songs">');
      for (const form of polishForms) {
        expect(downloaded).toContain(
          `<item quantity="${form}">${polish[form as keyof typeof polish]}</item>`,
        );
      }
      expect(downloaded.match(/<item /g)).toHaveLength(polishForms.length);
    },
    TEST_TIMEOUT_MS,
  );
});

describe("character limits in the editor", () => {
  useE2eBrowser();

  // @journey editor.limit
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
      await chooseStringAction(page, subscribe, translationActionsMessages.draftAction);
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
      await qaBadge(shipping, rowChecksMessages.formatCheckFail).waitFor({
        timeout: EDITOR_TIMEOUT_MS,
      });
      expect((await readTranslations(project.projectId))["promo.shipping"]).toEqual({
        text: approved,
        status: "approved",
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey editor.limit > editor.limit.left
  it(
    "says how many characters are left while typing, and marks the letters over the limit",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const identity = await loginAsAdmin(page);
      const source = "Subscribe to our newsletter";
      const { project, file } = await provisionEditorFixture(identity, [
        { key: "cta.subscribe", sourceText: source, text: "S'abonner", maxLength: 20 },
        { key: "cta.close", sourceText: "Close", text: "Fermer" },
      ]);
      await openContentEditor(page, project, file.sourcePath);
      const row = editorRow(page, source);
      const left = (count: number) =>
        row.getByText(uiText(characterMeterMessages.charactersLeft, { count }), { exact: true });
      const over = (count: number) =>
        row.getByText(uiText(characterMeterMessages.charactersOver, { count }), { exact: true });
      const marked = row.locator("[data-over-limit]");

      await openRow(row);
      await left(11).waitFor({ timeout: EDITOR_TIMEOUT_MS });
      expect(await marked.count()).toBe(0);

      // Right at the limit is still fine.
      const fits = "Abonnez-vous ce soir";
      expect(fits).toHaveLength(20);
      await typeTranslation(page, row, fits);
      await left(0).waitFor({ timeout: EDITOR_TIMEOUT_MS });
      expect(await marked.count()).toBe(0);

      await page.keyboard.type(" ici");
      await over(4).waitFor({ timeout: EDITOR_TIMEOUT_MS });
      await vi.waitFor(async () => {
        const letters = await marked.evaluateAll((parts) =>
          parts.map((part) => part.textContent).join(""),
        );
        expect(letters).toBe(" ici");
      }, SAVED);

      for (let deleted = 0; deleted < 5; deleted += 1) await page.keyboard.press("Backspace");
      await left(1).waitFor({ timeout: EDITOR_TIMEOUT_MS });
      expect(await marked.count()).toBe(0);

      // A string without a limit has nothing to say about it.
      const close = editorRow(page, "Close");
      await openRow(close);
      expect(await close.getByText(/ (left|over)$/).count()).toBe(0);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey editor.limit.many > editor.menu
  it(
    "sets one limit on several strings from the right-click menu, and removes it again",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const identity = await loginAsAdmin(page);
      const { project, file } = await provisionEditorFixture(identity, [
        { key: "button.save", sourceText: "Save changes" },
        { key: "button.invite", sourceText: "Invite people" },
        { key: "page.title", sourceText: "Workspace settings" },
      ]);
      await openContentEditor(page, project, file.sourcePath);
      const limits = () =>
        Promise.all(
          ["button.save", "button.invite", "page.title"].map((key) =>
            readMaxLength(file.keyIds[key]!),
          ),
        );

      await tickRows(page, ["Save changes", "Invite people"]);
      await setLimitOfSelected(page, editorRow(page, "Save changes"), 14);
      await vi.waitFor(async () => expect(await limits()).toEqual([14, 14, null]), SAVED);

      // The limit is on each string, so a longer translation is refused in one that was ticked.
      const invite = editorRow(page, "Invite people");
      await typeFailingTranslation(page, invite, "Inviter des personnes");
      await characterMeter(page, 21, 14).waitFor({ timeout: EDITOR_TIMEOUT_MS });

      await openContentEditor(page, project, file.sourcePath);
      await tickRows(page, ["Save changes", "Invite people"]);
      await setLimitOfSelected(page, editorRow(page, "Save changes"), null);
      await vi.waitFor(async () => expect(await limits()).toEqual([null, null, null]), SAVED);
    },
    TEST_TIMEOUT_MS,
  );
});
