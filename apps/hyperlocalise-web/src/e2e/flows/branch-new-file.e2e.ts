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
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import {
  confirmMerge,
  createBranch,
  openBranchesPage,
  openMergeDialog,
  readBranchContent,
  SOURCE_FILE_NAME,
  type Strings,
  syncBranch,
  uploadSource,
  waitForSourceImport,
} from "../helpers/project-branches";
import { uploadFileInBrowser } from "../helpers/project-files";

/** Three uploads, each with a background import. */
const TEST_TIMEOUT_MS = 420_000;
const BRANCH = "release-emails";
const NEW_FILE_NAME = "emails.json";

const untranslated = (sourceText: string) => ({ sourceText, text: null, status: null });

/** In orders that sorting by key would change, as in the lists below. */
const BASE: Strings = {
  title: untranslated("Your basket"),
  help: untranslated("Need a hand?"),
};
const WITH_NEW_STRING: Strings = {
  title: BASE.title!,
  promo: untranslated("Add a code"),
  help: BASE.help!,
};
const NEW_FILE_STRINGS: Strings = {
  subject: untranslated("Your order is on its way"),
  body: untranslated("Track it from your account"),
};

/** The strings of a branch as `file: key`, in file order. */
async function readStringOrder(projectId: string, branchName: string) {
  const { strings } = await readBranchContent(projectId, branchName);
  // A string has one row for each translation.
  return [...new Set(strings.map(({ sourcePath, key }) => `${sourcePath}: ${key}`))];
}

/** The stored upload behind each version of the new file on a branch. */
async function readNewFileUploads(projectId: string, branchName: string) {
  const { files } = await readBranchContent(projectId, branchName);
  return files
    .filter(({ sourcePath }) => sourcePath === NEW_FILE_NAME)
    .map(({ storedFileId }) => storedFileId);
}

describe("bringing a new file to the other branch", () => {
  useE2eBrowser();

  // @journey branch.merge.files
  it.each([
    { action: "merge", from: BRANCH, to: "main" },
    { action: "sync", from: "main", to: BRANCH },
  ] as const)(
    "adds the file on a $action, and keeps the order of the strings",
    async ({ action, from, to }) => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const identity = await loginAsAdmin(page);
      const project = await provisionNativeProjectFixture(identity, "Branch new file E2E");
      const { projectId } = project;
      await uploadSource(page, project, "main", BASE);
      await createBranch(page, project, BRANCH);

      await uploadSource(page, project, from, WITH_NEW_STRING);
      const content = Object.fromEntries(
        Object.entries(NEW_FILE_STRINGS).map(([key, { sourceText }]) => [key, sourceText]),
      );
      await uploadFileInBrowser(
        page,
        project,
        {
          name: NEW_FILE_NAME,
          mimeType: "application/json",
          content: `${JSON.stringify(content, null, 2)}\n`,
        },
        from,
      );
      await waitForSourceImport(projectId, from, { ...WITH_NEW_STRING, ...NEW_FILE_STRINGS });
      const uploads = await readNewFileUploads(projectId, from);
      expect(uploads).toEqual([expect.any(String)]);
      expect(await readStringOrder(projectId, to)).toEqual([
        `${SOURCE_FILE_NAME}: title`,
        `${SOURCE_FILE_NAME}: help`,
      ]);

      if (action === "merge") {
        const branchesPage = await openBranchesPage(page, project);
        const dialog = await openMergeDialog(page, branchesPage, BRANCH, {
          added: 3,
          changed: 0,
          conflicted: 0,
        });
        await confirmMerge(page, dialog, BRANCH, projectBranchesPageContentMessages.mergeUseBase);
      } else {
        await syncBranch(page, project, BRANCH);
      }

      expect(await readStringOrder(projectId, to)).toEqual([
        `${SOURCE_FILE_NAME}: title`,
        `${SOURCE_FILE_NAME}: promo`,
        `${SOURCE_FILE_NAME}: help`,
        `${NEW_FILE_NAME}: subject`,
        `${NEW_FILE_NAME}: body`,
      ]);
      expect(await readNewFileUploads(projectId, to)).toEqual(uploads);
    },
    TEST_TIMEOUT_MS,
  );
});
