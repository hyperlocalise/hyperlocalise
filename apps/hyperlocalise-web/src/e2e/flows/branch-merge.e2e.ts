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
import { and, eq } from "drizzle-orm";
import type { Locator, Page } from "playwright";
import type { MessageDescriptor } from "react-intl";
import { describe, expect, it, vi } from "vite-plus/test";

import { projectBranchesPageContentMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/branches/_components/project-branches-page-content.messages";
import { db, schema } from "@/lib/database/client";

import { organizationPath } from "../constants";
import { getE2ePage, loginAsAdmin, openDialog, openPage, useE2eBrowser } from "../fixtures/browser";
import {
  editorRow,
  openContentEditor,
  saveDraft,
  seedTranslations,
} from "../helpers/content-editor-fixture";
import {
  provisionNativeProjectFixture,
  type NativeProjectFixture,
} from "../helpers/issue-sheet-fixture";
import { uploadFileInBrowser } from "../helpers/project-files";
import { BACKGROUND_WORK } from "../helpers/public-api";
import { uiText } from "../helpers/ui-text";

/** Three uploads, each with a background import, and the editor opened three times. */
const TEST_TIMEOUT_MS = 420_000;
const SAVED = { timeout: 30_000, interval: 500 };
const PAGE_TIMEOUT_MS = 30_000;
const TARGET_LOCALE = "fr-FR";
const SOURCE_FILE_NAME = "checkout.json";
const BRANCH = "release-checkout";

type StringState = { sourceText: string; text: string | null; status: string | null };
type Strings = Record<string, StringState>;

/** What `main` holds when the branch is made. */
const BASE = {
  title: { sourceText: "Your basket", text: "Votre panier", status: "approved" },
  pay: { sourceText: "Pay now", text: "Payer", status: "needs_review" },
  open: { sourceText: "Open the cart", text: "Ouvrir le panier", status: "needs_review" },
  help: { sourceText: "Need a hand?", text: "Besoin d'aide ?", status: "needs_review" },
  total: { sourceText: "Grand total", text: "Total général", status: "approved" },
} as const satisfies Strings;

/**
 * After the branch point, both sides translate `pay` and reword `total`, each in its own way. A
 * reworded string goes back to review. Only `main` changes `help`.
 */
const MAIN_CHANGED = {
  ...BASE,
  pay: { ...BASE.pay, text: "Payer maintenant", status: "draft" },
  help: { ...BASE.help, text: "Une question ?", status: "draft" },
  total: { ...BASE.total, sourceText: "Order total", status: "needs_review" },
} as const satisfies Strings;

/** Only the branch changes `open` and adds `promo`, which nobody has translated. */
const BRANCH_CHANGED = {
  ...BASE,
  pay: { ...BASE.pay, text: "Régler la commande", status: "draft" },
  open: { ...BASE.open, text: "Voir mon panier", status: "draft" },
  total: { ...BASE.total, sourceText: "Amount due", status: "needs_review" },
  promo: { sourceText: "Add a code", text: null, status: null },
} as const satisfies Strings;

/** What a merge leaves on `main` whatever the choice: each side's own changes. */
const MERGED_WITHOUT_CONFLICTS = {
  title: BASE.title,
  open: BRANCH_CHANGED.open,
  help: MAIN_CHANGED.help,
  promo: BRANCH_CHANGED.promo,
} as const satisfies Strings;

/** The source file with the source text of these strings. */
const sourceFile = (strings: Strings) => ({
  name: SOURCE_FILE_NAME,
  mimeType: "application/json",
  content: `${JSON.stringify(
    Object.fromEntries(Object.entries(strings).map(([key, { sourceText }]) => [key, sourceText])),
    null,
    2,
  )}\n`,
});

/** The strings on one branch of a project with their French translations, by key. */
async function readStrings(projectId: string, branchName: string): Promise<Strings> {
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
        eq(schema.projectTranslations.targetLocale, TARGET_LOCALE),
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

/** Uploads the source file to a branch and waits until its import has changed the strings. */
async function uploadSource(
  page: Page,
  project: NativeProjectFixture,
  branchName: string,
  strings: Strings,
) {
  await uploadFileInBrowser(page, project, sourceFile(strings), branchName);
  const sourceTexts = (from: Strings) =>
    Object.fromEntries(Object.entries(from).map(([key, { sourceText }]) => [key, sourceText]));
  await vi.waitFor(async () => {
    expect(sourceTexts(await readStrings(project.projectId, branchName))).toEqual(
      sourceTexts(strings),
    );
  }, BACKGROUND_WORK);
}

/** Saves the translations of these strings in the editor, on one branch. */
async function translateInEditor(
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
async function openBranchesPage(page: Page, project: NativeProjectFixture) {
  const testId = "page-project-branches";
  await openPage(
    page,
    organizationPath(project.organizationSlug, `/projects/${project.projectId}/branches`),
    testId,
  );
  return page.getByTestId(testId);
}

function branchRow(branchesPage: Locator, branchName: string) {
  return branchesPage.getByRole("listitem").filter({ hasText: branchName });
}

function toast(page: Page, text: string) {
  return page.locator("[data-sonner-toast]").filter({ hasText: text });
}

/** Makes a branch from `main`, which the form copies from unless told otherwise. */
async function createBranch(page: Page, project: NativeProjectFixture, branchName: string) {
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
function mergeButton(branchesPage: Locator, branchName: string) {
  return branchRow(branchesPage, branchName).getByRole("button", {
    name: uiText(projectBranchesPageContentMessages.mergeAction),
    exact: true,
  });
}

/** Opens the merge dialog of a branch and waits until its preview shows exactly these counts. */
async function openMergeDialog(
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
async function confirmMerge(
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

describe("merging a version branch with conflicts", () => {
  useE2eBrowser();

  it.each([
    {
      kept: "the parent",
      choice: projectBranchesPageContentMessages.mergeUseBase,
      conflicts: { pay: MAIN_CHANGED.pay, total: MAIN_CHANGED.total },
    },
    {
      kept: "the branch",
      choice: projectBranchesPageContentMessages.mergeUseBranch,
      conflicts: { pay: BRANCH_CHANGED.pay, total: BRANCH_CHANGED.total },
    },
  ])(
    "keeps the text of $kept on conflicts, and what only one side changed",
    async ({ choice, conflicts }) => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const identity = await loginAsAdmin(page);
      const project = await provisionNativeProjectFixture(identity, "Branch merge E2E");
      const { projectId } = project;

      await uploadSource(page, project, "main", BASE);
      await seedTranslations(project, TARGET_LOCALE, BASE);
      await createBranch(page, project, BRANCH);
      expect(await readStrings(projectId, BRANCH)).toEqual(BASE);

      await uploadSource(page, project, BRANCH, BRANCH_CHANGED);
      await translateInEditor(page, project, BRANCH, [BRANCH_CHANGED.pay, BRANCH_CHANGED.open]);
      // Nothing done on the branch reaches main before the merge, and the other way round.
      expect(await readStrings(projectId, "main")).toEqual(BASE);
      await uploadSource(page, project, "main", MAIN_CHANGED);
      await translateInEditor(page, project, "main", [MAIN_CHANGED.pay, MAIN_CHANGED.help]);
      expect(await readStrings(projectId, "main")).toEqual(MAIN_CHANGED);
      expect(await readStrings(projectId, BRANCH)).toEqual(BRANCH_CHANGED);

      const branchesPage = await openBranchesPage(page, project);
      // `promo`, then `open`, then `pay` and `total`. `help` is main's own change, so it is in no
      // count.
      const dialog = await openMergeDialog(page, branchesPage, BRANCH, {
        added: 1,
        changed: 1,
        conflicted: 2,
      });
      expect(await readStrings(projectId, "main")).toEqual(MAIN_CHANGED);
      await confirmMerge(page, dialog, BRANCH, choice);

      const merged: Strings = { ...MERGED_WITHOUT_CONFLICTS, ...conflicts };
      expect(await readStrings(projectId, "main")).toEqual(merged);

      // The branch stays in the list as merged. Its strings are gone and it cannot merge again.
      await branchRow(branchesPage, BRANCH)
        .getByText(uiText(projectBranchesPageContentMessages.mergedBadge), { exact: true })
        .waitFor({ state: "visible", timeout: PAGE_TIMEOUT_MS });
      expect(await mergeButton(branchesPage, BRANCH).count()).toBe(0);
      expect(await readStrings(projectId, BRANCH)).toEqual({});

      await openContentEditor(page, project, SOURCE_FILE_NAME);
      for (const { sourceText, text } of Object.values(merged)) {
        await editorRow(page, sourceText)
          .filter({ hasText: text ?? sourceText })
          .waitFor({ state: "visible", timeout: PAGE_TIMEOUT_MS });
      }
      expect(await page.locator("[data-segment-row]").count()).toBe(Object.keys(merged).length);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "does not give the parent a translation of source text it did not take",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const identity = await loginAsAdmin(page);
      const project = await provisionNativeProjectFixture(identity, "Branch merge E2E");
      const { projectId } = project;
      // Not approved. Rewording an approved string changes its status on main too, which makes the
      // translation a conflict of its own.
      const base = {
        total: { sourceText: "Grand total", text: "Total général", status: "needs_review" },
      } as const satisfies Strings;
      const onMain: Strings = { total: { ...base.total, sourceText: "Order total" } };
      const reworded = { ...base.total, sourceText: "Amount due" };
      const onBranch = { ...reworded, text: "Montant dû", status: "draft" };

      await uploadSource(page, project, "main", base);
      await seedTranslations(project, TARGET_LOCALE, base);
      await createBranch(page, project, BRANCH);
      await uploadSource(page, project, BRANCH, { total: reworded });
      await translateInEditor(page, project, BRANCH, [onBranch]);
      await uploadSource(page, project, "main", onMain);
      expect(await readStrings(projectId, "main")).toEqual(onMain);
      expect(await readStrings(projectId, BRANCH)).toEqual({ total: onBranch });

      const branchesPage = await openBranchesPage(page, project);
      const dialog = await openMergeDialog(page, branchesPage, BRANCH, {
        added: 0,
        changed: 0,
        conflicted: 1,
      });
      await confirmMerge(page, dialog, BRANCH, projectBranchesPageContentMessages.mergeUseBase);

      // "Montant dû" translates the branch's "Amount due", which main did not take.
      expect(await readStrings(projectId, "main")).toEqual(onMain);
    },
    TEST_TIMEOUT_MS,
  );
});
