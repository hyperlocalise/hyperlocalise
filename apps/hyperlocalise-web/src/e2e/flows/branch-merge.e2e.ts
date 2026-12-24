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
import { describe, expect, it } from "vite-plus/test";

import { projectBranchesPageContentMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/branches/_components/project-branches-page-content.messages";

import { getE2ePage, loginAsAdmin, useE2eBrowser } from "../fixtures/browser";
import { editorRow, openContentEditor, seedTranslations } from "../helpers/content-editor-fixture";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import {
  branchRow,
  confirmMerge,
  createBranch,
  mergeButton,
  openBranchesPage,
  openMergeDialog,
  readStrings,
  SOURCE_FILE_NAME,
  type Strings,
  translateInEditor,
  uploadSource,
} from "../helpers/project-branches";
import { uiText } from "../helpers/ui-text";

/** Three uploads, each with a background import, and the editor opened three times. */
const TEST_TIMEOUT_MS = 420_000;
const PAGE_TIMEOUT_MS = 30_000;
const TARGET_LOCALE = "fr-FR";
const BRANCH = "release-checkout";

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

describe("merging a version branch with conflicts", () => {
  useE2eBrowser();

  // @journey branch.merge.clash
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

  // @journey branch.merge.clash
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
