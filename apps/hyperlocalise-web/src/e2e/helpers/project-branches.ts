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
import { and, asc, eq } from "drizzle-orm";
import type { Locator, Page } from "playwright";
import type { MessageDescriptor } from "react-intl";
import { expect, vi } from "vite-plus/test";

import { projectBranchesPageContentMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/branches/_components/project-branches-page-content.messages";
import { db, schema } from "@/lib/database/client";

import { organizationPath } from "../constants";
import { openDialog, openPage } from "../fixtures/browser";
import { editorRow, openContentEditor, saveDraft } from "./content-editor-fixture";
import type { NativeProjectFixture } from "./issue-sheet-fixture";
import { uploadFileInBrowser } from "./project-files";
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

/** Every string on one branch of a project with its French translation, hidden ones too. */
export async function readStringRows(projectId: string, branchName: string) {
  const { projectTranslationKeys: keys, projectTranslations: translations } = schema;
  return db
    .select({
      id: keys.id,
      key: keys.key,
      sourceText: keys.sourceText,
      isHidden: keys.isHidden,
      text: translations.text,
      status: translations.status,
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

/**
 * Uploads the source file with these strings to a branch, and waits until its import has changed
 * them. The import hides the strings the file no longer has.
 */
export async function uploadSource(
  page: Page,
  project: NativeProjectFixture,
  branchName: string,
  strings: Strings,
) {
  const sourceTexts = Object.fromEntries(
    Object.entries(strings).map(([key, { sourceText }]) => [key, sourceText]),
  );
  await uploadFileInBrowser(
    page,
    project,
    {
      name: SOURCE_FILE_NAME,
      mimeType: "application/json",
      content: `${JSON.stringify(sourceTexts, null, 2)}\n`,
    },
    branchName,
  );
  await vi.waitFor(async () => {
    const shown = (await readStringRows(project.projectId, branchName)).filter(
      ({ isHidden }) => !isHidden,
    );
    expect(Object.fromEntries(shown.map(({ key, sourceText }) => [key, sourceText]))).toEqual(
      sourceTexts,
    );
  }, BACKGROUND_WORK);
}

/** Saves the translations of these strings in the editor, on one branch. */
export async function translateInEditor(
  page: Page,
  project: NativeProjectFixture,
  branchName: string,
  strings: readonly StringState[],
) {
  await openContentEditor(page, project, SOURCE_FILE_NAME, branchName);
  for (const { sourceText, text, status } of strings) {
    await saveDraft(page, editorRow(page, sourceText), text!);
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

function toast(page: Page, text: string) {
  return page.locator("[data-sonner-toast]").filter({ hasText: text });
}

/** Makes a branch from `main`, or from the parent branch named here. */
export async function createBranch(
  page: Page,
  project: NativeProjectFixture,
  branchName: string,
  parentName?: string,
) {
  const branchesPage = await openBranchesPage(page, project);
  if (parentName) {
    // The only select on the page.
    await branchesPage.getByRole("combobox").click();
    await page.getByRole("option", { name: parentName, exact: true }).click();
  }
  await branchesPage
    .getByLabel(uiText(projectBranchesPageContentMessages.nameLabel), { exact: true })
    .fill(branchName);
  await branchesPage
    .getByRole("button", {
      name: uiText(projectBranchesPageContentMessages.createAction),
      exact: true,
    })
    .click();
  await toast(
    page,
    uiText(projectBranchesPageContentMessages.createSuccess, { name: branchName }),
  ).waitFor({ state: "visible", timeout: PAGE_TIMEOUT_MS });
  await branchRow(branchesPage, branchName).waitFor({ state: "visible", timeout: PAGE_TIMEOUT_MS });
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

/** Protects a branch, and waits for its badge. */
export async function protectBranch(branchesPage: Locator, branchName: string) {
  const row = branchRow(branchesPage, branchName);
  await row
    .getByRole("switch", { name: uiText(projectBranchesPageContentMessages.protectLabel) })
    .click();
  await row
    .getByText(uiText(projectBranchesPageContentMessages.protectedBadge), { exact: true })
    .waitFor({ state: "visible", timeout: PAGE_TIMEOUT_MS });
}

/** Deletes a branch without merging it. The page does not ask first. */
export async function deleteBranch(page: Page, branchesPage: Locator, branchName: string) {
  const row = branchRow(branchesPage, branchName);
  await row
    .getByRole("button", {
      name: uiText(projectBranchesPageContentMessages.deleteAction),
      exact: true,
    })
    .click();
  await toast(
    page,
    uiText(projectBranchesPageContentMessages.deleteSuccess, { name: branchName }),
  ).waitFor({ state: "visible", timeout: PAGE_TIMEOUT_MS });
  await row.waitFor({ state: "detached", timeout: PAGE_TIMEOUT_MS });
}
