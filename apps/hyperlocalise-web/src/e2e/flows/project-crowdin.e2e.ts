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
// HL-1256: a live Crowdin project lists its files and accepts an edit. Crowdin is
// docker/crowdin-mock-e2e, reached at its real boundary: nothing of the project is in our database,
// so every file, string and translation shown here came from Crowdin, and every save went to it.
import { describe, expect, it, vi } from "vite-plus/test";

import { projectFileCatMapperMessages } from "@/components/content-editor/project-file/project-file-content-editor-mapper.messages";

import {
  getE2ePage,
  loginAsIdentity,
  provisionWorkspaceIdentity,
  useE2eBrowser,
} from "../fixtures/browser";
import {
  editorRow,
  openContentEditor,
  openRow,
  rowText,
  SAVED,
  typeTranslation,
} from "../helpers/content-editor-fixture";
import {
  readCrowdinProjects,
  readCrowdinRequests,
  seedCrowdinConnection,
} from "../helpers/crowdin-glossary-fixture";
import { buildCrowdinProject, CROWDIN_TARGET_LOCALE } from "../helpers/crowdin-project-fixture";
import { localIds } from "../helpers/library-fixture";
import { fileRow, openFilesPage } from "../helpers/project-files";
import { uiText } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 240_000;

describe("live Crowdin project (HL-1256)", () => {
  useE2eBrowser();

  // @journey connect.crowdin
  it(
    "lists the project's files and saves new, changed and approved translations to Crowdin",
    async () => {
      const page = getE2ePage();
      const owner = await provisionWorkspaceIdentity();
      await loginAsIdentity(page, owner);
      const { organizationId, userId } = await localIds(owner);
      const crowdin = buildCrowdinProject();
      const { strings } = crowdin;
      const { token } = await seedCrowdinConnection({
        organizationId,
        userIds: [userId],
        data: { projects: [crowdin.project], glossaries: [] },
      });
      const project = {
        organizationId,
        organizationSlug: owner.organizationSlug,
        projectId: crowdin.projectId,
        projectName: crowdin.project.name,
        userId,
      };
      /** The French translations Crowdin holds, by string id, and whether each is approved. */
      const readFrench = async () => {
        const [held] = await readCrowdinProjects(token);
        return Object.fromEntries(
          held!.translations.map(({ id, stringId, languageId, text }) => {
            expect(languageId).toBe(CROWDIN_TARGET_LOCALE);
            const approved = held!.approvals.some(({ translationId }) => translationId === id);
            return [stringId, { text, approved }];
          }),
        );
      };

      await openFilesPage(page, project, crowdin.appPath);
      await fileRow(page, crowdin.emailPath).waitFor({ state: "visible" });

      const openEditor = () =>
        openContentEditor(page, project, crowdin.appPath, undefined, CROWDIN_TARGET_LOCALE);
      await openEditor();
      for (const { text } of [strings.untranslated, strings.translated, strings.approved]) {
        await editorRow(page, text).waitFor({ state: "visible" });
      }
      // Only the open file's strings.
      expect(await editorRow(page, strings.email.text).count()).toBe(0);

      const edits = [
        { string: strings.untranslated, text: "Panier vide" },
        { string: strings.translated, text: "Payer tout de suite" },
        { string: strings.approved, text: "Revenir en arrière" },
      ];
      for (const { string, text } of edits) {
        const row = editorRow(page, string.text);
        await typeTranslation(page, row, text);
        await row
          .getByRole("button", {
            name: uiText(projectFileCatMapperMessages.saveToProvider),
            exact: true,
          })
          .click();
        await vi.waitFor(
          async () => expect((await readFrench())[string.id]).toEqual({ text, approved: false }),
          SAVED,
        );
      }
      // Each string still has one translation: a save replaces, it does not pile up suggestions.
      const [held] = await readCrowdinProjects(token);
      expect(held!.translations).toHaveLength(edits.length);

      // Concordance searches are POST too, but they only read.
      const writes = (await readCrowdinRequests(token)).filter(
        ({ method, path }) => method !== "GET" && !path.endsWith("/concordance"),
      );
      const translationsPath = `/projects/${crowdin.project.id}/translations`;
      expect(writes.map(({ method, path }) => `${method} ${path}`)).toEqual([
        `POST ${translationsPath}`,
        `PATCH ${translationsPath}`,
        `PATCH ${translationsPath}`,
      ]);

      // A fresh editor shows what Crowdin holds.
      await openEditor();
      for (const { string, text } of edits) {
        const row = editorRow(page, string.text);
        await openRow(row);
        await vi.waitFor(async () => expect(await rowText(row)).toBe(text), SAVED);
      }
    },
    TEST_TIMEOUT_MS,
  );
});
