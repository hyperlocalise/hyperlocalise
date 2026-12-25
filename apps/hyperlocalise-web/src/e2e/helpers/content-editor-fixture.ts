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

import { and, asc, eq, inArray } from "drizzle-orm";
import type { BrowserContext, Locator, Page, Request } from "playwright";
import type { MessageDescriptor } from "react-intl";
import { expect, vi } from "vite-plus/test";

import { contentEditorPluralFormsMessages } from "@/packages/content-editor/translating-plurals/plural-forms.messages";
import { occurrenceBadgeMessages } from "../../packages/strings/describing-strings/occurrence-badge.messages";
import { contentEditorKeyTaskDialogMessages } from "@/components/content-editor/project-file/content-editor-key-task-dialog.messages";
import { contentEditorViewMenuMessages } from "../../packages/content-editor/using-toolbar/view-menu.messages";
import { contentEditorBulkBarMessages } from "../../packages/content-editor/changing-selected-strings/bulk-actions.messages";
import { contentEditorSegmentActionsMessages } from "../../packages/content-editor/changing-strings/string-actions.messages";
import { translationActionsMessages } from "../../packages/content-editor/writing-translations/translation-actions.messages";
import { filterNameMessages } from "../../packages/content-editor/filtering-strings/filter-names.messages";
import { contentEditorTargetEditorMessages } from "../../packages/content-editor/writing-translations/translation-field.messages";
import { contentEditorOutsideTaskMessages } from "../../packages/strings/describing-strings/outside-task-badge.messages";
import { contentEditorSourceReviewMessages } from "../../packages/strings/describing-strings/source-review.messages";
import { CONTENT_EDITOR_WORKSPACE_ID } from "@/components/content-editor/workspace/content-editor-workspace-dom";
import { contentEditorLayoutOnboardingMessages } from "@/components/content-editor/workspace/content-editor-layout-onboarding.messages";
import { onboardingMessages } from "@/packages/workspace/onboarding/onboarding.messages";
import { viewToolbarMessages } from "@/components/ui/view-toolbar.messages";
import { db, schema } from "@/lib/database/client";
import type { OrganizationMembershipRole } from "@/lib/database/types";
import { insertJobs } from "@/lib/job-change-events/job-writes";
import { buildJobContentEditorHref } from "@/lib/projects/job-content-editor-routing";
import { ensureDefaultWorkspaceTeamMembership } from "@/lib/teams/default-workspace-team";

import { E2E_DEFAULT_LOCALE, e2eUrl, organizationPath } from "../constants";
import { loginAsIdentity, provisionWorkspaceMember } from "../fixtures/browser";
import { newE2eContext } from "../fixtures/context";
import type { EmulatorIdentity, PersonName } from "./emulator-identity";
import {
  provisionNativeProjectFixture,
  resolveIdentityOrganizationAndUser,
  type NativeProjectFixture,
} from "./issue-sheet-fixture";
import { uiText } from "./ui-text";

const TARGET_LOCALE = "fr-FR";
const EDITOR_TIMEOUT_MS = 30_000;
/** Time for a save in the editor to reach the database after the click. */
export const SAVED = { timeout: 15_000, interval: 250 };
/** What a closed row shows without a translation. The app has no message to import for it. */
const UNTRANSLATED_ROW_TEXT = "Click to translate";

export type SeededString = {
  key: string;
  sourceText: string;
  /** The French translation the string starts with. Left out, the string is untranslated. */
  text?: string;
  status?: "draft" | "needs_review" | "approved" | "rejected";
  locked?: boolean;
  /** The note for translators that the string carries. */
  context?: string;
  /** The most characters a translation may have. */
  maxLength?: number;
};

export type SeededFile = {
  sourcePath: string;
  storedFileId: string;
  versionId: string;
  /** Translation key ids by string key. */
  keyIds: Record<string, string>;
};

type ProjectRef = { organizationId: string; projectId: string };

/** Adds a source file with these strings and their French translations to a project. */
export async function seedSourceFile(
  { organizationId, projectId }: ProjectRef,
  sourcePath: string,
  strings: readonly SeededString[],
): Promise<SeededFile> {
  const storedFileId = `file_${randomUUID()}`;
  const filename = sourcePath.split("/").at(-1) ?? sourcePath;
  await db.insert(schema.storedFiles).values({
    id: storedFileId,
    organizationId,
    projectId,
    role: "source",
    sourceKind: "repository_file",
    storageProvider: "vercel_blob",
    storageKey: `e2e/${storedFileId}/${filename}`,
    storageUrl: `https://example.test/${storedFileId}/${filename}`,
    filename,
    contentType: "application/json",
    byteSize: 2,
    sha256: "44136fa355b3678a1146ad16f7e8649e94fb4fc21fe77e8310c060f61caaff8a",
    metadata: { sourcePath },
  });
  const [sourceFile] = await db
    .insert(schema.repositorySourceFiles)
    .values({ organizationId, projectId, sourcePath })
    .returning({ id: schema.repositorySourceFiles.id });
  const [version] = await db
    .insert(schema.repositorySourceFileVersions)
    .values({
      repositorySourceFileId: sourceFile!.id,
      organizationId,
      projectId,
      sourcePath,
      storedFileId,
      ingestState: "ingested",
    })
    .returning({ id: schema.repositorySourceFileVersions.id });

  const keyIds: Record<string, string> = {};
  for (const [index, string] of strings.entries()) {
    const [translationKey] = await db
      .insert(schema.projectTranslationKeys)
      .values({
        organizationId,
        projectId,
        repositorySourceFileId: sourceFile!.id,
        key: string.key,
        sourceText: string.sourceText,
        normalizedSourceText: string.sourceText.toLowerCase(),
        context: string.context,
        maxLength: string.maxLength,
        position: index + 1,
      })
      .returning({ id: schema.projectTranslationKeys.id });
    keyIds[string.key] = translationKey!.id;
    if (string.text !== undefined) {
      await db.insert(schema.projectTranslations).values({
        organizationId,
        projectId,
        translationKeyId: translationKey!.id,
        targetLocale: TARGET_LOCALE,
        text: string.text,
        status: string.status ?? "needs_review",
      });
    }
    if (string.locked) {
      await lockString({ organizationId, projectId }, translationKey!.id);
    }
  }
  return { sourcePath, storedFileId, versionId: version!.id, keyIds };
}

/** An uploaded file, as the tasks seeded on it need it. The file must be the project's only one. */
export async function readUploadedFile(projectId: string, sourcePath: string): Promise<SeededFile> {
  const [version] = await db
    .select({
      versionId: schema.repositorySourceFileVersions.id,
      storedFileId: schema.repositorySourceFileVersions.storedFileId,
    })
    .from(schema.repositorySourceFileVersions)
    .innerJoin(
      schema.repositorySourceFiles,
      eq(
        schema.repositorySourceFiles.id,
        schema.repositorySourceFileVersions.repositorySourceFileId,
      ),
    )
    .where(
      and(
        eq(schema.repositorySourceFiles.projectId, projectId),
        eq(schema.repositorySourceFiles.sourcePath, sourcePath),
      ),
    );
  const keys = await db
    .select({ id: schema.projectTranslationKeys.id, key: schema.projectTranslationKeys.key })
    .from(schema.projectTranslationKeys)
    .where(eq(schema.projectTranslationKeys.projectId, projectId));
  return {
    sourcePath,
    storedFileId: version!.storedFileId!,
    versionId: version!.versionId,
    keyIds: Object.fromEntries(keys.map(({ id, key }) => [key, id])),
  };
}

/** Adds translations, by string key, to the strings of an uploaded file. */
export async function seedTranslations(
  { organizationId, projectId }: ProjectRef,
  targetLocale: string,
  translations: Record<string, { text: string; status: NonNullable<SeededString["status"]> }>,
) {
  const keys = await db
    .select({ id: schema.projectTranslationKeys.id, key: schema.projectTranslationKeys.key })
    .from(schema.projectTranslationKeys)
    .where(eq(schema.projectTranslationKeys.projectId, projectId));
  const keyIds = new Map(keys.map(({ id, key }) => [key, id]));
  await db.insert(schema.projectTranslations).values(
    Object.entries(translations).map(([key, { text, status }]) => {
      const translationKeyId = keyIds.get(key);
      if (!translationKeyId) {
        throw new Error(`The project has no string ${key}`);
      }
      return { organizationId, projectId, translationKeyId, targetLocale, text, status };
    }),
  );
}

/** Locks a string in French, as a manager does in the editor. */
export async function lockString({ organizationId, projectId }: ProjectRef, keyId: string) {
  await db.insert(schema.projectContentEditorSegmentLocks).values({
    organizationId,
    projectId,
    targetLocale: TARGET_LOCALE,
    externalStringId: keyId,
  });
}

/** Gives a person an open post-edit task on a seeded file, in French. */
export async function seedPostEditTask(
  { organizationId, projectId }: ProjectRef,
  input: { ownerUserId: string; file: SeededFile; title: string },
) {
  const taskId = `job_${randomUUID()}`;
  await insertJobs(db, {
    values: {
      id: taskId,
      organizationId,
      projectId,
      ownerUserId: input.ownerUserId,
      assigneeType: "user",
      kind: "proofread",
      status: "waiting_for_review",
      inputPayload: {
        sourceFileId: input.file.storedFileId,
        sourceLocale: "en-US",
        targetLocales: [TARGET_LOCALE],
        metadata: {
          title: input.title,
          workflowTaskStep: "edit",
          sourcePath: input.file.sourcePath,
        },
      },
    },
  });
  // The upload the task was made for: what gives its owner the file.
  await db.insert(schema.translationJobDetails).values({
    jobId: taskId,
    type: "file",
    sourceFileVersionId: input.file.versionId,
  });
  return taskId;
}

/**
 * Gives a person an open post-edit task on chosen strings, in French unless other languages are
 * named. A translator changes only the strings their open tasks give them.
 */
export async function seedStringsTask(
  { organizationId, projectId }: ProjectRef,
  input: {
    ownerUserId: string;
    keyIds: readonly string[];
    title?: string;
    targetLocales?: readonly string[];
    dueAt?: Date;
  },
) {
  const taskId = `job_${randomUUID()}`;
  await insertJobs(db, {
    values: {
      id: taskId,
      organizationId,
      projectId,
      ownerUserId: input.ownerUserId,
      assigneeType: "user",
      kind: "proofread",
      status: "waiting_for_review",
      dueAt: input.dueAt ?? null,
      inputPayload: {
        sourceLocale: "en-US",
        targetLocales: [...(input.targetLocales ?? [TARGET_LOCALE])],
        metadata: { title: input.title ?? "Strings task", workflowTaskStep: "edit" },
      },
    },
  });
  await db.insert(schema.translationJobDetails).values({ jobId: taskId, type: "keys" });
  await db
    .insert(schema.translationJobKeys)
    .values(input.keyIds.map((translationKeyId) => ({ jobId: taskId, translationKeyId })));
  return taskId;
}

/** Gives a translator an open task on every string of a seeded file, so they may change them. */
export async function seedTaskForFile(
  project: ProjectRef,
  ownerUserId: string,
  file: SeededFile,
  targetLocales?: readonly string[],
) {
  return seedStringsTask(project, {
    ownerUserId,
    keyIds: Object.values(file.keyIds),
    title: `Translate ${file.sourcePath}`,
    targetLocales,
  });
}

/** A project in the person's default team with one file. The person must have signed in once. */
export async function provisionEditorFixture(
  identity: EmulatorIdentity,
  strings: readonly SeededString[],
  locales?: { targetLocales?: string[] },
): Promise<{ project: NativeProjectFixture; file: SeededFile }> {
  const project = await provisionNativeProjectFixture(identity, "Editor E2E", locales);
  await ensureDefaultWorkspaceTeamMembership({
    organizationId: project.organizationId,
    userId: project.userId,
  });
  const file = await seedSourceFile(
    project,
    `locales/editor-${randomUUID().slice(0, 8)}.json`,
    strings,
  );
  return { project, file };
}

/** The text and status of every translation in a project, by string key. French by default. */
export async function readTranslations(projectId: string, targetLocale = TARGET_LOCALE) {
  const rows = await db
    .select({
      key: schema.projectTranslationKeys.key,
      text: schema.projectTranslations.text,
      status: schema.projectTranslations.status,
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
  return Object.fromEntries(rows.map(({ key, text, status }) => [key, { text, status }]));
}

/** Makes the accounts in a workspace forget the editor tips and tours they have seen. */
export async function forgetEditorTips(organizationId: string) {
  await db
    .update(schema.userPreferences)
    .set({ editorTipsSeen: [] })
    .where(
      inArray(
        schema.userPreferences.userId,
        db
          .select({ userId: schema.organizationMemberships.userId })
          .from(schema.organizationMemberships)
          .where(eq(schema.organizationMemberships.organizationId, organizationId)),
      ),
    );
}

/**
 * The editor's address for a file, on `main` or on the version branch named here, in French unless
 * another of the project's languages is named.
 */
export function contentEditorUrl(
  project: NativeProjectFixture,
  sourcePath: string,
  branch?: string,
  locale = TARGET_LOCALE,
) {
  const query = new URLSearchParams({
    sourcePath,
    locale,
    ...(branch ? { branch } : {}),
  });
  return e2eUrl(
    organizationPath(
      project.organizationSlug,
      `/projects/${project.projectId}/files/content-editor?${query}`,
    ),
  );
}

/**
 * Opens a seeded file in the editor as a first visit, and leaves its layout question open. The
 * browser and the person's account both remember the questions and tours they saw, and the browser
 * keeps their layout, so both are cleared first. Sign in first.
 */
export async function openContentEditorFirstVisit(
  page: Page,
  project: NativeProjectFixture,
  sourcePath: string,
  branch?: string,
  locale?: string,
) {
  await page.evaluate(() => localStorage.clear());
  await forgetEditorTips(project.organizationId);
  await page.goto(contentEditorUrl(project, sourcePath, branch, locale), {
    waitUntil: "domcontentloaded",
    timeout: 60_000,
  });
}

/**
 * Opens a seeded file in the editor as a first visit, and closes its layout question and tour. The
 * browser and the person's account both remember them, so both are cleared first: the same person
 * can open the editor again, and so can the next one. Sign in first. The file is the one on
 * `main`, or on the version branch named here, in French unless another language is named.
 */
export async function openContentEditor(
  page: Page,
  project: NativeProjectFixture,
  sourcePath: string,
  branch?: string,
  locale?: string,
) {
  await openContentEditorFirstVisit(page, project, sourcePath, branch, locale);
  await skipEditorIntroduction(page);
}

/**
 * Opens a task's editor as a first visit and closes its layout question and tour, as
 * `openContentEditor` does for a file. Sign in first. French unless another language is named.
 */
export async function openTaskContentEditor(
  page: Page,
  project: NativeProjectFixture,
  jobId: string,
  locale?: string,
) {
  await page.evaluate(() => localStorage.clear());
  await forgetEditorTips(project.organizationId);
  const [row] = await db
    .select({
      id: schema.jobs.id,
      kind: schema.jobs.kind,
      status: schema.jobs.status,
      afterJobId: schema.jobs.afterJobId,
      inputPayload: schema.jobs.inputPayload,
      type: schema.translationJobDetails.type,
    })
    .from(schema.jobs)
    .leftJoin(schema.translationJobDetails, eq(schema.translationJobDetails.jobId, schema.jobs.id))
    .where(eq(schema.jobs.id, jobId))
    .limit(1);
  const inputPayload =
    row?.inputPayload && typeof row.inputPayload === "object"
      ? {
          ...(row.inputPayload as Record<string, unknown>),
          ...(locale ? { targetLocales: [locale] } : {}),
        }
      : locale
        ? { targetLocales: [locale] }
        : null;
  const href =
    row &&
    // The whole target, as the app passes it: without `kind` no job opens, and the page below
    // cannot open a strings task, whose link is the project's editor filtered to the job.
    buildJobContentEditorHref(project.organizationSlug, project.projectId, {
      id: row.id,
      kind: row.kind,
      status: row.status,
      afterJobId: row.afterJobId,
      type: row.type ?? "file",
      externalProviderKind: null,
      externalTargetLocales: null,
      reviewTargetLocale: null,
      inputPayload,
    });
  const query = locale ? `?${new URLSearchParams({ targetLocale: locale })}` : "";
  const path = href
    ? `/${E2E_DEFAULT_LOCALE}${href}`
    : organizationPath(
        project.organizationSlug,
        `/projects/${project.projectId}/jobs/${jobId}/strings${query}`,
      );
  await page.goto(e2eUrl(path), { waitUntil: "domcontentloaded", timeout: 60_000 });
  await skipEditorIntroduction(page);
}

/**
 * Closes the layout question and the tour of an editor's first visit, and waits until each is
 * gone: a click while the tour is still closing does not open the next menu.
 */
export async function skipEditorIntroduction(page: Page) {
  for (const message of [onboardingMessages.skip, contentEditorLayoutOnboardingMessages.skipTour]) {
    const skip = page.getByRole("button", { name: uiText(message), exact: true });
    await skip.click({ timeout: EDITOR_TIMEOUT_MS });
    await skip.waitFor({ state: "hidden", timeout: EDITOR_TIMEOUT_MS });
  }
}

/** The editor row that shows this text. */
/**
 * The row whose text has this text, not followed by another digit: "Layout source 2" is not
 * "Layout source 20".
 */
export function editorRow(page: Page, text: string) {
  const rows = page.locator("[data-segment-row]").filter({ hasText: text });
  // "Layout source 2" is also the start of "Layout source 20": a text ending in a number must
  // be a whole cell. Not a lookahead over the row: a cell is followed by more text, such as
  // the translation's character count.
  return /\d$/.test(text) ? rows.filter({ has: page.getByText(text, { exact: true }) }) : rows;
}

/**
 * Opens a row. Only a click on its translation opens a closed row, and the middle of the row is its
 * source text. The editor opens the first row by itself.
 */
export async function openRow(row: Locator) {
  const page = row.page();
  const openedRow = row.and(page.locator("[data-focused]"));
  const buttons = row.getByRole("button");
  const closedTranslation = buttons
    .filter({ has: page.locator('[data-slot="segment-text"]') })
    .or(buttons.filter({ hasText: UNTRANSLATED_ROW_TEXT }))
    .or(buttons.filter({ hasText: uiText(contentEditorSourceReviewMessages.badge) }))
    .or(buttons.filter({ hasText: uiText(contentEditorOutsideTaskMessages.badge) }));
  await closedTranslation.or(openedRow).click({ timeout: EDITOR_TIMEOUT_MS });
  await openedRow.waitFor({ state: "visible", timeout: EDITOR_TIMEOUT_MS });
}

/** The field of one plural form in an open row: a CLDR category such as `few`, or `=0`. */
export function pluralField(row: Locator, form: string) {
  return row.getByRole("textbox", {
    name: uiText(contentEditorPluralFormsMessages.fieldLabel, { form }),
    exact: true,
  });
}

/** Opens a row and replaces its translation, without saving. */
export async function typeTranslation(page: Page, row: Locator, text: string) {
  await openRow(row);
  await row
    .getByRole("textbox", { name: uiText(contentEditorTargetEditorMessages.targetTranslationAria) })
    .click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type(text);
}

/** Opens a row, replaces its translation and saves it as a draft. */
export async function saveDraft(page: Page, row: Locator, text: string) {
  await typeTranslation(page, row, text);
  await chooseStringAction(page, row, translationActionsMessages.draftAction);
}

/** Opens a row and approves its translation. Only people who can approve have the button. */
export async function approveTranslation(row: Locator) {
  await openRow(row);
  await approveButton(row).click({ timeout: EDITOR_TIMEOUT_MS });
}

/** Approves every string of the file open in the editor, which must be the project's only file. */
export async function approveAllTranslations(page: Page, projectId: string, stringCount: number) {
  // From top to bottom, because the editor opens the next row after it approves one.
  const rows = page.locator("[data-segment-row]");
  expect(await rows.count()).toBe(stringCount);
  for (let index = 0; index < stringCount; index += 1) {
    await approveTranslation(rows.nth(index));
    await vi.waitFor(async () => {
      const saved = Object.values(await readTranslations(projectId));
      expect(saved.filter(({ status }) => status === "approved")).toHaveLength(index + 1);
    }, SAVED);
  }
}

/** The Approve button of an open row. */
export function approveButton(row: Locator) {
  return row.getByRole("button", {
    name: uiText(translationActionsMessages.approve),
    exact: true,
  });
}

/** Chooses the action with this label from a row's menu. */
export async function chooseStringAction(page: Page, row: Locator, label: MessageDescriptor) {
  await row
    .getByRole("button", { name: uiText(contentEditorSegmentActionsMessages.triggerAria) })
    .click();
  await page.getByRole("menuitem", { name: uiText(label) }).click();
}

/**
 * Signs in as a new member of the owner's workspace with this role, in the team that holds its
 * projects. Signs the page out first.
 */
export async function signInMember(
  page: Page,
  owner: EmulatorIdentity,
  role: OrganizationMembershipRole,
  name?: PersonName,
) {
  const person = await provisionWorkspaceMember(owner, role, name);
  await page.context().clearCookies();
  await loginAsIdentity(page, person);
  const { organization, user } = await resolveIdentityOrganizationAndUser(person);
  await ensureDefaultWorkspaceTeamMembership({ organizationId: organization.id, userId: user.id });
  return { identity: person, userId: user.id };
}

/**
 * Opens a file in the editor, like `openContentEditor`, and returns the address and bearer token
 * the editor uses for its own requests, to send ones it would not.
 */
export async function openContentEditorWithAuth(
  page: Page,
  project: NativeProjectFixture,
  sourcePath: string,
) {
  const queuePath = "/files/detail/cat/queue";
  const [request] = await Promise.all([
    page.waitForRequest(
      (r) => r.method() === "GET" && new URL(r.url()).pathname.endsWith(queuePath),
    ),
    openContentEditor(page, project, sourcePath),
  ]);
  const authorization = await request.headerValue("authorization");
  if (!authorization) throw new Error("The editor sent its queue request without a token");
  return { base: request.url().split(queuePath)[0]!, headers: { authorization } };
}

/** Turns on Select in the queue and ticks the rows that show these source texts. */
export async function tickRows(page: Page, sourceTexts: readonly string[]) {
  const select = page.getByRole("button", {
    name: uiText(contentEditorBulkBarMessages.select),
    exact: true,
  });
  if ((await select.getAttribute("aria-pressed")) === "false") await select.click();
  for (const text of sourceTexts) await editorRow(page, text).getByRole("checkbox").check();
}

/** Ticks the rows that show these source texts and opens the selection's More menu. */
export async function openSelectionMenu(page: Page, sourceTexts: readonly string[]) {
  await tickRows(page, sourceTexts);
  await page.getByRole("toolbar").getByRole("button", { name: "More", exact: true }).click();
}

/** Opens the dialog that puts the rows with these source texts into a task. */
export async function openKeyTaskDialog(page: Page, sourceTexts: readonly string[]) {
  await openSelectionMenu(page, sourceTexts);
  await page.getByRole("menuitem", { name: "Add to a task…" }).click();
  const dialog = page.getByRole("dialog", {
    name: uiText(contentEditorKeyTaskDialogMessages.title),
  });
  await dialog.waitFor();
  return dialog;
}

/** Has AI also replace the translations that are not approved yet. */
export async function replaceUnapproved(dialog: Locator) {
  await dialog
    .getByRole("combobox", { name: uiText(contentEditorKeyTaskDialogMessages.translateWhich) })
    .click();
  await dialog
    .page()
    .getByRole("option", { name: uiText(contentEditorKeyTaskDialogMessages.overwriteUnapproved) })
    .click();
}

/** Sets the open task dialog to have AI translate the strings. */
export async function chooseAiTranslation(dialog: Locator) {
  await dialog
    .getByRole("radio", { name: uiText(contentEditorKeyTaskDialogMessages.taskTypeAi) })
    .click();
}

function escapeRegExp(text: string) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** A name matched by its start: menu entries add a count or a shortcut after their label. */
function startsWith(text: string) {
  return new RegExp(`^${escapeRegExp(text)}`);
}

/** The queue's Filter button. */
export function queueFilterButton(page: Page) {
  return page.getByRole("button", {
    name: uiText(filterNameMessages.filterQueueAria),
  });
}

/**
 * Picks an option of the queue's filter menu, then closes the menu. The menu lists categories
 * (Status, QA issues, Labels…), each opening a list of options; `category` names the one that
 * holds the option. Picking the option that is on again turns the filter off and shows every
 * string.
 */
export async function filterQueue(page: Page, category: MessageDescriptor, option: string) {
  const name = { name: option, exact: true };
  // A field that takes one value lists radio items.
  const optionItem = page
    .getByRole("menuitemcheckbox", name)
    .or(page.getByRole("menuitemradio", name));
  await queueFilterField(page, category, () =>
    optionItem.click({ timeout: MENU_CLICK_TIMEOUT_MS }),
  );
}

/** Opens a field of the queue's filter menu, runs `act` in its options, then closes the menu. */
export async function queueFilterField(
  page: Page,
  category: MessageDescriptor,
  act: () => Promise<void>,
) {
  const categoryItem = page.getByRole("menuitem", { name: startsWith(uiText(category)) });
  await inQueueFilterMenu(page, categoryItem, async () => {
    // A click leaves the mouse on the category, and hovering a category opens its options: a
    // layout shift that puts the next category under the mouse would open that one instead.
    // Click it without moving the mouse into the list, then wait for its options.
    await categoryItem.dispatchEvent("click");
    await vi.waitFor(
      async () => expect(await categoryItem.getAttribute("aria-expanded")).toBe("true"),
      { timeout: MENU_CLICK_TIMEOUT_MS, interval: 50 },
    );
    await act();
  });
  // The first Escape goes back from the options to the fields, and the second closes the menu.
  await page.keyboard.press("Escape");
  if (await categoryItem.isVisible()) {
    await page.keyboard.press("Escape");
  }
  await categoryItem.waitFor({ state: "hidden", timeout: EDITOR_TIMEOUT_MS });
}

const MENU_CLICK_TIMEOUT_MS = 2_000;

/**
 * Opens the queue's filter menu until `item` in it shows, then runs `act` in it, again from the
 * start if the menu closes first. Focus that is still moving, such as a save or a hide returning
 * focus to its row, can close the menu just after it opens. `act` must only click items of the
 * menu, so running it again does no harm when the menu closed before its click.
 */
async function inQueueFilterMenu(page: Page, item: Locator, act: () => Promise<void>) {
  await vi.waitFor(
    async () => {
      if (!(await item.isVisible())) {
        await queueFilterButton(page).click({ timeout: EDITOR_TIMEOUT_MS });
      }
      await item.waitFor({ state: "visible", timeout: MENU_CLICK_TIMEOUT_MS });
      await act();
    },
    { timeout: EDITOR_TIMEOUT_MS * 2, interval: 250 },
  );
}

/** Opens the editor's display menu (sort, grouping, row size, panels, files panel). */
export async function openDisplayMenu(page: Page) {
  await page
    .getByRole("button", { name: uiText(contentEditorViewMenuMessages.triggerAria) })
    .click({ timeout: EDITOR_TIMEOUT_MS });
}

/**
 * Turns a switch of the display menu on or off, then closes the menu. Its label is matched by its
 * start, because some end with a keyboard shortcut. Does nothing to a switch the menu lacks.
 */
export async function setDisplaySwitch(page: Page, label: MessageDescriptor, on: boolean) {
  await openDisplayMenu(page);
  const toggle = page.getByRole("switch", { name: startsWith(uiText(label)) });
  if ((await toggle.count()) > 0 && (await toggle.getAttribute("aria-checked")) !== String(on)) {
    await toggle.click();
  }
  await page.keyboard.press("Escape");
}

/** Chooses an option of one of the display menu's selects, such as Ordering or Grouping. */
export async function chooseDisplayOption(page: Page, label: MessageDescriptor, value: string) {
  await openDisplayMenu(page);
  await page.getByRole("combobox", { name: uiText(label) }).selectOption(value);
  await page.keyboard.press("Escape");
}

/** The rows that show `×count`: one merged row, or in the individual view each of its copies. */
function repeatedRows(page: Page, count: number) {
  return page.locator("[data-segment-row]").filter({
    has: page.getByText(uiText(occurrenceBadgeMessages.occurrenceBadge, { count }), {
      exact: true,
    }),
  });
}

/** Waits until these copies are on one row, and returns the row. */
export async function waitForMergedRow(page: Page, count: number) {
  const row = repeatedRows(page, count);
  // The copies show the count for a moment before they become one row.
  await vi.waitFor(async () => expect(await row.count()).toBe(1), SAVED);
  return row;
}

/** Switches the editor to one row per source text and returns the row with this many copies. */
export async function mergeIdenticalStrings(page: Page, count: number) {
  await chooseDisplayOption(page, viewToolbarMessages.groupingLabel, "grouped");
  return waitForMergedRow(page, count);
}

/** Opens another file of the project from the editor's Files panel, showing the panel first. */
export async function openFileFromFilesPanel(page: Page, sourcePath: string) {
  await showFilesPanel(page, sourcePath);
  await filesPanelRow(page, sourcePath).click({ timeout: EDITOR_TIMEOUT_MS });
}

/** A file's row in the editor's files panel. */
export function filesPanelRow(page: Page, sourcePath: string) {
  return page.locator(`#${CONTENT_EDITOR_WORKSPACE_ID} [data-source-path="${sourcePath}"]`);
}

/** Opens the editor's files panel by its tab, unless it is open, and waits for this file in it. */
export async function showFilesPanel(page: Page, sourcePath: string) {
  const tab = page.locator(`#${CONTENT_EDITOR_WORKSPACE_ID} [data-tab][data-tab-id="files"]`);
  await tab.waitFor({ state: "visible", timeout: EDITOR_TIMEOUT_MS });
  const isOpen = await tab.evaluate(
    (element) =>
      element.hasAttribute("data-tab-selected") &&
      !element.closest("[data-tabset-id]")?.hasAttribute("data-tabset-collapsed"),
  );
  if (!isOpen) await tab.click();
  await filesPanelRow(page, sourcePath).waitFor({ state: "visible", timeout: EDITOR_TIMEOUT_MS });
}

/** Chooses an item of a file's ⋯ menu in the files panel, which shows on the row under the pointer. */
export async function chooseFilesPanelAction(
  page: Page,
  sourcePath: string,
  item: MessageDescriptor,
) {
  await filesPanelRow(page, sourcePath).hover();
  // The file tree library names this button.
  await page.getByRole("button", { name: "Options", exact: true }).click();
  await page.getByRole("menuitem", { name: uiText(item), exact: true }).click();
}

/** Each French translation's text, status and approver, by string key. */
export async function readApprovals(projectId: string) {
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
        eq(schema.projectTranslations.targetLocale, TARGET_LOCALE),
      ),
    );
  return Object.fromEntries(rows.map(({ key, ...row }) => [key, row]));
}

/**
 * The revisions people made to a string's French translation, oldest first. The editor also
 * keeps the text a string had before its first change, with no author; that one is left out.
 */
export async function readRevisions(keyId: string) {
  const revisions = schema.projectTranslationRevisions;
  const rows = await db
    .select({
      actorUserId: revisions.actorUserId,
      text: revisions.text,
      status: revisions.status,
    })
    .from(revisions)
    .innerJoin(
      schema.projectTranslations,
      eq(schema.projectTranslations.id, revisions.translationId),
    )
    .where(
      and(
        eq(revisions.translationKeyId, keyId),
        eq(schema.projectTranslations.targetLocale, TARGET_LOCALE),
      ),
    )
    .orderBy(asc(revisions.createdAt));
  return rows.filter((row) => row.actorUserId !== null);
}

// ---------------------------------------------------------------------------------------------
// Saves, and more than one person in the editor
// ---------------------------------------------------------------------------------------------

/** The end of the path every save of a string from the editor goes to. */
export const SAVE_PATH = "/files/detail/cat/translations";

/** Whether the editor sent this request to save a string. */
export function isSave(request: Request) {
  return request.method() === "POST" && new URL(request.url()).pathname.endsWith(SAVE_PATH);
}

/** Whether this address is the editor's save route, for `page.route`. */
export function isSaveUrl(url: URL) {
  return url.pathname.endsWith(SAVE_PATH);
}

/** Records every save the page sends from now on, including those a route answers. */
export function recordSaves(page: Page) {
  const saves: Request[] = [];
  const onRequest = (request: Request) => {
    if (isSave(request)) saves.push(request);
  };
  page.on("request", onRequest);
  return { saves, stop: () => page.off("request", onRequest) };
}

/** Presses Mod+S in an open row's translation box, which saves its text as a draft. */
export async function pressSave(row: Locator) {
  await rowTextBox(row).press("ControlOrMeta+s");
}

/** Saves an open row's typed text as a draft with Mod+S, and returns the server's answer. */
export async function saveRowDraft(page: Page, row: Locator, timeout = EDITOR_TIMEOUT_MS) {
  const [response] = await Promise.all([
    page.waitForResponse((answer) => isSave(answer.request()), { timeout }),
    pressSave(row),
  ]);
  return response;
}

/** The translation box of an open row. */
export function rowTextBox(row: Locator) {
  return row.getByRole("textbox", {
    name: uiText(contentEditorTargetEditorMessages.targetTranslationAria),
  });
}

/** The text in an open row's translation box. */
export async function rowText(row: Locator) {
  return (await rowTextBox(row).innerText()).replace(/\n$/, "");
}

/**
 * Adds a translator to the owner's workspace, in the team that holds its projects, with an open
 * task on every string of the file, so they may change them. Does not sign them in.
 */
export async function provisionFileTranslator(
  owner: EmulatorIdentity,
  project: ProjectRef,
  file: SeededFile,
  name?: PersonName,
) {
  const identity = await provisionWorkspaceMember(owner, "translator", name);
  const { user } = await resolveIdentityOrganizationAndUser(identity);
  await ensureDefaultWorkspaceTeamMembership({
    organizationId: project.organizationId,
    userId: user.id,
  });
  await seedTaskForFile(project, user.id, file);
  return { identity, userId: user.id };
}

/**
 * Signs a second person in, in a browser context of their own, and opens the file in the editor
 * there. Close the context when done, in a `finally`.
 */
export async function openSecondEditor(
  page: Page,
  identity: EmulatorIdentity,
  project: NativeProjectFixture,
  sourcePath: string,
): Promise<{ context: BrowserContext; page: Page }> {
  const context = await newE2eContext(page.context().browser()!);
  try {
    const other = await context.newPage();
    await loginAsIdentity(other, identity);
    await openContentEditor(other, project, sourcePath);
    return { context, page: other };
  } catch (error) {
    await context.close();
    throw error;
  }
}

/**
 * Adds a file of `count` strings, `Large source 1` to `Large source <count>`, with a French
 * translation needing review on every one but those at the `untranslated` positions (from 1).
 * Inserted 500 at a time.
 */
export async function seedLargeSourceFile(
  { organizationId, projectId }: ProjectRef,
  count: number,
  untranslated: readonly number[] = [],
): Promise<SeededFile & { sourceText: (position: number) => string }> {
  const sourcePath = `locales/large-${randomUUID().slice(0, 8)}.json`;
  const file = await seedSourceFile({ organizationId, projectId }, sourcePath, []);
  const [sourceFile] = await db
    .select({ id: schema.repositorySourceFiles.id })
    .from(schema.repositorySourceFiles)
    .where(
      and(
        eq(schema.repositorySourceFiles.projectId, projectId),
        eq(schema.repositorySourceFiles.sourcePath, sourcePath),
      ),
    );
  const sourceText = (position: number) => `Large source ${position}`;
  const skip = new Set(untranslated);
  const BATCH = 500;
  for (let start = 1; start <= count; start += BATCH) {
    const positions = Array.from(
      { length: Math.min(BATCH, count - start + 1) },
      (_, i) => start + i,
    );
    const keys = await db
      .insert(schema.projectTranslationKeys)
      .values(
        positions.map((position) => ({
          organizationId,
          projectId,
          repositorySourceFileId: sourceFile!.id,
          key: `large.${position}`,
          sourceText: sourceText(position),
          normalizedSourceText: sourceText(position).toLowerCase(),
          position,
        })),
      )
      .returning({ id: schema.projectTranslationKeys.id, key: schema.projectTranslationKeys.key });
    const translated = keys.filter(({ key }) => !skip.has(Number(key.split(".")[1])));
    for (const { id, key } of keys) file.keyIds[key] = id;
    if (translated.length > 0) {
      await db.insert(schema.projectTranslations).values(
        translated.map(({ id, key }) => ({
          organizationId,
          projectId,
          translationKeyId: id,
          targetLocale: TARGET_LOCALE,
          text: `Source large ${key.split(".")[1]}`,
          status: "needs_review" as const,
        })),
      );
    }
  }
  return { ...file, sourceText };
}

// ---------------------------------------------------------------------------------------------
// Lists longer than one page
// ---------------------------------------------------------------------------------------------

/** The end of the path the editor reads its list of strings from. */
export const QUEUE_PATH = "/files/detail/cat/queue";
/** How long scrolling may take to ask for the next page. */
const NEXT_PAGE_MS = 30_000;

/** Whether this is the editor asking for a page of strings after the first. */
function isLaterPage(request: Request) {
  const url = new URL(request.url());
  return (
    request.method() === "GET" &&
    url.pathname.endsWith(QUEUE_PATH) &&
    Number(url.searchParams.get("offset") ?? "0") > 0
  );
}

/** Scrolls the grid of strings to its top. */
export const scrollGridToTop = (page: Page) => scrollGridTo(page, "top");

/** Scrolls the grid of strings to its bottom, as far as the rows loaded so far go. */
export const scrollGridToBottom = (page: Page) => scrollGridTo(page, "bottom");

/** Scrolls the grid back up until it has drawn the row that shows a source text. */
export async function scrollGridUpTo(page: Page, sourceText: string) {
  const row = editorRow(page, sourceText);
  await vi.waitFor(
    async () => {
      if ((await row.count()) === 0) {
        // A page of rows that arrived meanwhile can put the row below: start from the end again.
        if ((await page.locator('[data-index="0"]').count()) > 0)
          await scrollGridTo(page, "bottom");
        else await page.locator("[data-segment-row]").first().scrollIntoViewIfNeeded();
      }
      expect(await row.count()).toBe(1);
    },
    { timeout: EDITOR_TIMEOUT_MS, interval: 200 },
  );
}

async function scrollGridTo(page: Page, end: "top" | "bottom") {
  await page
    .locator("[data-segment-row]")
    .first()
    .evaluate((row, end) => {
      let element: HTMLElement | null = row.parentElement;
      while (element) {
        const { overflowY } = getComputedStyle(element);
        if (
          (overflowY === "auto" || overflowY === "scroll") &&
          element.scrollHeight > element.clientHeight
        ) {
          element.scrollTop = end === "top" ? 0 : element.scrollHeight;
          return;
        }
        element = element.parentElement;
      }
      throw new Error("The grid of strings has no scrolling container");
    }, end);
}

/**
 * Scrolls the grid to its bottom until the editor asks for the next page, and stops there: more
 * scrolling once that page is in would carry its first rows out of view again.
 */
export async function scrollUntilNextPage(page: Page) {
  let asked = false;
  const nextPage = page
    .waitForRequest(isLaterPage, { timeout: NEXT_PAGE_MS })
    .finally(() => (asked = true));
  while (!asked) {
    await scrollGridToBottom(page);
    await Promise.race([nextPage.catch(() => undefined), page.waitForTimeout(250)]);
  }
  return nextPage;
}
