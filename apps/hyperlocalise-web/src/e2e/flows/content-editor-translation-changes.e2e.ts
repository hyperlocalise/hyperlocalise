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
import { describe, expect, it, vi } from "vite-plus/test";

import { contentEditorTranslationChangesMessages as messages } from "@/packages/content-editor/comparing-versions/translation-changes.messages";

import { getE2ePage, loginWithRole, useE2eBrowser } from "../fixtures/browser";
import {
  approveTranslation,
  chooseStringAction,
  editorRow,
  openContentEditor,
  openRow,
  provisionEditorFixture,
  readTranslations,
  SAVED,
  saveDraft,
  typeTranslation,
} from "../helpers/content-editor-fixture";
import { uiText } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 180_000;
const SHOWN = { timeout: 30_000 };
const SOURCE = "Invite your team";

/** Signs in as a localization manager and opens the one string of a new file, in French. */
async function openString() {
  const page = getE2ePage();
  await page.context().clearCookies();
  const identity = await loginWithRole(page, "localization_manager");
  const { project, file } = await provisionEditorFixture(identity, [
    { key: "members.invite", sourceText: SOURCE },
  ]);
  await openContentEditor(page, project, file.sourcePath);
  const row = editorRow(page, SOURCE);
  await openRow(row);
  return { page, project, row };
}

describe("changes in a translation", () => {
  useE2eBrowser();

  // @journey editor.changes
  // @journey editor.changes.compare
  it(
    "marks what changed since the approval, while typing and after a reload",
    async () => {
      const { page, project, row } = await openString();
      await typeTranslation(page, row, "Invitez votre groupe");
      await approveTranslation(row);
      await vi.waitFor(async () => {
        expect((await readTranslations(project.projectId))["members.invite"]?.text).toBe(
          "Invitez votre groupe",
        );
      }, SAVED);

      await openRow(row);
      await chooseStringAction(page, row, messages.showChanges);
      // New accounts have Compact rows, which keep their height: the Activity panel shows changes.
      const changes = page.getByRole("group", { name: uiText(messages.changesLabel) });
      await changes.getByRole("combobox").click();
      await page.getByRole("option", { name: uiText(messages.baselineApproved) }).click();
      await changes.getByText(uiText(messages.noChanges)).waitFor({ state: "visible" });

      // Each mark starts with a word for screen readers, on a line of its own.
      const words = async (mark: "del" | "ins") =>
        (await changes.locator(mark).allInnerTexts()).map((text) => text.split("\n").at(-1));
      const marked = async () => ({ removed: await words("del"), added: await words("ins") });
      await typeTranslation(page, row, "Invitez votre équipe");
      const change = { removed: ["groupe"], added: ["équipe"] };
      await vi.waitFor(async () => expect(await marked()).toEqual(change), SHOWN);
      await saveDraft(page, row, "Invitez votre équipe");

      // The choice belongs to the browser, so the next string and the next visit show changes too.
      await page.reload({ waitUntil: "domcontentloaded" });
      await openRow(row);
      await vi.waitFor(async () => expect(await marked()).toEqual(change), SHOWN);
      await changes.getByRole("button", { name: uiText(messages.hideChanges) }).click();
      await changes.waitFor({ state: "detached" });
    },
    TEST_TIMEOUT_MS,
  );
});
