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
/**
 * Editor and task actions as a person does them, shared by flows that string several of them
 * together. Each one finds its controls by role and the app's own messages.
 */
import { and, asc, eq } from "drizzle-orm";
import type { Locator, Page } from "playwright";
import type { MessageDescriptor } from "react-intl";
import { expect, vi } from "vite-plus/test";

import { jobComesAfterFieldMessages } from "@/packages/jobs/editing-jobs/job-comes-after-field.messages";
import { issueAssigneePickerMessages } from "@/packages/queries/tracking-queries/issue-assignee-picker.messages";
import { jobActionsMessages } from "@/packages/jobs/completing-jobs/job-actions.messages";
import { jobStatusDialogsMessages } from "@/packages/jobs/completing-jobs/job-status-dialogs.messages";
import { contentEditorCommentThreadsMessages as threadMessages } from "@/packages/content-editor/commenting-on-strings/comment-threads.messages";
import { contentEditorKeyContextEditorMessages as contextMessages } from "@/packages/content-editor/describing-keys/key-context-editor.messages";
import { contentEditorSegmentSendBackMessages as sendBackMessages } from "@/packages/content-editor/changing-strings/send-back.messages";
import { dateInputMessages } from "@/components/ui/date-input.messages";
import { contentEditorPluralFormsMessages } from "@/packages/content-editor/translating-plurals/plural-forms.messages";
import { contentEditorKeyLimitDialogMessages } from "@/components/content-editor/project-file/content-editor-key-limit-dialog.messages";
import { contentEditorKeyTagsDialogMessages } from "@/components/content-editor/project-file/content-editor-key-tags-dialog.messages";
import { contentEditorKeyTaskDialogMessages } from "@/components/content-editor/project-file/content-editor-key-task-dialog.messages";
import { contentEditorQaSaveOverrideDialogMessages } from "@/components/content-editor/project-file/content-editor-qa-save-override-dialog.messages";
import { projectFileCatWorkspaceMessages } from "@/components/content-editor/project-file/project-file-content-editor-workspace.messages";
import { contentEditorBulkBarMessages } from "../../packages/content-editor/changing-selected-strings/bulk-actions.messages";
import { contentEditorSegmentActionsMessages } from "../../packages/content-editor/changing-strings/string-actions.messages";
import { stringsToolbarMessages } from "../../packages/content-editor/using-toolbar/strings-toolbar.messages";
import { bulkActionMessages } from "../../packages/content-editor/changing-selected-strings/bulk-actions.messages";
import { commentsMessages } from "../../packages/content-editor/commenting-on-strings/comments.messages";
import { translationActionsMessages } from "../../packages/content-editor/writing-translations/translation-actions.messages";
import { suggestionsMessages } from "../../packages/content-editor/suggesting-translations/suggestions.messages";
import { rowChecksMessages } from "../../packages/content-editor/showing-checks/row-checks.messages";
import { lengthLimitMessages } from "../../packages/content-editor/changing-strings/length-limit.messages";
import { contentEditorRowContextMenuMessages } from "@/packages/content-editor/editing-side-by-side/row-context-menu.messages";
import { contentEditorSourceTextEditorMessages } from "@/packages/content-editor/changing-strings/source-text-editor.messages";
import { stringHistoryMessages } from "@/packages/content-editor/viewing-activity/string-history.messages";
import { contentEditorViewTitleMessages } from "@/packages/content-editor/arranging-panels/panels.messages";
import { db, schema } from "@/lib/database/client";

import { e2eUrl, organizationPath } from "../constants";
import {
  chooseStringAction,
  editorRow,
  openRow,
  SAVED,
  typeTranslation,
} from "./content-editor-fixture";
import type { PersonName } from "./emulator-identity";
import { displayNameOfEmail } from "./job-page-fixture";
import { BACKGROUND_WORK } from "./public-api";
import { setProperties } from "./property-menu";
import { uiPattern, uiText } from "./ui-text";

const UI_TIMEOUT_MS = 30_000;
const PAGE_TIMEOUT_MS = 60_000;

function button(
  scope: Page | Locator,
  message: MessageDescriptor,
  values?: Record<string, string | number>,
) {
  return scope.getByRole("button", { name: uiText(message, values), exact: true });
}

function escapeRegExp(text: string) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// ---------------------------------------------------------------------------------------------
// Panels
// ---------------------------------------------------------------------------------------------

export type EditorPanel =
  | "comments"
  | "queries"
  | "visual"
  | "key"
  | "source"
  | "activity"
  | "unicode"
  | "guideline"
  | "style-guide";

/** Opens a panel. The editor remembers open ones, and a click on an open tab would close it. */
export async function openPanel(page: Page, id: EditorPanel) {
  const tab = page.locator(`[data-tab][data-tab-id="${id}"]`);
  await tab.waitFor({ timeout: UI_TIMEOUT_MS });
  const isOpen = await tab.evaluate(
    (element) =>
      element.hasAttribute("data-tab-selected") &&
      !element.closest("[data-tabset-id]")?.hasAttribute("data-tabset-collapsed"),
  );
  if (!isOpen) await tab.click({ timeout: UI_TIMEOUT_MS });
}

/**
 * On the open Activity tab, undoes the newest save, job or import in every string that it changed.
 * The button counts the strings when the string's activity knows how many there were.
 */
export async function undoChangeEverywhere(page: Page) {
  const counted = uiText(stringHistoryMessages.undoCount, { count: 2 }).replace("2", "\\d+");
  const uncounted = escapeRegExp(uiText(stringHistoryMessages.undo));
  await page
    .getByRole("button", { name: new RegExp(`^(?:${counted}|${uncounted})$`) })
    .first()
    .click({ timeout: UI_TIMEOUT_MS });
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: uiText(stringHistoryMessages.undoConfirm), exact: true })
    .click({ timeout: UI_TIMEOUT_MS });
}

// ---------------------------------------------------------------------------------------------
// Bulk selection
// ---------------------------------------------------------------------------------------------

/** Turns on Select and ticks every string the queue has loaded. */
export async function tickAllLoaded(page: Page) {
  const select = button(page, contentEditorBulkBarMessages.select);
  if ((await select.getAttribute("aria-pressed")) === "false") await select.click();
  await page
    .getByRole("button", {
      name: uiPattern(contentEditorBulkBarMessages.selectAllVisible),
    })
    .click({ timeout: UI_TIMEOUT_MS });
}

/** Leaves bulk selection. */
export async function leaveSelection(page: Page) {
  const done = button(page, contentEditorBulkBarMessages.done);
  if (await done.isVisible()) await done.click();
}

/** Opens the bulk bar's More menu and chooses an item. */
export async function chooseBulkAction(
  page: Page,
  item: MessageDescriptor,
  values?: Record<string, string | number>,
) {
  await button(page.getByRole("toolbar"), contentEditorBulkBarMessages.more).click();
  await page.getByRole("menuitem", { name: uiText(item, values), exact: true }).click();
}

/**
 * Sets one character limit on the ticked strings through the right-click menu of one of them, or
 * removes their limits with `null`.
 */
export async function setLimitOfSelected(page: Page, tickedRow: Locator, limit: number | null) {
  await tickedRow.click({ button: "right" });
  // The limit the strings share stands beside the item's name.
  await page
    .getByRole("menuitem", { name: uiPattern(contentEditorRowContextMenuMessages.characterLimit) })
    .click({ timeout: UI_TIMEOUT_MS });
  const field = page.getByRole("dialog").getByRole("textbox", {
    name: uiText(contentEditorKeyLimitDialogMessages.label),
    exact: true,
  });
  await field.fill(limit === null ? "" : String(limit));
  await page
    .getByRole("dialog")
    .getByRole("button", {
      name: uiText(
        limit === null
          ? contentEditorKeyLimitDialogMessages.remove
          : contentEditorKeyLimitDialogMessages.save,
      ),
      exact: true,
    })
    .click({ timeout: UI_TIMEOUT_MS });
  await field.waitFor({ state: "detached", timeout: UI_TIMEOUT_MS });
}

/** Adds and removes tags on the ticked strings through More → Edit tags…. */
export async function editTagsOfSelected(
  page: Page,
  { add = [], remove = [] }: { add?: readonly string[]; remove?: readonly string[] },
) {
  await chooseBulkAction(page, bulkActionMessages.bulkEditTags);
  const dialog = page.getByRole("dialog").filter({
    has: page.getByRole("textbox", {
      name: uiText(contentEditorKeyTagsDialogMessages.addLabel),
      exact: true,
    }),
  });
  await dialog
    .getByRole("textbox", {
      name: uiText(contentEditorKeyTagsDialogMessages.addLabel),
      exact: true,
    })
    .fill(add.join(", "));
  await dialog
    .getByRole("textbox", {
      name: uiText(contentEditorKeyTagsDialogMessages.removeLabel),
      exact: true,
    })
    .fill(remove.join(", "));
  await button(dialog, contentEditorKeyTagsDialogMessages.save).click();
  await dialog.waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
}

/** Adds tags to the ticked strings through More → Edit tags…. */
export async function addTagsToSelected(page: Page, tags: readonly string[]) {
  await editTagsOfSelected(page, { add: tags });
}

/** Opens More → Add to a job… for the ticked strings, and returns its dialog. */
export async function openTaskDialog(page: Page) {
  await chooseBulkAction(page, bulkActionMessages.bulkCreateTask);
  const dialog = page.getByRole("dialog", {
    name: uiText(contentEditorKeyTaskDialogMessages.title),
  });
  await dialog.waitFor({ timeout: UI_TIMEOUT_MS });
  return dialog;
}

const chooseLanguages = (dialog: Locator, all: readonly string[], wanted: readonly string[]) =>
  setProperties(dialog, uiText(contentEditorKeyTaskDialogMessages.languages), all, wanted);

/**
 * Opens the task dialog on the ticked strings for an AI translation into these languages, and
 * returns it for `submitAiTranslation`.
 */
export async function openAiTranslationDialog(
  page: Page,
  languages: { all: readonly string[]; wanted: readonly string[] },
) {
  const dialog = await openTaskDialog(page);
  await dialog
    .getByRole("radio", { name: uiText(contentEditorKeyTaskDialogMessages.taskTypeAi) })
    .click();
  await chooseLanguages(dialog, languages.all, languages.wanted);
  return dialog;
}

/** Starts an open AI translation and waits for its dialog to close. The job runs in the background. */
export async function submitAiTranslation(dialog: Locator) {
  await button(dialog, contentEditorKeyTaskDialogMessages.translate).click();
  await dialog.waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
}

/**
 * Starts an AI translation of the ticked strings into these languages, and waits for the dialog
 * to close. The job runs in the background.
 */
export async function startAiTranslation(
  page: Page,
  languages: { all: readonly string[]; wanted: readonly string[] },
) {
  await submitAiTranslation(await openAiTranslationDialog(page, languages));
}

/** Types the due date (YYYY-MM-DD) of a new task. */
export async function setTaskDueDate(dialog: Locator, day: string) {
  await button(dialog, contentEditorKeyTaskDialogMessages.noDueDate).click();
  const field = dialog
    .page()
    .getByRole("dialog", { name: uiText(dateInputMessages.chooseDate) })
    .getByLabel(uiText(contentEditorKeyTaskDialogMessages.dueDate));
  await field.fill(day);
  await field.press("Enter");
  await field.waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
}

/**
 * Makes a new task of the ticked strings in these languages, due on this day (YYYY-MM-DD), and
 * waits for the dialog to close. The task has no owner until someone hands it out.
 */
export async function createTask(
  page: Page,
  input: {
    title: string;
    languages: { all: readonly string[]; wanted: readonly string[] };
    dueDate: string;
  },
) {
  const dialog = await openTaskDialog(page);
  await dialog
    .getByLabel(uiText(contentEditorKeyTaskDialogMessages.taskTitle), { exact: true })
    .fill(input.title);
  await chooseLanguages(dialog, input.languages.all, input.languages.wanted);
  await setTaskDueDate(dialog, input.dueDate);
  await button(dialog, contentEditorKeyTaskDialogMessages.create).click();
  await dialog.waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
}

// ---------------------------------------------------------------------------------------------
// Queue filters
// ---------------------------------------------------------------------------------------------

/** Types `tag:name ` in the queue's search box, which turns it into a tag filter. */
export async function filterByTag(page: Page, tag: string) {
  const search = page.getByRole("combobox", {
    name: uiText(stringsToolbarMessages.searchAria),
  });
  // Click first: a menu closed just before hands the focus back to its button, which would take
  // the keys after the first.
  await search.click();
  await search.pressSequentially(`tag:${tag} `);
}

/** Waits until the queue shows exactly the rows with these source texts. */
export async function expectQueueRows(page: Page, sourceTexts: readonly string[]) {
  await vi.waitFor(async () => {
    expect(await page.locator("[data-segment-row]").count()).toBe(sourceTexts.length);
    for (const text of sourceTexts) expect(await editorRow(page, text).count()).toBe(1);
  }, SAVED);
}

// ---------------------------------------------------------------------------------------------
// Key details
// ---------------------------------------------------------------------------------------------

/** Sets the open row's character limit from Key details, as a manager does. */
export async function setCharacterLimit(page: Page, row: Locator, maxLength: number) {
  await openRow(row);
  await openPanelByTitle(page, "key");
  await page
    .getByRole("button", { name: uiText(lengthLimitMessages.maxLengthEdit) })
    .click({ timeout: UI_TIMEOUT_MS });
  const input = page.getByRole("textbox", {
    name: uiText(lengthLimitMessages.maxLengthTitle),
  });
  await input.fill(String(maxLength));
  await input.press("Enter");
  await input.waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
}

/** Writes the open row's context note for translators from Key details, as a manager does. */
export async function writeContextNote(page: Page, row: Locator, note: string) {
  await openRow(row);
  await openPanelByTitle(page, "key");
  await button(page, contextMessages.addContext).click({ timeout: UI_TIMEOUT_MS });
  const field = page.getByRole("textbox", { name: uiText(contextMessages.contextLabel) });
  await field.fill(note);
  await button(page, contextMessages.save).click();
  await field.waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
}

/** Opens a panel by its tab's title, as `openPanel` does by its id. */
export async function openPanelByTitle(
  page: Page,
  title: keyof typeof contentEditorViewTitleMessages,
) {
  const open = await page.evaluate((id) => {
    const tab = document.querySelector<HTMLElement>(`[data-tab][data-tab-id="${id}"]`);
    return Boolean(
      tab?.hasAttribute("data-tab-selected") &&
      !tab.closest("[data-tabset-id]")?.hasAttribute("data-tabset-collapsed"),
    );
  }, title);
  if (!open) {
    await page
      .getByRole("tab", { name: uiPattern(contentEditorViewTitleMessages[title]) })
      .click({ timeout: UI_TIMEOUT_MS });
  }
}

/** A one-pixel PNG, for a screenshot. */
export const ONE_PIXEL_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);

/** Adds a screenshot to the open string from its Visual panel. */
export async function addScreenshot(page: Page, name: string) {
  await openPanel(page, "visual");
  await page
    .locator('input[type="file"][accept*="image/png"]:not([data-markdown-image-input])')
    .first()
    .setInputFiles({ name, mimeType: "image/png", buffer: ONE_PIXEL_PNG });
  await page.locator("figure img").first().waitFor({ timeout: UI_TIMEOUT_MS });
}

// ---------------------------------------------------------------------------------------------
// Translating
// ---------------------------------------------------------------------------------------------

/**
 * Types a translation. A plural row opens on one field per form, so it is first switched to its
 * whole ICU message.
 */
export async function typeAnyTranslation(page: Page, row: Locator, text: string, plural = false) {
  if (plural) {
    await openRow(row);
    await row
      .getByRole("radio", { name: uiText(contentEditorPluralFormsMessages.rawView), exact: true })
      .click({ timeout: UI_TIMEOUT_MS });
  }
  await typeTranslation(page, row, text);
}

/** Saves the open row as a draft. */
export async function saveOpenRow(page: Page, row: Locator) {
  await chooseStringAction(page, row, translationActionsMessages.draftAction);
}

/** The row's QA badge with this label, whatever number of findings it counts. */
function qaBadge(row: Locator, message: MessageDescriptor) {
  const names = Array.from({ length: 9 }, (_, index) =>
    escapeRegExp(uiText(message, { count: index + 1 })),
  );
  return row.getByRole("button", { name: new RegExp(`^(?:${names.join("|")})(?:\\s|$)`) });
}

/** The row's QA badge for blocking findings, whatever number it counts. */
export function blockingQaBadge(row: Locator) {
  return qaBadge(row, rowChecksMessages.formatCheckFail);
}

/**
 * Waits for the check of text just typed to start, if it is not over already. A row keeps the
 * result for its earlier text until then.
 */
async function waitForCheckToStart(row: Locator) {
  await row
    .getByRole("status", { name: uiText(rowChecksMessages.formatCheckLoading) })
    .waitFor({ state: "visible", timeout: 2_000 })
    .catch(() => undefined);
}

/** Waits for the row to show a blocking finding for the text typed in it. */
export async function waitForBlockingFinding(row: Locator) {
  await waitForCheckToStart(row);
  await blockingQaBadge(row).waitFor({ timeout: UI_TIMEOUT_MS });
}

/** Waits for the row to report no blocking finding for the text just typed. */
export async function expectNoBlockingFinding(row: Locator) {
  await waitForCheckToStart(row);
  await row
    .getByRole("button", { name: uiText(rowChecksMessages.qaStatusClear) })
    .or(qaBadge(row, rowChecksMessages.formatCheckWarn))
    .waitFor({ timeout: UI_TIMEOUT_MS });
  expect(await blockingQaBadge(row).count()).toBe(0);
}

/** The Save with QA errors? dialog. */
export function qaOverrideDialog(page: Page) {
  return page.getByRole("alertdialog").filter({
    hasText: uiText(contentEditorQaSaveOverrideDialogMessages.title),
  });
}

/** Saves the open row, waits for Save with QA errors?, and keeps editing. Nothing is saved. */
export async function saveAndKeepEditing(page: Page, row: Locator) {
  await saveOpenRow(page, row);
  const dialog = qaOverrideDialog(page);
  await dialog.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
  await button(dialog, contentEditorQaSaveOverrideDialogMessages.cancel).click();
  await dialog.waitFor({ state: "hidden" });
  await page
    .getByText(uiPattern(projectFileCatWorkspaceMessages.qaBlockedSave))
    .first()
    .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
}

/** Saves the open row and waits for the editor to refuse it as Must fix, with no override. */
export async function saveAndExpectMustFix(page: Page, row: Locator) {
  await saveOpenRow(page, row);
  await page
    .getByText(uiPattern(projectFileCatWorkspaceMessages.qaMustFixSave))
    .first()
    .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
  expect(await qaOverrideDialog(page).count()).toBe(0);
}

/** Ticks a row and skips it: focus moves on, and nothing is saved. */
export async function skipRow(page: Page, sourceText: string) {
  const select = button(page, contentEditorBulkBarMessages.select);
  if ((await select.getAttribute("aria-pressed")) === "false") await select.click();
  await editorRow(page, sourceText).getByRole("checkbox").check();
  await button(page, bulkActionMessages.bulkSkip).click();
  await leaveSelection(page);
}

/** Sends a translated string back to its translator with a reason, from the string's menu. */
export async function sendBackString(page: Page, row: Locator, reason: string) {
  await openRow(row);
  await chooseStringAction(page, row, sendBackMessages.sendBackAction);
  const dialog = page.getByRole("dialog", { name: uiText(sendBackMessages.dialogTitle) });
  await dialog
    .getByRole("textbox", { name: uiText(sendBackMessages.reasonLabel) })
    .fill(reason, { timeout: UI_TIMEOUT_MS });
  await button(dialog, sendBackMessages.confirm).click();
  await dialog.waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
}

/** Approves the ticked strings and waits for the toast that counts them. */
export async function bulkApprove(page: Page, toast: string) {
  await button(page, bulkActionMessages.bulkApprove).click();
  await page.getByText(toast, { exact: true }).first().waitFor({ timeout: SAVED.timeout });
}

// ---------------------------------------------------------------------------------------------
// Comments
// ---------------------------------------------------------------------------------------------

function commentComposer(page: Page) {
  return page.getByLabel(uiText(threadMessages.commentPlaceholder), { exact: true });
}

const fullName = (name: PersonName) => `${name.firstName} ${name.lastName}`;

/** Opens the string's Comments panel and posts a comment that mentions this person first. */
export async function postComment(page: Page, row: Locator, text: string, mention?: PersonName) {
  await openRow(row);
  await postCommentOnOpen(page, text, mention);
}

/** As `postComment`, on the string or the image that is open. */
export async function postCommentOnOpen(page: Page, text: string, mention?: PersonName) {
  await openPanel(page, "comments");
  // An image or a video has its comments beside the translation too, and either place will do.
  await commentComposer(page).first().click({ timeout: UI_TIMEOUT_MS });
  if (mention) {
    await page.keyboard.type(`@${mention.firstName}`);
    await page
      .getByRole("listbox")
      .getByRole("option", { name: new RegExp(fullName(mention)) })
      .click({ timeout: UI_TIMEOUT_MS });
    await page.keyboard.type(" ");
  }
  await page.keyboard.type(text);
  await button(page, commentsMessages.addComment).and(page.locator(":enabled")).click();
}

/** The open string's thread that starts with, or has a reply with, this text. */
export function commentThread(page: Page, text: string) {
  return page
    .locator("[data-inspector-comments]")
    .getByRole("listitem")
    .filter({ hasText: text })
    .first();
}

/**
 * Opens a resolved thread. It shows as one row, unless it was resolved while its string was open:
 * then it is open already.
 */
export async function openResolvedThread(thread: Locator) {
  // Not the menus of its comments, which are closed buttons too.
  const fold = thread.locator(":scope > button[aria-expanded]");
  await fold.waitFor({ timeout: UI_TIMEOUT_MS });
  if ((await fold.getAttribute("aria-expanded")) === "false") await fold.click();
}

/** Replies to the open string's thread that has this text, then resolves it. */
export async function replyAndResolve(page: Page, question: string, answer: string) {
  await openPanel(page, "comments");
  const thread = commentThread(page, question);
  await button(thread, threadMessages.reply).click({ timeout: UI_TIMEOUT_MS });
  await thread.getByLabel(uiText(threadMessages.replyPlaceholder), { exact: true }).click();
  await page.keyboard.type(answer);
  await button(thread, threadMessages.sendReply).click();
  // With live sync the reply can show just before the reply box is cleared.
  await vi.waitFor(
    async () => expect(await thread.getByText(answer, { exact: true }).count()).toBe(1),
    { timeout: UI_TIMEOUT_MS },
  );
  await button(thread, threadMessages.resolve).click();
  await button(thread, threadMessages.reopen).waitFor({ timeout: UI_TIMEOUT_MS });
}

/**
 * Edits the open string's source text from its Source panel. `keepApproved` ticks "Keep translations
 * approved", which covers this edit only.
 */
export async function editSourceText(
  page: Page,
  sourceText: string,
  { keepApproved = false }: { keepApproved?: boolean } = {},
) {
  await openPanel(page, "source");
  await button(page, contentEditorSourceTextEditorMessages.edit).click({ timeout: UI_TIMEOUT_MS });
  const source = page.getByRole("textbox", {
    name: uiText(contentEditorSourceTextEditorMessages.fieldLabel),
    exact: true,
  });
  await source.fill(sourceText);
  if (keepApproved) {
    await page
      .getByRole("checkbox", {
        name: uiText(contentEditorSourceTextEditorMessages.smallFix),
        exact: true,
      })
      .check();
  }
  await button(page, contentEditorSourceTextEditorMessages.save).click();
}

// ---------------------------------------------------------------------------------------------
// Tasks
// ---------------------------------------------------------------------------------------------

export function taskPath(organizationSlug: string, projectId: string, taskId: string) {
  return organizationPath(organizationSlug, `/projects/${projectId}/jobs/${taskId}`);
}

/** Opens a task's page and hands it to the person with this email, as a manager does. */
export async function handTaskTo(
  page: Page,
  task: { organizationSlug: string; projectId: string; taskId: string },
  email: string,
) {
  await page.goto(e2eUrl(taskPath(task.organizationSlug, task.projectId, task.taskId)), {
    waitUntil: "domcontentloaded",
    timeout: PAGE_TIMEOUT_MS,
  });
  await page
    .getByRole("button", { name: uiText(issueAssigneePickerMessages.triggerAria) })
    .click({ timeout: UI_TIMEOUT_MS });
  await page
    .getByRole("option")
    .filter({ hasText: await displayNameOfEmail(email) })
    .click({ timeout: UI_TIMEOUT_MS });
}

/** Opens a task's page and sets the task it comes after, picked by its title. */
export async function setComesAfter(
  page: Page,
  task: { organizationSlug: string; projectId: string; taskId: string },
  earlierTitle: string,
) {
  await page.goto(e2eUrl(taskPath(task.organizationSlug, task.projectId, task.taskId)), {
    waitUntil: "domcontentloaded",
    timeout: PAGE_TIMEOUT_MS,
  });
  await page
    .getByRole("button", { name: uiText(jobComesAfterFieldMessages.pickerAria) })
    .click({ timeout: UI_TIMEOUT_MS });
  const picker = page.getByTestId("job-comes-after-picker");
  await picker
    .getByPlaceholder(uiText(jobComesAfterFieldMessages.searchPlaceholder))
    .fill(earlierTitle);
  await picker
    .getByRole("option", { name: new RegExp(escapeRegExp(earlierTitle)) })
    .click({ timeout: UI_TIMEOUT_MS });
}

/** Opens a task from My jobs by its title, then its editor. */
export async function openTaskFromMyJobs(
  page: Page,
  organizationSlug: string,
  task: { taskId: string; title: string },
) {
  await page.goto(e2eUrl(organizationPath(organizationSlug, "/my-jobs")), {
    waitUntil: "domcontentloaded",
    timeout: PAGE_TIMEOUT_MS,
  });
  await page.getByText(task.title).first().click({ timeout: UI_TIMEOUT_MS });
  await page.waitForURL((url) => url.pathname.endsWith(`/jobs/${task.taskId}`), {
    timeout: UI_TIMEOUT_MS,
  });
  await page
    .getByText(uiText(jobActionsMessages.openEditor))
    .first()
    .click({ timeout: UI_TIMEOUT_MS });
}

function markDoneButton(scope: Page | Locator) {
  return button(scope, jobStatusDialogsMessages.markTaskDone);
}

/** Opens a task's page, marks it done and confirms. */
export async function markTaskDone(
  page: Page,
  task: { organizationSlug: string; projectId: string; taskId: string },
) {
  await page.goto(e2eUrl(taskPath(task.organizationSlug, task.projectId, task.taskId)), {
    waitUntil: "domcontentloaded",
    timeout: PAGE_TIMEOUT_MS,
  });
  await markDoneButton(page).click({ timeout: UI_TIMEOUT_MS });
  const dialog = page.getByRole("alertdialog");
  await markDoneButton(dialog).click();
  await dialog.waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
}

// ---------------------------------------------------------------------------------------------
// What the database recorded
// ---------------------------------------------------------------------------------------------

/** Each translation in one language, by string key: text, status, approver, source changed. */
export async function readLocaleTranslations(projectId: string, targetLocale: string) {
  const rows = await db
    .select({
      key: schema.projectTranslationKeys.key,
      text: schema.projectTranslations.text,
      status: schema.projectTranslations.status,
      reviewedByUserId: schema.projectTranslations.reviewedByUserId,
      sourceOutdated: schema.projectTranslations.sourceOutdated,
    })
    .from(schema.projectTranslations)
    .innerJoin(
      schema.projectTranslationKeys,
      eq(schema.projectTranslationKeys.id, schema.projectTranslations.translationKeyId),
    )
    .where(
      and(
        eq(schema.projectTranslations.projectId, projectId),
        eq(schema.projectTranslations.targetLocale, targetLocale),
      ),
    );
  return Object.fromEntries(rows.map(({ key, ...row }) => [key, row]));
}

/**
 * The revisions of a string's translation in one language, oldest first: who wrote each, how,
 * with what text and status. The text a string had before its first edit has no author and is
 * kept.
 */
export async function readLocaleRevisions(keyId: string, targetLocale: string) {
  const revisions = schema.projectTranslationRevisions;
  return db
    .select({
      actorUserId: revisions.actorUserId,
      actorKind: revisions.actorKind,
      origin: revisions.origin,
      provenance: revisions.provenance,
      text: revisions.text,
      status: revisions.status,
    })
    .from(revisions)
    .where(and(eq(revisions.translationKeyId, keyId), eq(revisions.targetLocale, targetLocale)))
    .orderBy(asc(revisions.createdAt));
}

/** The project's notifications, oldest first. */
export async function readNotifications(projectId: string) {
  const notifications = schema.issueNotifications;
  return db
    .select({
      type: notifications.type,
      recipientUserId: notifications.recipientUserId,
      actorUserId: notifications.actorUserId,
      jobId: notifications.jobId,
      translationCommentId: notifications.translationCommentId,
    })
    .from(notifications)
    .where(eq(notifications.projectId, projectId))
    .orderBy(asc(notifications.createdAt));
}

/** The activity log's events about one string, oldest first. */
export async function readStringEvents(keyId: string) {
  const events = schema.organizationActivityEvents;
  return db
    .select({ eventType: events.eventType, actorUserId: events.actorUserId })
    .from(events)
    .where(and(eq(events.targetKind, "string_segment"), eq(events.targetId, keyId)))
    .orderBy(asc(events.createdAt));
}

/** Asks for the AI suggestion of a row that is open, and uses it once it is ready. */
export async function takeAiSuggestion(page: Page, row: Locator, expected: string) {
  // The compact grid has no room for the suggestion: the menu item changes once it is ready.
  for (const message of [
    suggestionsMessages.generateAiSuggestion,
    translationActionsMessages.useAiSuggestion,
  ]) {
    await row
      .getByRole("button", { name: uiText(contentEditorSegmentActionsMessages.triggerAria) })
      .click();
    await page.getByRole("menuitem", { name: uiText(message) }).click({ timeout: UI_TIMEOUT_MS });
  }
  const translationBox = row.getByRole("textbox").first();
  await vi.waitFor(async () => {
    const text = await translationBox.evaluate(
      (box) => (box as HTMLTextAreaElement).value ?? box.textContent,
    );
    expect(text).toBe(expected);
  }, BACKGROUND_WORK);
}
