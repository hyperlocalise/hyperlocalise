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

import { eq } from "drizzle-orm";
import { describe, expect, it } from "vite-plus/test";

import { projectFileDeleteDialogMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/files/_components/project-file-delete-dialog.messages";
import { projectFileMoveDialogMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/files/_components/project-file-move-dialog.messages";
import { projectFileTreeContextMenuMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/files/_components/project-file-tree-context-menu.messages";
import { db, schema } from "@/lib/database/client";

import { getE2ePage, loginWithRole, useE2eBrowser } from "../fixtures/browser";
import {
  editorRow,
  openContentEditor,
  provisionEditorFixture,
  readTranslations,
  seedSourceFile,
  type SeededString,
} from "../helpers/content-editor-fixture";
import {
  chooseFileAction,
  fileRow,
  openFilesPage,
  readSourceFiles,
} from "../helpers/project-files";
import { uiPattern, uiText } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 180_000;

const STRINGS: SeededString[] = [
  { key: "cart.open", sourceText: "Open the cart", text: "Ouvrir le panier", status: "draft" },
  { key: "cart.title", sourceText: "Your cart", text: "Votre panier", status: "approved" },
  { key: "cart.terms", sourceText: "Cart terms", text: "Conditions du panier", locked: true },
];
const OTHER_STRINGS: SeededString[] = [
  { key: "home.hello", sourceText: "Hello", text: "Bonjour", status: "approved" },
];

/**
 * Signs in to a project with two translated files, and opens its Files page. A developer is the
 * role with the fewest permissions that may move and delete files.
 */
async function openProjectWithTwoFiles() {
  const page = getE2ePage();
  await page.context().clearCookies();
  const identity = await loginWithRole(page, "developer");
  const { project, file } = await provisionEditorFixture(identity, STRINGS);
  const otherFile = await seedSourceFile(
    project,
    `locales/other-${randomUUID().slice(0, 8)}.json`,
    OTHER_STRINGS,
  );
  await openFilesPage(page, project, file.sourcePath);
  return { page, project, file, otherFile };
}

async function readLockedKeyIds(projectId: string) {
  const locks = await db
    .select({ keyId: schema.projectContentEditorSegmentLocks.externalStringId })
    .from(schema.projectContentEditorSegmentLocks)
    .where(eq(schema.projectContentEditorSegmentLocks.projectId, projectId));
  return locks.map(({ keyId }) => keyId);
}

describe("moving and deleting project files", () => {
  useE2eBrowser();

  // @journey files.move
  it(
    "moves a file with its translations, but not onto another file",
    async () => {
      const { page, project, file, otherFile } = await openProjectWithTwoFiles();
      const filesBefore = await readSourceFiles(project.projectId);
      const translationsBefore = await readTranslations(project.projectId);
      expect(filesBefore).toHaveLength(2);
      const movedPath = `archive/moved-${randomUUID().slice(0, 8)}.json`;

      await chooseFileAction(page, file.sourcePath, projectFileTreeContextMenuMessages.moveFile);
      const dialog = page.getByRole("dialog", {
        name: uiPattern(projectFileMoveDialogMessages.title),
      });
      await dialog
        .getByLabel(uiText(projectFileMoveDialogMessages.pathLabel))
        .fill(otherFile.sourcePath);
      await dialog
        .getByRole("button", { name: uiText(projectFileMoveDialogMessages.confirm) })
        .click();
      // The server writes this text.
      await page
        .getByText("Another file is already at that path.")
        .waitFor({ state: "visible", timeout: 30_000 });
      expect(await readSourceFiles(project.projectId)).toEqual(filesBefore);

      await dialog.getByLabel(uiText(projectFileMoveDialogMessages.pathLabel)).fill(movedPath);
      await dialog
        .getByRole("button", { name: uiText(projectFileMoveDialogMessages.confirm) })
        .click();
      await dialog.waitFor({ state: "hidden", timeout: 30_000 });
      await fileRow(page, movedPath).waitFor({ state: "visible", timeout: 30_000 });

      await openFilesPage(page, project, movedPath);
      expect(await fileRow(page, file.sourcePath).count()).toBe(0);
      expect(await fileRow(page, otherFile.sourcePath).count()).toBe(1);

      // The same file at a new path, not a copy: its id is unchanged.
      const filesAfter = await readSourceFiles(project.projectId);
      expect(filesAfter).toHaveLength(2);
      expect(filesAfter).toEqual(
        expect.arrayContaining(
          filesBefore.map((before) =>
            before.sourcePath === file.sourcePath
              ? { ...before, sourcePath: movedPath, versionPath: movedPath }
              : before,
          ),
        ),
      );
      expect(await readTranslations(project.projectId)).toEqual(translationsBefore);
      expect(await readLockedKeyIds(project.projectId)).toEqual([file.keyIds["cart.terms"]]);

      await openContentEditor(page, project, movedPath);
      for (const { sourceText, text } of STRINGS) {
        await editorRow(page, sourceText)
          .filter({ hasText: text })
          .waitFor({ state: "visible", timeout: 30_000 });
      }
    },
    TEST_TIMEOUT_MS,
  );

  // @journey files.delete
  it(
    "deletes a file with its strings and translations, and leaves the other file alone",
    async () => {
      const { page, project, file, otherFile } = await openProjectWithTwoFiles();

      await chooseFileAction(page, file.sourcePath, projectFileTreeContextMenuMessages.deleteFile);
      const confirm = page.getByRole("alertdialog");
      await confirm
        .getByRole("button", { name: uiText(projectFileDeleteDialogMessages.confirm) })
        .click();
      await confirm.waitFor({ state: "hidden", timeout: 30_000 });
      await fileRow(page, file.sourcePath).waitFor({ state: "hidden", timeout: 30_000 });

      await openFilesPage(page, project, otherFile.sourcePath);
      expect(await fileRow(page, file.sourcePath).count()).toBe(0);

      expect(await readSourceFiles(project.projectId)).toEqual([
        expect.objectContaining({ sourcePath: otherFile.sourcePath }),
      ]);
      const keys = await db
        .select({ key: schema.projectTranslationKeys.key })
        .from(schema.projectTranslationKeys)
        .where(eq(schema.projectTranslationKeys.projectId, project.projectId));
      expect(keys).toEqual([{ key: "home.hello" }]);
      expect(await readTranslations(project.projectId)).toEqual({
        "home.hello": { text: "Bonjour", status: "approved" },
      });
    },
    TEST_TIMEOUT_MS,
  );
});
