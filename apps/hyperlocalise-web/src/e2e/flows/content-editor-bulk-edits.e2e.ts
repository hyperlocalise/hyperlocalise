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
import type { Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { contentEditorSegmentRevisionsMessages } from "@/components/content-editor/activity-log/content-editor-segment-revisions.messages";
import { groupMessages } from "@/components/content-editor/groups/content-editor-groups.messages";
import { contentEditorFindReplaceMessages } from "@/components/content-editor/queue/content-editor-find-replace.messages";
import {
  contentEditorOverflowMenuMessages,
  contentEditorSegmentActionsMessages,
} from "@/components/content-editor/shared/content-editor-chrome.messages";
import { viewToolbarMessages } from "@/components/ui/view-toolbar.messages";
import type { OrganizationMembershipRole } from "@/lib/database/types";

import { getE2ePage, loginWithRole, openDialog, useE2eBrowser } from "../fixtures/browser";
import {
  chooseStringAction,
  editorRow,
  lockString,
  openContentEditor,
  provisionEditorFixture,
  readTranslations,
  saveDraft,
  seedTaskForFile,
  type SeededString,
  chooseDisplayOption,
} from "../helpers/content-editor-fixture";
import { uiText } from "../helpers/ui-text";

/** Time for a save to reach the database after the click. */
const SAVED = { timeout: 15_000, interval: 250 };
const TEST_TIMEOUT_MS = 180_000;

/** Four copies of one source string: two a translator may change and two they may not. */
const COPIES: SeededString[] = [
  { key: "header.save", sourceText: "Save changes", text: "Sauver" },
  { key: "footer.save", sourceText: "Save changes", text: "Sauver", status: "draft" },
  { key: "legal.save", sourceText: "Save changes", text: "Sauver", locked: true },
  { key: "dialog.save", sourceText: "Save changes", text: "Sauver", status: "approved" },
];

/** Signs in with this role and opens a new file with these strings in the editor. */
async function openEditorAs(role: OrganizationMembershipRole, strings: SeededString[]) {
  const page = getE2ePage();
  await page.context().clearCookies();
  const identity = await loginWithRole(page, role);
  const fixture = await provisionEditorFixture(identity, strings);
  // A translator changes only the strings an open task of theirs gives them.
  if (role === "translator") {
    await seedTaskForFile(fixture.project, fixture.project.userId, fixture.file);
  }
  await openContentEditor(page, fixture.project, fixture.file.sourcePath);
  return { page, ...fixture };
}

/** Puts identical strings on one row and saves one translation for all of them. */
async function saveMergedRow(page: Page, text: string) {
  await chooseDisplayOption(page, viewToolbarMessages.groupingLabel, "grouped");
  const row = editorRow(page, "Save changes");
  // The copies show the count for a moment before they become one row.
  await vi.waitFor(async () => {
    expect(await row.count()).toBe(1);
    expect(await row.getByText(uiText(groupMessages.occurrenceBadge, { count: 4 })).count()).toBe(
      1,
    );
  }, SAVED);
  await saveDraft(page, row, text);
  return row;
}

// Only people who cannot approve are kept from approved text. A reviewer may change it, so these
// tests sign in as a translator, or as a developer for find and replace, which translators may
// not use.
describe("editor changes that reach many strings", () => {
  useE2eBrowser();

  it(
    "saves one translation to every identical string except locked and approved ones",
    async () => {
      const { page, project } = await openEditorAs("translator", COPIES);

      await saveMergedRow(page, "Enregistrer");

      await vi.waitFor(async () => {
        expect(await readTranslations(project.projectId)).toEqual({
          "header.save": { text: "Enregistrer", status: "draft" },
          "footer.save": { text: "Enregistrer", status: "draft" },
          "legal.save": { text: "Sauver", status: "needs_review" },
          "dialog.save": { text: "Sauver", status: "approved" },
        });
      }, SAVED);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "undoes a merged save, leaving a copy locked since then alone",
    async () => {
      const { page, project, file } = await openEditorAs("translator", COPIES);
      const row = await saveMergedRow(page, "Enregistrer");
      await vi.waitFor(async () => {
        const saved = await readTranslations(project.projectId);
        expect(saved["footer.save"]!.text).toBe("Enregistrer");
      }, SAVED);
      await lockString(project, file.keyIds["footer.save"]!);

      await chooseStringAction(page, row, contentEditorSegmentActionsMessages.activity);
      await page
        .getByRole("button", { name: uiText(contentEditorSegmentRevisionsMessages.undo) })
        .first()
        .click();
      await page
        .getByRole("alertdialog")
        .getByRole("button", { name: uiText(contentEditorSegmentRevisionsMessages.undoConfirm) })
        .click();
      await page
        .getByText(uiText(contentEditorSegmentRevisionsMessages.undoDone, { count: 1 }))
        .waitFor({ state: "visible" });

      expect(await readTranslations(project.projectId)).toEqual({
        "header.save": { text: "Sauver", status: "needs_review" },
        "footer.save": { text: "Enregistrer", status: "draft" },
        "legal.save": { text: "Sauver", status: "needs_review" },
        "dialog.save": { text: "Sauver", status: "approved" },
      });
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "previews a replace, skips locked and approved strings, and undoes it",
    async () => {
      // A developer edits without approving, so approved text is still left alone.
      const { page, project } = await openEditorAs("developer", [
        { key: "cart.open", sourceText: "Open the cart", text: "Ouvrir le panier" },
        {
          key: "cart.empty",
          sourceText: "Empty the cart",
          text: "Vider le panier",
          status: "draft",
        },
        { key: "cart.terms", sourceText: "Cart terms", text: "Conditions du panier", locked: true },
        { key: "cart.title", sourceText: "Your cart", text: "Votre panier", status: "approved" },
        { key: "home.hello", sourceText: "Hello", text: "Bonjour" },
      ]);
      const before = await readTranslations(project.projectId);

      await page
        .getByRole("button", { name: uiText(contentEditorOverflowMenuMessages.triggerAria) })
        .first()
        .click();
      const dialog = await openDialog(
        page,
        page.getByRole("menuitem", { name: uiText(contentEditorOverflowMenuMessages.findReplace) }),
        uiText(contentEditorFindReplaceMessages.title),
      );
      await dialog
        .getByLabel(uiText(contentEditorFindReplaceMessages.findLabel), { exact: true })
        .fill("panier");
      await dialog
        .getByLabel(uiText(contentEditorFindReplaceMessages.replaceLabel))
        .fill("chariot");
      await dialog
        .getByRole("button", { name: uiText(contentEditorFindReplaceMessages.find), exact: true })
        .click();

      // The preview shows each match, what it would become, and why one is left alone.
      const match = dialog.getByTestId("find-replace-current");
      const previewed = [
        ["cart.open", "Ouvrir le chariot"],
        ["cart.empty", "Vider le chariot"],
        ["cart.terms", uiText(contentEditorFindReplaceMessages.skipReasonLocked)],
        ["cart.title", uiText(contentEditorFindReplaceMessages.skipReasonApproved)],
      ] as const;
      for (const [index, [key, shown]] of previewed.entries()) {
        if (index > 0) {
          await dialog
            .getByRole("button", {
              name: uiText(contentEditorFindReplaceMessages.skip),
              exact: true,
            })
            .click();
        }
        await match.filter({ hasText: key }).getByText(shown).waitFor({ state: "visible" });
      }
      expect(await readTranslations(project.projectId)).toEqual(before);

      await dialog
        .getByRole("button", {
          name: uiText(contentEditorFindReplaceMessages.replaceAll, { count: 2 }),
        })
        .click();
      await dialog
        .getByRole("button", {
          name: uiText(contentEditorFindReplaceMessages.confirm),
          exact: true,
        })
        .click();
      const undo = page
        .locator("[data-sonner-toast]")
        .getByRole("button", { name: uiText(contentEditorFindReplaceMessages.undo) });
      await undo.waitFor({ state: "visible" });
      expect(await readTranslations(project.projectId)).toEqual({
        ...before,
        "cart.open": { text: "Ouvrir le chariot", status: "draft" },
        "cart.empty": { text: "Vider le chariot", status: "draft" },
      });

      await undo.click();
      await page
        .getByText(uiText(contentEditorFindReplaceMessages.undone))
        .waitFor({ state: "visible" });
      expect(await readTranslations(project.projectId)).toEqual(before);
    },
    TEST_TIMEOUT_MS,
  );

  it(
    "restores an older version without its approval",
    async () => {
      // Only someone who can approve may edit the approved text this starts from.
      const { page, project } = await openEditorAs("admin", [
        { key: "home.hello", sourceText: "Hello", text: "Bonjour", status: "approved" },
      ]);
      const row = editorRow(page, "Hello");
      for (const text of ["Salut", "Coucou"]) {
        await saveDraft(page, row, text);
        await vi.waitFor(async () => {
          expect(await readTranslations(project.projectId)).toEqual({
            "home.hello": { text, status: "draft" },
          });
        }, SAVED);
      }

      await chooseStringAction(page, row, contentEditorSegmentActionsMessages.activity);
      const versions = page.getByRole("listitem");
      // The list shows a version's stored status, not a label.
      await versions
        .filter({ hasText: "approved" })
        .getByRole("button", { name: uiText(contentEditorSegmentRevisionsMessages.restore) })
        .click();
      await page
        .getByText(uiText(contentEditorSegmentRevisionsMessages.restored))
        .waitFor({ state: "visible" });

      expect(await readTranslations(project.projectId)).toEqual({
        "home.hello": { text: "Bonjour", status: "needs_review" },
      });
    },
    TEST_TIMEOUT_MS,
  );
});
