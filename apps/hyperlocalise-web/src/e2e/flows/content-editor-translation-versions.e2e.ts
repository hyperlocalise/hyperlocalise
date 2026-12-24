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

import { contentEditorTranslationVersionsMessages as messages } from "@/components/content-editor/versions/content-editor-translation-versions.messages";

import { getE2ePage, loginWithRole, useE2eBrowser } from "../fixtures/browser";
import {
  approveTranslation,
  chooseStringAction,
  editorRow,
  openContentEditor,
  openRow,
  provisionEditorFixture,
  readTranslations,
  rowText,
  SAVED,
  saveDraft,
  typeTranslation,
} from "../helpers/content-editor-fixture";
import { uiText } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 180_000;
const SHOWN = { timeout: 30_000 };
const SOURCE = "Invite your team";

/** Signs in as a localization manager and opens the one string of a new file, in French. */
async function openString(text?: string) {
  const page = getE2ePage();
  await page.context().clearCookies();
  const identity = await loginWithRole(page, "localization_manager");
  const { project, file } = await provisionEditorFixture(identity, [
    { key: "members.invite", sourceText: SOURCE, ...(text ? { text } : {}) },
  ]);
  await openContentEditor(page, project, file.sourcePath);
  const row = editorRow(page, SOURCE);
  await openRow(row);
  return { page, project, row };
}

describe("the earlier and other translations of a string", () => {
  useE2eBrowser();

  // @journey editor.changes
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
      const changes = row.getByRole("group", { name: uiText(messages.changesLabel) });
      await changes.getByRole("combobox").click();
      await page.getByRole("option", { name: uiText(messages.baselineApproved) }).click();
      await changes.getByText(uiText(messages.noChanges)).waitFor({ state: "visible" });

      const marked = async () => ({
        removed: await changes.locator("del").allTextContents(),
        added: await changes.locator("ins").allTextContents(),
      });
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

  // @journey editor.alternatives
  it(
    "keeps two translations of a string, and approves the one picked",
    async () => {
      const { page, project, row } = await openString("Invitez votre équipe");
      await chooseStringAction(page, row, messages.keepAlternative);
      const alternatives = row.getByRole("region", { name: uiText(messages.alternatives) });
      await alternatives.getByText("Invitez votre équipe").waitFor({ state: "visible" });

      await typeTranslation(page, row, "Conviez vos collègues");
      // Picking the first keeps the text it replaces, which was never saved.
      await alternatives
        .getByRole("button", { name: uiText(messages.useAlternativeLabel, { position: 1 }) })
        .click();
      await vi.waitFor(async () => expect(await rowText(row)).toBe("Invitez votre équipe"), SHOWN);
      await alternatives.getByText("Conviez vos collègues").waitFor({ state: "visible" });

      await alternatives
        .getByRole("button", { name: uiText(messages.useAlternativeLabel, { position: 2 }) })
        .click();
      await vi.waitFor(async () => expect(await rowText(row)).toBe("Conviez vos collègues"), SHOWN);
      await approveTranslation(row);
      await vi.waitFor(async () => {
        expect(await readTranslations(project.projectId)).toEqual({
          "members.invite": expect.objectContaining({ text: "Conviez vos collègues" }),
        });
      }, SAVED);

      await openRow(row);
      await alternatives
        .getByRole("button", { name: uiText(messages.deleteAlternativeLabel, { position: 1 }) })
        .click();
      await alternatives.getByText("Invitez votre équipe").waitFor({ state: "detached" });
    },
    TEST_TIMEOUT_MS,
  );
});
