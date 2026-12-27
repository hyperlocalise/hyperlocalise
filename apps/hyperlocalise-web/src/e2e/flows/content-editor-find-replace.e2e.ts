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

import { describe, expect, it, vi } from "vite-plus/test";

import { contentEditorSegmentRevisionsMessages } from "@/packages/content-editor/viewing-activity/string-versions.messages";
import { contentEditorFindReplaceMessages as messages } from "@/packages/content-editor/replacing-text/find-replace-dialog.messages";
import { contentEditorQueueFilterCategoryMessages } from "@/packages/content-editor/filtering-strings/filter-categories.messages";
import { selectionResult } from "../helpers/done-mark";
import { contentEditorOverflowMenuMessages } from "../../packages/content-editor/using-toolbar/more-menu.messages";
import { contentEditorSegmentActionsMessages } from "../../packages/content-editor/changing-strings/string-actions.messages";
import { filterNameMessages } from "../../packages/content-editor/filtering-strings/filter-names.messages";
import type { OrganizationMembershipRole } from "@/lib/database/types";

import { getE2ePage, loginWithRole, useE2eBrowser } from "../fixtures/browser";
import {
  chooseStringAction,
  editorRow,
  filterQueue,
  openContentEditor,
  provisionEditorFixture,
  readRevisions,
  readTranslations,
  seedTaskForFile,
  SAVED,
  type SeededString,
} from "../helpers/content-editor-fixture";
import {
  isReplaceApply,
  listedKeys,
  openFindReplace,
  provisionMultiFileFixture,
  replaceAll,
  replaceUndoButton,
  runFind,
  seedManyMatchingStrings,
  type MultiFileSpec,
} from "../helpers/find-replace-fixture";
import { captureGoSvcAuth, callGoSvc, goSvcOrgUrl } from "../helpers/glossary-access-fixture";
import { uiPattern, uiText } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 180_000;
const OVER_THE_LIMIT_TIMEOUT_MS = 420_000;

/** Signs in with this role and opens a new file with these strings, in French. */
async function openEditorAs(role: OrganizationMembershipRole, strings: SeededString[]) {
  const page = getE2ePage();
  await page.context().clearCookies();
  const identity = await loginWithRole(page, role);
  const fixture = await provisionEditorFixture(identity, strings);
  await openContentEditor(page, fixture.project, fixture.file.sourcePath);
  return { page, identity, ...fixture };
}

/** The revision count of each of these keys, by key. */
async function revisionCounts(keyIds: Record<string, string>) {
  const counts: Record<string, number> = {};
  for (const [key, id] of Object.entries(keyIds)) {
    counts[key] = (await readRevisions(id)).length;
  }
  return counts;
}

// Find and replace is for people who may change many strings at once: admins, localization
// managers, developers and reviewers. Translators change strings one at a time. A developer
// cannot approve, so approved text is left alone for them; content-editor-bulk-edits covers that.
describe("find and replace in the editor", () => {
  useE2eBrowser();

  // @journey editor.replace
  it(
    "matches case only when asked, and changes only the strings it listed",
    async () => {
      const { page, project, file } = await openEditorAs("localization_manager", [
        { key: "cart.title", sourceText: "Cart", text: "Panier" },
        { key: "cart.open", sourceText: "Open the cart", text: "Ouvrir le panier" },
      ]);
      const before = await readTranslations(project.projectId);
      const revisionsBefore = await revisionCounts(file.keyIds);

      const dialog = await openFindReplace(page);
      const anyCase = await runFind(page, dialog, { find: "panier", replace: "chariot" });
      expect(listedKeys(anyCase.body)).toEqual(["cart.open", "cart.title"]);

      const exact = await runFind(page, dialog, {
        find: "Panier",
        replace: "Chariot",
        matchCase: true,
      });
      expect(listedKeys(exact.body)).toEqual(["cart.title"]);
      await dialog
        .getByText(uiText(messages.summary, { stringCount: 1 }))
        .waitFor({ state: "visible" });

      await replaceAll(page, dialog, 1);
      expect(await readTranslations(project.projectId)).toEqual({
        ...before,
        "cart.title": { text: "Chariot", status: "draft" },
      });
      expect(await revisionCounts(file.keyIds)).toEqual({
        "cart.title": revisionsBefore["cart.title"]! + 1,
        "cart.open": revisionsBefore["cart.open"]!,
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey editor.replace
  it(
    "finds whole words only when asked",
    async () => {
      const { page, project } = await openEditorAs("localization_manager", [
        { key: "art.short", sourceText: "Art", text: "art moderne" },
        { key: "art.long", sourceText: "Article", text: "article neuf" },
      ]);
      const before = await readTranslations(project.projectId);

      const dialog = await openFindReplace(page);
      const loose = await runFind(page, dialog, { find: "art", replace: "design" });
      expect(listedKeys(loose.body)).toEqual(["art.long", "art.short"]);

      const whole = await runFind(page, dialog, {
        find: "art",
        replace: "design",
        wholeWord: true,
      });
      expect(listedKeys(whole.body)).toEqual(["art.short"]);

      await replaceAll(page, dialog, 1);
      expect(await readTranslations(project.projectId)).toEqual({
        ...before,
        "art.short": { text: "design moderne", status: "draft" },
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey editor.replace
  // @journey editor.replace.preview
  it(
    "replaces regular expression groups, one revision per string",
    async () => {
      const { page, project, file } = await openEditorAs("localization_manager", [
        { key: "cart.many", sourceText: "3 items", text: "3 articles" },
        { key: "cart.one", sourceText: "1 item", text: "1 article" },
        { key: "cart.none", sourceText: "No items", text: "Aucun produit" },
      ]);
      const revisionsBefore = await revisionCounts(file.keyIds);

      const dialog = await openFindReplace(page);
      const preview = await runFind(page, dialog, {
        find: String.raw`(\d+) articles?`,
        replace: "$1 produits",
        regex: true,
      });
      expect(
        Object.fromEntries(preview.body.matches.map((match) => [match.key, match.replacedText])),
      ).toEqual({ "cart.many": "3 produits", "cart.one": "1 produits" });

      await replaceAll(page, dialog, 2);
      expect(await readTranslations(project.projectId)).toEqual({
        "cart.many": { text: "3 produits", status: "draft" },
        "cart.one": { text: "1 produits", status: "draft" },
        "cart.none": { text: "Aucun produit", status: "needs_review" },
      });
      expect(await revisionCounts(file.keyIds)).toEqual({
        "cart.many": revisionsBefore["cart.many"]! + 1,
        "cart.one": revisionsBefore["cart.one"]! + 1,
        "cart.none": revisionsBefore["cart.none"]!,
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey editor.replace.scope
  it(
    "lists exactly this file, all files, or the filtered view, and leaves German alone",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const identity = await loginWithRole(page, "localization_manager");
      const suffix = randomUUID().slice(0, 8);
      const files: [MultiFileSpec, ...MultiFileSpec[]] = [
        {
          path: `locales/a-${suffix}.json`,
          strings: [
            { key: "a.open", sourceText: "Open the cart", text: "Ouvrir le panier" },
            {
              key: "a.title",
              sourceText: "Your cart",
              text: "Votre panier",
              status: "approved",
            },
          ],
          de: { "a.open": { text: "Den panier öffnen", status: "draft" } },
        },
        {
          path: `locales/b-${suffix}.json`,
          strings: [{ key: "b.empty", sourceText: "Empty the cart", text: "Vider le panier" }],
          de: { "b.empty": { text: "Den panier leeren", status: "draft" } },
        },
        {
          path: `locales/c-${suffix}.json`,
          strings: [{ key: "c.terms", sourceText: "Cart terms", text: "Conditions du panier" }],
        },
      ];
      const { project } = await provisionMultiFileFixture(identity, files);
      await openContentEditor(page, project, files[0].path);
      // The filtered view shows strings not yet approved.
      await filterQueue(
        page,
        contentEditorQueueFilterCategoryMessages.status,
        uiText(filterNameMessages.filterNeedsReview),
      );
      await editorRow(page, "Your cart").waitFor({ state: "detached" });
      const germanBefore = await readTranslations(project.projectId, "de-DE");

      const dialog = await openFindReplace(page);
      const thisFile = await runFind(page, dialog, {
        find: "panier",
        replace: "chariot",
        scope: "file",
      });
      expect(listedKeys(thisFile.body)).toEqual(["a.open", "a.title"]);
      expect(thisFile.body.stringCount).toBe(2);

      const filtered = await runFind(page, dialog, { find: "panier", scope: "filtered" });
      expect(listedKeys(filtered.body)).toEqual(["a.open"]);
      expect(filtered.body.stringCount).toBe(1);

      const allFiles = await runFind(page, dialog, { find: "panier", scope: "allFiles" });
      expect(listedKeys(allFiles.body)).toEqual(["a.open", "a.title", "b.empty", "c.terms"]);
      await dialog
        .getByText(uiText(messages.summary, { stringCount: 4 }))
        .waitFor({ state: "visible" });

      // A manager may change approved text: all four French strings are replaced, and the
      // approved one stays approved.
      const again = await replaceAll(page, dialog, 4);
      expect(again.body.stringCount).toBe(0);
      expect(await readTranslations(project.projectId)).toEqual({
        "a.open": { text: "Ouvrir le chariot", status: "draft" },
        "a.title": { text: "Votre chariot", status: "approved" },
        "b.empty": { text: "Vider le chariot", status: "draft" },
        "c.terms": { text: "Conditions du chariot", status: "draft" },
      });
      expect(await readTranslations(project.projectId, "de-DE")).toEqual(germanBefore);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey editor.replace.source
  it(
    "finds in source text without offering to replace it",
    async () => {
      const { page, project } = await openEditorAs("localization_manager", [
        { key: "cart.open", sourceText: "Open the cart", text: "Ouvrir le panier" },
        { key: "home.hello", sourceText: "Hello", text: "Bonjour" },
      ]);
      const before = await readTranslations(project.projectId);

      const dialog = await openFindReplace(page);
      const preview = await runFind(page, dialog, { find: "cart", in: "source" });
      expect(listedKeys(preview.body)).toEqual(["cart.open"]);
      expect(preview.body.canReplace).toBe(false);
      await dialog.getByText(uiText(messages.sourceOnly)).waitFor({ state: "visible" });
      expect(
        await dialog.getByRole("textbox", { name: uiText(messages.replaceLabel) }).isDisabled(),
      ).toBe(true);
      // Replace all is not offered at all: with nothing replaceable it would read "(0)".
      expect(
        await dialog
          .getByRole("button", { name: uiText(messages.replaceAll, { count: 0 }) })
          .count(),
      ).toBe(0);
      expect(await readTranslations(project.projectId)).toEqual(before);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey editor.replace.safe
  it(
    "keeps placeholders, and refuses a replace that would drop one",
    async () => {
      const { page, project } = await openEditorAs("localization_manager", [
        { key: "home.hello", sourceText: "Hello {name}", text: "Bonjour {name}" },
        { key: "cart.bold", sourceText: "<b>cart</b>", text: "<b>panier</b>" },
      ]);

      const dialog = await openFindReplace(page);
      await runFind(page, dialog, { find: "Bonjour", replace: "Salut" });
      await replaceAll(page, dialog, 1);
      await runFind(page, dialog, { find: "panier", replace: "chariot" });
      await replaceAll(page, dialog, 1);
      expect(await readTranslations(project.projectId)).toEqual({
        "home.hello": { text: "Salut {name}", status: "draft" },
        "cart.bold": { text: "<b>chariot</b>", status: "draft" },
      });

      // Removing {name} would break the message: it is listed, marked, and not written.
      const breaking = await runFind(page, dialog, { find: " {name}", replace: "" });
      expect(breaking.body.matches.map((match) => [match.key, match.skip])).toEqual([
        ["home.hello", "qa"],
      ]);
      expect(breaking.body.replaceableCount).toBe(0);
      await dialog
        .getByTestId("find-replace-current")
        .getByText(uiText(messages.skipReasonQa))
        .waitFor({ state: "visible" });
      expect((await readTranslations(project.projectId))["home.hello"]).toEqual({
        text: "Salut {name}",
        status: "draft",
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey editor.replace.many
  it(
    "lists the first 1,000 matches, replaces them, then finds the rest",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const identity = await loginWithRole(page, "localization_manager");
      const { project } = await provisionEditorFixture(identity, []);
      const sourcePath = `locales/bulk-${randomUUID().slice(0, 8)}.json`;
      await seedManyMatchingStrings(project, sourcePath, 1001, "panier");
      await openContentEditor(page, project, sourcePath);

      const dialog = await openFindReplace(page);
      const first = await runFind(page, dialog, { find: "panier", replace: "chariot" });
      expect(first.body.truncated).toBe(true);
      expect(first.body.matches).toHaveLength(1000);
      await dialog.getByText(uiText(messages.truncated)).waitFor({ state: "visible" });

      const rest = await replaceAll(page, dialog, 1000);
      expect(rest.body.stringCount).toBe(1);
      expect(rest.body.truncated).toBe(false);

      const saved = Object.values(await readTranslations(project.projectId));
      expect(saved.filter((row) => row.text.endsWith("chariot"))).toHaveLength(1000);
      expect(saved.filter((row) => row.text.endsWith("panier"))).toHaveLength(1);
    },
    OVER_THE_LIMIT_TIMEOUT_MS,
  );

  // @journey editor.undo
  it(
    "undoes a replace from a string's activity after a reload",
    async () => {
      const { page, project } = await openEditorAs("localization_manager", [
        { key: "cart.open", sourceText: "Open the cart", text: "Ouvrir le panier" },
        { key: "cart.empty", sourceText: "Empty the cart", text: "Vider le panier" },
      ]);
      const before = await readTranslations(project.projectId);

      const dialog = await openFindReplace(page);
      await runFind(page, dialog, { find: "panier", replace: "chariot" });
      await replaceAll(page, dialog, 2);
      await replaceUndoButton(page).waitFor({ state: "visible" });

      await page.reload({ waitUntil: "domcontentloaded" });
      const row = editorRow(page, "Open the cart");
      await row.waitFor({ state: "visible", timeout: 60_000 });
      // The result does not survive the reload; the string's activity still offers the undo.
      expect(await replaceUndoButton(page).count()).toBe(0);

      await chooseStringAction(page, row, contentEditorSegmentActionsMessages.activity);
      await page
        .getByRole("button", { name: uiText(contentEditorSegmentRevisionsMessages.undo) })
        .first()
        .click();
      await page
        .getByRole("alertdialog")
        .getByRole("button", { name: uiText(contentEditorSegmentRevisionsMessages.undoConfirm) })
        .click();
      await vi.waitFor(async () => {
        const now = await readTranslations(project.projectId);
        expect(Object.fromEntries(Object.entries(now).map(([k, v]) => [k, v.text]))).toEqual(
          Object.fromEntries(Object.entries(before).map(([k, v]) => [k, v.text])),
        );
      }, SAVED);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey editor.replace.wrong
  it(
    "explains an invalid regular expression and writes nothing",
    async () => {
      const { page, project } = await openEditorAs("localization_manager", [
        { key: "cart.open", sourceText: "Open the cart", text: "Ouvrir le panier" },
      ]);
      const before = await readTranslations(project.projectId);
      const applies: string[] = [];
      page.on("request", (request) => {
        if (isReplaceApply(request.url(), request.method())) {
          applies.push(request.url());
        }
      });

      const dialog = await openFindReplace(page);
      const preview = await runFind(page, dialog, { find: "(", replace: "x", regex: true });
      expect(preview.status).toBe(400);
      await dialog.getByText(uiText(messages.invalidPattern)).waitFor({ state: "visible" });
      expect(applies).toEqual([]);
      expect(await readTranslations(project.projectId)).toEqual(before);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey editor.replace.wrong
  it(
    "cannot find nothing, and writes no revision when the text stays the same",
    async () => {
      const { page, project, file } = await openEditorAs("localization_manager", [
        { key: "cart.open", sourceText: "Open the cart", text: "Ouvrir le panier" },
      ]);
      const before = await readTranslations(project.projectId);
      const revisionsBefore = await revisionCounts(file.keyIds);

      const dialog = await openFindReplace(page);
      expect(
        await dialog.getByRole("button", { name: uiText(messages.find), exact: true }).isDisabled(),
      ).toBe(true);

      // The preview counts it, but the replace finds nothing to change.
      await runFind(page, dialog, { find: "panier", replace: "panier" });
      await replaceAll(page, dialog, 1);
      await selectionResult(dialog, uiPattern(messages.replaced, { count: 0 })).waitFor({
        state: "visible",
      });
      expect(await readTranslations(project.projectId)).toEqual(before);
      expect(await revisionCounts(file.keyIds)).toEqual(revisionsBefore);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey editor.replace.roles
  it(
    "is not offered to a translator, and go-svc refuses them",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const identity = await loginWithRole(page, "translator");
      const { project, file } = await provisionEditorFixture(identity, [
        { key: "cart.open", sourceText: "Open the cart", text: "Ouvrir le panier" },
      ]);
      await seedTaskForFile(project, project.userId, file);
      const before = await readTranslations(project.projectId);
      const auth = await captureGoSvcAuth(page, /^\/v1\/orgs\//, () =>
        openContentEditor(page, project, file.sourcePath),
      );

      await page
        .getByRole("button", { name: uiText(contentEditorOverflowMenuMessages.triggerAria) })
        .first()
        .click();
      expect(
        await page
          .getByRole("menuitem", { name: uiText(contentEditorOverflowMenuMessages.findReplace) })
          .count(),
      ).toBe(0);
      await page.keyboard.press("Escape");
      await page.keyboard.press("ControlOrMeta+Shift+H");
      expect(await page.getByRole("dialog", { name: uiText(messages.title) }).isVisible()).toBe(
        false,
      );

      const body = {
        sourcePath: file.sourcePath,
        targetLocale: "fr-FR",
        find: "panier",
        replace: "chariot",
      };
      const replaceUrl = (...rest: string[]) =>
        goSvcOrgUrl(
          auth,
          project.organizationSlug,
          "projects",
          project.projectId,
          "files",
          "detail",
          "cat",
          "replace",
          ...rest,
        );
      expect((await callGoSvc(auth, "POST", replaceUrl("preview"), body)).status).toBe(403);
      expect(
        (
          await callGoSvc(auth, "POST", replaceUrl(), {
            ...body,
            externalStringIds: [file.keyIds["cart.open"]],
          })
        ).status,
      ).toBe(403);
      expect(await readTranslations(project.projectId)).toEqual(before);
    },
    TEST_TIMEOUT_MS,
  );
});
