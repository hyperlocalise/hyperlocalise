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

function toast(page: Page, text: string) {
  return page.locator("[data-sonner-toast]").filter({ hasText: text });
}

/** Makes a branch from `main`, which the form copies from unless told otherwise. */
export async function createBranch(page: Page, project: NativeProjectFixture, branchName: string) {
  const branchesPage = await openBranchesPage(page, project);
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

/** A string and its translation; both null when it has none. */
export type BranchString = { sourceText: string; text: string | null; status: string | null };
export type BranchStrings = Record<string, BranchString>;

/** The strings on one branch of a project with their translations, by key. French by default. */
export async function readBranchStrings(
  projectId: string,
  branchName: string,
  targetLocale = "fr-FR",
): Promise<BranchStrings> {
  const rows = await db
    .select({
      key: schema.projectTranslationKeys.key,
      sourceText: schema.projectTranslationKeys.sourceText,
      text: schema.projectTranslations.text,
      status: schema.projectTranslations.status,
    })
    .from(schema.projectTranslationKeys)
    .leftJoin(
      schema.projectTranslations,
      and(
        eq(schema.projectTranslations.translationKeyId, schema.projectTranslationKeys.id),
        eq(schema.projectTranslations.targetLocale, targetLocale),
      ),
    )
    .where(
      and(
        eq(schema.projectTranslationKeys.projectId, projectId),
        eq(schema.projectTranslationKeys.branchName, branchName),
      ),
    );
  return Object.fromEntries(rows.map(({ key, ...string }) => [key, string]));
}
