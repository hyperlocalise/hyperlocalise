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
import { and, eq } from "drizzle-orm";
import type { Locator, Page } from "playwright";
import type { MessageDescriptor } from "react-intl";

import { projectBranchesPageContentMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/branches/_components/project-branches-page-content.messages";
import { db, schema } from "@/lib/database/client";

import { organizationPath } from "../constants";
import { openDialog, openPage } from "../fixtures/browser";
import type { NativeProjectFixture } from "./issue-sheet-fixture";
import { uiText } from "./ui-text";

const PAGE_TIMEOUT_MS = 30_000;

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
  counts: { added: number; changed: number; conflicted: number },
) {
  const dialog = await openDialog(
    page,
    mergeButton(branchesPage, branchName),
    uiText(projectBranchesPageContentMessages.mergeTitle, { name: branchName }),
  );
  // The whole line, so an extra "removed" does not match.
  const preview = [
    uiText(projectBranchesPageContentMessages.mergeAdded, { added: counts.added }),
    uiText(projectBranchesPageContentMessages.mergeChanged, { changed: counts.changed }),
    uiText(projectBranchesPageContentMessages.mergeConflicted, { conflicted: counts.conflicted }),
  ].join(" · ");
  await dialog
    .getByText(preview, { exact: true })
    .waitFor({ state: "visible", timeout: PAGE_TIMEOUT_MS });
  return dialog;
}

/** Picks what to keep on conflicts in an open merge dialog, and merges the branch. */
export async function confirmMerge(
  page: Page,
  dialog: Locator,
  branchName: string,
  choice: MessageDescriptor,
) {
  // The only select in the dialog, and it has no label to find it by.
  await dialog.getByRole("combobox").click();
  await page.getByRole("option", { name: uiText(choice), exact: true }).click();
  await dialog
    .getByRole("button", {
      name: uiText(projectBranchesPageContentMessages.confirmMerge),
      exact: true,
    })
    .click();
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

/** Confirms the open confirmation. The page closes it whether or not the branch can be deleted. */
export async function confirmDelete(dialog: Locator) {
  await dialog
    .getByRole("button", {
      name: uiText(projectBranchesPageContentMessages.confirmDelete),
      exact: true,
    })
    .click();
  await dialog.waitFor({ state: "hidden", timeout: PAGE_TIMEOUT_MS });
}

/** Deletes a branch without merging it, and confirms. */
export async function deleteBranch(page: Page, branchesPage: Locator, branchName: string) {
  await confirmDelete(await openDeleteDialog(page, branchesPage, branchName));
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
