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
/** Version branches as a person manages them on a project's Branches page. */
import { and, asc, eq, sql } from "drizzle-orm";
import type { Locator, Page } from "playwright";
import type { MessageDescriptor } from "react-intl";
import { expect, vi } from "vite-plus/test";

import { projectBranchesPageContentMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/branches/_components/project-branches-page-content.messages";
import { projectFilesPageContentMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/files/_components/project-files-page-content.messages";
import { db, schema } from "@/lib/database/client";

import { organizationPath } from "../constants";
import { openDialog, openPage } from "../fixtures/browser";
import {
  approveButton,
  editorRow,
  openContentEditor,
  saveDraft,
  typeTranslation,
} from "./content-editor-fixture";
import type { NativeProjectFixture } from "./issue-sheet-fixture";
import { pickUploadFileInBrowser, uploadPickedFile } from "./project-files";
import { BACKGROUND_WORK } from "./public-api";
import { uiText } from "./ui-text";

const PAGE_TIMEOUT_MS = 30_000;
const SAVED = { timeout: 30_000, interval: 500 };
const TARGET_LOCALE = "fr-FR";
/** The source file the branch flows upload, on every branch. */
export const SOURCE_FILE_NAME = "checkout.json";

/** A string's source text with its French translation. */
export type StringState = { sourceText: string; text: string | null; status: string | null };
export type Strings = Record<string, StringState>;

/**
 * Every string on one branch of a project with its French translation, by key order. The versions
 * go up with any change to a row, so equal rows were not written in between.
 */
export async function readStringRows(projectId: string, branchName: string) {
  const { projectTranslationKeys: keys, projectTranslations: translations } = schema;
  return db
    .select({
      id: keys.id,
      key: keys.key,
      sourceText: keys.sourceText,
      isHidden: keys.isHidden,
      version: keys.version,
      text: translations.text,
      status: translations.status,
      sourceOutdated: translations.sourceOutdated,
      translationVersion: translations.version,
    })
    .from(keys)
    .leftJoin(
      translations,
      and(eq(translations.translationKeyId, keys.id), eq(translations.targetLocale, TARGET_LOCALE)),
    )
    .where(and(eq(keys.projectId, projectId), eq(keys.branchName, branchName)))
    .orderBy(asc(keys.key));
}

/** The strings on one branch of a project with their French translations, by key. */
export async function readStrings(projectId: string, branchName: string): Promise<Strings> {
  const rows = await readStringRows(projectId, branchName);
  return Object.fromEntries(
    rows.map(({ key, sourceText, text, status }) => [key, { sourceText, text, status }]),
  );
}

/** The keys of the strings hidden on one branch. */
export async function readHiddenKeys(projectId: string, branchName: string) {
  const rows = await readStringRows(projectId, branchName);
  return rows.filter(({ isHidden }) => isHidden).map(({ key }) => key);
}

/** Whether a branch is active or merged. */
export async function readBranchStatus(projectId: string, branchName: string) {
  const [branch] = await db
    .select({ status: schema.projectBranches.status })
    .from(schema.projectBranches)
    .where(
      and(
        eq(schema.projectBranches.projectId, projectId),
        eq(schema.projectBranches.name, branchName),
      ),
    );
  return branch?.status ?? null;
}

/** When a branch was last synced from its parent, or null when it never was. */
export async function readLastSyncedAt(projectId: string, branchName: string) {
  const [branch] = await db
    .select({ lastSyncedAt: schema.projectBranches.lastSyncedAt })
    .from(schema.projectBranches)
    .where(
      and(
        eq(schema.projectBranches.projectId, projectId),
        eq(schema.projectBranches.name, branchName),
      ),
    );
  if (!branch) {
    throw new Error(`The project has no branch ${branchName}`);
  }
  return branch.lastSyncedAt;
}

type UploadOptions = { deleteMissing?: boolean };

function readSourceTexts(strings: Strings) {
  return Object.fromEntries(
    Object.entries(strings).map(([key, { sourceText }]) => [key, sourceText]),
  );
}

/** Uploads the source file with these strings to a branch, without waiting for its import. */
export async function startSourceUpload(
  page: Page,
  project: NativeProjectFixture,
  branchName: string,
  strings: Strings,
  { deleteMissing = false }: UploadOptions = {},
) {
  await pickUploadFileInBrowser(
    page,
    project,
    {
      name: SOURCE_FILE_NAME,
      mimeType: "application/json",
      content: `${JSON.stringify(readSourceTexts(strings), null, 2)}\n`,
    },
    branchName,
  );
  if (deleteMissing) {
    await page
      .getByRole("checkbox", { name: uiText(projectFilesPageContentMessages.deleteMissingKeys) })
      .check();
  }
  await uploadPickedFile(page, SOURCE_FILE_NAME);
}

/** Waits until an upload's import has left exactly these strings shown on a branch. */
export async function waitForSourceImport(projectId: string, branchName: string, strings: Strings) {
  await vi.waitFor(async () => {
    const shown = (await readStringRows(projectId, branchName)).filter(({ isHidden }) => !isHidden);
    expect(Object.fromEntries(shown.map(({ key, sourceText }) => [key, sourceText]))).toEqual(
      readSourceTexts(strings),
    );
  }, BACKGROUND_WORK);
}

/**
 * Uploads the source file with these strings to a branch, and waits until its import has changed
 * them. Strings the file no longer has are hidden, or deleted with `deleteMissing`.
 */
export async function uploadSource(
  page: Page,
  project: NativeProjectFixture,
  branchName: string,
  strings: Strings,
  options?: UploadOptions,
) {
  await startSourceUpload(page, project, branchName, strings, options);
  await waitForSourceImport(project.projectId, branchName, strings);
}

/**
 * Holds up an import on a branch: runs `upload`, and once its import waits to change the string
 * with this key, runs `meanwhile` and only then lets the import finish. The upload must change
 * that string. Nothing the import wrote shows before this returns.
 */
export async function holdImport(
  projectId: string,
  branchName: string,
  key: string,
  { upload, meanwhile }: { upload: () => Promise<void>; meanwhile: () => Promise<void> },
) {
  const { projectTranslationKeys: keys } = schema;
  await db.transaction(async (tx) => {
    // The lock any update of the row takes, so reading it still works.
    const held = await tx
      .select({ id: keys.id })
      .from(keys)
      .where(and(eq(keys.projectId, projectId), eq(keys.branchName, branchName), eq(keys.key, key)))
      .for("no key update");
    expect(held).toHaveLength(1);
    const self = await tx.execute<{ pid: number }>(sql`select pg_backend_pid() as pid`);
    const { pid } = self.rows[0]!;
    await upload();
    await vi.waitFor(async () => {
      const waiting = await db.execute(
        sql`select pid from pg_stat_activity where ${pid}::int = any(pg_blocking_pids(pid))`,
      );
      expect(waiting.rows).not.toHaveLength(0);
    }, BACKGROUND_WORK);
    await meanwhile();
  });
}

/** Saves these translations in the editor on one branch, and approves those that say approved. */
export async function translateInEditor(
  page: Page,
  project: NativeProjectFixture,
  branchName: string,
  strings: readonly StringState[],
) {
  await openContentEditor(page, project, SOURCE_FILE_NAME, branchName);
  for (const { sourceText, text, status } of strings) {
    const row = editorRow(page, sourceText);
    if (status === "approved") {
      await typeTranslation(page, row, text!);
      await approveButton(row).click();
    } else {
      await saveDraft(page, row, text!);
    }
    // Opening the next row or page before the save is done could lose it.
    await vi.waitFor(async () => {
      const saved = Object.values(await readStrings(project.projectId, branchName));
      expect(saved).toContainEqual({ sourceText, text, status });
    }, SAVED);
  }
}

/** Opens the Branches page and returns it. Look for rows inside it: toasts are list items too. */
export async function openBranchesPage(page: Page, project: NativeProjectFixture) {
  const testId = "page-project-branches";
  await openPage(
    page,
    organizationPath(project.organizationSlug, `/projects/${project.projectId}/branches`),
    testId,
  );
  return page.getByTestId(testId);
}

/** The row of a branch on the Branches page. */
export function branchRow(branchesPage: Locator, branchName: string) {
  return branchesPage.getByRole("listitem").filter({ hasText: branchName });
}

/** Waits for a message in the corner of the page. */
export async function waitForBranchToast(page: Page, text: string) {
  await toast(page, text).waitFor({ state: "visible", timeout: PAGE_TIMEOUT_MS });
}

function toast(page: Page, text: string) {
  return page.locator("[data-sonner-toast]").filter({ hasText: text });
}

type NewBranch = {
  name: string;
  title?: string;
  /** The branch to copy, as the form lists it: by title if it has one. `main` if left out. */
  copyFrom?: string;
};

/** The button that creates a branch. Only people who can manage branches have it. */
export function createBranchButton(branchesPage: Locator) {
  return branchesPage.getByRole("button", {
    name: uiText(projectBranchesPageContentMessages.createAction),
    exact: true,
  });
}

/** The branch the form copies from. The only select on the page. */
export function copyFromSelect(branchesPage: Locator) {
  return branchesPage.getByRole("combobox");
}

/** Fills in the form on the Branches page, without sending it. */
export async function fillBranchForm(
  page: Page,
  branchesPage: Locator,
  { name, title, copyFrom }: NewBranch,
) {
  await branchesPage
    .getByLabel(uiText(projectBranchesPageContentMessages.nameLabel), { exact: true })
    .fill(name);
  if (title !== undefined) {
    await branchesPage
      .getByLabel(uiText(projectBranchesPageContentMessages.titleLabel), { exact: true })
      .fill(title);
  }
  if (copyFrom !== undefined) {
    await copyFromSelect(branchesPage).click();
    const option = page.getByRole("option", { name: copyFrom, exact: true });
    await option.click();
    await option.waitFor({ state: "hidden", timeout: PAGE_TIMEOUT_MS });
  }
}

/** Creates a branch on the Branches page, which must be open. */
export async function submitBranch(page: Page, branchesPage: Locator, branch: NewBranch) {
  await fillBranchForm(page, branchesPage, branch);
  await createBranchButton(branchesPage).click();
  await waitForBranchToast(
    page,
    uiText(projectBranchesPageContentMessages.createSuccess, { name: branch.name }),
  );
  await branchRow(branchesPage, branch.name).waitFor({
    state: "visible",
    timeout: PAGE_TIMEOUT_MS,
  });
}

/** Opens the Branches page and makes a branch, from `main` unless told otherwise. */
export async function createBranch(
  page: Page,
  project: NativeProjectFixture,
  branchName: string,
  options: Omit<NewBranch, "name"> = {},
) {
  const branchesPage = await openBranchesPage(page, project);
  await submitBranch(page, branchesPage, { name: branchName, ...options });
  return branchesPage;
}

/** Turns a branch's protection on or off and waits until its row shows it. */
export async function setBranchProtected(
  branchesPage: Locator,
  branchName: string,
  isProtected: boolean,
) {
  const row = branchRow(branchesPage, branchName);
  await row.getByRole("switch").click();
  await row
    .getByText(uiText(projectBranchesPageContentMessages.protectedBadge), { exact: true })
    .waitFor({ state: isProtected ? "visible" : "detached", timeout: PAGE_TIMEOUT_MS });
}

/** The button that opens the sync dialog of a branch. `main` and a merged branch have none. */
export function syncButton(branchesPage: Locator, branchName: string) {
  return branchRow(branchesPage, branchName).getByRole("button", {
    name: uiText(projectBranchesPageContentMessages.syncAction),
    exact: true,
  });
}

/** Opens the Branches page and syncs a branch from its parent. */
export async function syncBranch(page: Page, project: NativeProjectFixture, branchName: string) {
  // Opened again for each sync, so the toast is this sync's.
  const branchesPage = await openBranchesPage(page, project);
  const dialog = await openDialog(
    page,
    syncButton(branchesPage, branchName),
    uiText(projectBranchesPageContentMessages.syncTitle, { name: branchName }),
  );
  await dialog
    .getByRole("button", {
      name: uiText(projectBranchesPageContentMessages.confirmSync),
      exact: true,
    })
    .click();
  await toast(
    page,
    uiText(projectBranchesPageContentMessages.syncSuccess, { name: branchName }),
  ).waitFor({ state: "visible", timeout: PAGE_TIMEOUT_MS });
  await dialog.waitFor({ state: "hidden", timeout: PAGE_TIMEOUT_MS });
}

/** The button that opens the merge dialog of a branch. A merged branch has none. */
export function mergeButton(branchesPage: Locator, branchName: string) {
  return branchRow(branchesPage, branchName).getByRole("button", {
    name: uiText(projectBranchesPageContentMessages.mergeAction),
    exact: true,
  });
}

/** Opens the merge dialog of a branch and waits until its preview shows exactly these counts. */
export async function openMergeDialog(
  page: Page,
  branchesPage: Locator,
  branchName: string,
  counts: { added: number; changed: number; conflicted: number; removed?: number },
) {
  const dialog = await openDialog(
    page,
    mergeButton(branchesPage, branchName),
    uiText(projectBranchesPageContentMessages.mergeTitle, { name: branchName }),
  );
  // The whole line, so a "removed" the test did not name does not match.
  const preview = [
    uiText(projectBranchesPageContentMessages.mergeAdded, { added: counts.added }),
    uiText(projectBranchesPageContentMessages.mergeChanged, { changed: counts.changed }),
    uiText(projectBranchesPageContentMessages.mergeConflicted, { conflicted: counts.conflicted }),
    ...(counts.removed
      ? [uiText(projectBranchesPageContentMessages.mergeRemoved, { removed: counts.removed })]
      : []),
  ].join(" · ");
  await dialog
    .getByText(preview, { exact: true })
    .waitFor({ state: "visible", timeout: PAGE_TIMEOUT_MS });
  return dialog;
}

/** The switch that hides on the parent what the branch removed. Only there when it removed some. */
export function hideRemovedSwitch(dialog: Locator) {
  return dialog.getByRole("switch", {
    name: uiText(projectBranchesPageContentMessages.mergePropagateRemovals),
  });
}

/** Chooses who wins conflicts and presses Merge in the open dialog, without waiting for it. */
export async function submitMerge(page: Page, dialog: Locator, choice: MessageDescriptor) {
  // The only select in the dialog, and it has no label to find it by.
  await dialog.getByRole("combobox").click();
  await page.getByRole("option", { name: uiText(choice), exact: true }).click();
  await dialog
    .getByRole("button", {
      name: uiText(projectBranchesPageContentMessages.confirmMerge),
      exact: true,
    })
    .click();
}

/** Merges with the open dialog, and waits for the merge to end. */
export async function confirmMerge(
  page: Page,
  dialog: Locator,
  branchName: string,
  choice: MessageDescriptor,
) {
  await submitMerge(page, dialog, choice);
  await toast(
    page,
    uiText(projectBranchesPageContentMessages.mergeSuccess, { name: branchName }),
  ).waitFor({ state: "visible", timeout: PAGE_TIMEOUT_MS });
  await dialog.waitFor({ state: "hidden", timeout: PAGE_TIMEOUT_MS });
}

/** The button that asks to delete a branch. `main` and a merged branch have none. */
export function deleteButton(branchesPage: Locator, branchName: string) {
  return branchRow(branchesPage, branchName).getByRole("button", {
    name: uiText(projectBranchesPageContentMessages.deleteAction),
    exact: true,
  });
}

/** Asks to delete a branch and returns the confirmation, still open. */
export async function openDeleteDialog(page: Page, branchesPage: Locator, branchName: string) {
  await deleteButton(branchesPage, branchName).click();
  const dialog = page.getByRole("alertdialog", {
    name: uiText(projectBranchesPageContentMessages.deleteTitle, { name: branchName }),
  });
  await dialog.waitFor({ state: "visible", timeout: PAGE_TIMEOUT_MS });
  return dialog;
}

/** Confirms the open confirmation. It closes only once the branch is deleted. */
export async function confirmDelete(dialog: Locator) {
  await dialog
    .getByRole("button", {
      name: uiText(projectBranchesPageContentMessages.confirmDelete),
      exact: true,
    })
    .click();
}

/** Deletes a branch without merging it, and confirms. */
export async function deleteBranch(page: Page, branchesPage: Locator, branchName: string) {
  const dialog = await openDeleteDialog(page, branchesPage, branchName);
  await confirmDelete(dialog);
  await dialog.waitFor({ state: "hidden", timeout: PAGE_TIMEOUT_MS });
  await waitForBranchToast(
    page,
    uiText(projectBranchesPageContentMessages.deleteSuccess, { name: branchName }),
  );
  await branchRow(branchesPage, branchName).waitFor({
    state: "detached",
    timeout: PAGE_TIMEOUT_MS,
  });
}

/** A project's branches by name, each with the name of the branch it was made from. */
export async function readBranches(projectId: string) {
  const rows = await db
    .select({
      id: schema.projectBranches.id,
      name: schema.projectBranches.name,
      title: schema.projectBranches.title,
      baseBranchId: schema.projectBranches.baseBranchId,
      isDefault: schema.projectBranches.isDefault,
      isProtected: schema.projectBranches.isProtected,
      status: schema.projectBranches.status,
    })
    .from(schema.projectBranches)
    .where(eq(schema.projectBranches.projectId, projectId));
  const names = new Map(rows.map(({ id, name }) => [id, name]));
  return Object.fromEntries(
    rows.map(({ id: _id, name, baseBranchId, ...branch }) => [
      name,
      { ...branch, parent: baseBranchId ? names.get(baseBranchId) : null },
    ]),
  );
}

/**
 * What a branch holds: the stored upload of each file version, and the strings in file order, one
 * row for each translation. It has no ids, so a branch equals the one it was copied from.
 */
export async function readBranchContent(projectId: string, branchName: string) {
  const { projectTranslationKeys, projectTranslations } = schema;
  const { repositorySourceFiles, repositorySourceFileVersions } = schema;
  const [files, strings] = await Promise.all([
    db
      .select({
        sourcePath: repositorySourceFiles.sourcePath,
        storedFileId: repositorySourceFileVersions.storedFileId,
      })
      .from(repositorySourceFiles)
      .leftJoin(
        repositorySourceFileVersions,
        eq(repositorySourceFileVersions.repositorySourceFileId, repositorySourceFiles.id),
      )
      .where(
        and(
          eq(repositorySourceFiles.projectId, projectId),
          eq(repositorySourceFiles.branchName, branchName),
        ),
      )
      .orderBy(repositorySourceFiles.sourcePath, repositorySourceFileVersions.createdAt),
    db
      .select({
        sourcePath: repositorySourceFiles.sourcePath,
        position: projectTranslationKeys.position,
        key: projectTranslationKeys.key,
        sourceText: projectTranslationKeys.sourceText,
        locale: projectTranslations.targetLocale,
        text: projectTranslations.text,
        status: projectTranslations.status,
        reviewedByUserId: projectTranslations.reviewedByUserId,
      })
      .from(projectTranslationKeys)
      .leftJoin(
        repositorySourceFiles,
        eq(repositorySourceFiles.id, projectTranslationKeys.repositorySourceFileId),
      )
      .leftJoin(
        projectTranslations,
        eq(projectTranslations.translationKeyId, projectTranslationKeys.id),
      )
      .where(
        and(
          eq(projectTranslationKeys.projectId, projectId),
          eq(projectTranslationKeys.branchName, branchName),
        ),
      )
      .orderBy(
        repositorySourceFiles.sourcePath,
        projectTranslationKeys.position,
        projectTranslationKeys.key,
        projectTranslations.targetLocale,
      ),
  ]);
  return { files, strings };
}
