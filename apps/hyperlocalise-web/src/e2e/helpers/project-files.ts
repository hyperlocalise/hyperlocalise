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
import { eq } from "drizzle-orm";
import type { Locator, Page } from "playwright";
import type { MessageDescriptor } from "react-intl";

import { db, schema } from "@/lib/database/client";

import { e2eUrl, organizationPath } from "../constants";
import { waitForSettledPage } from "../fixtures/browser";
import type { NativeProjectFixture } from "./issue-sheet-fixture";
import { uiText } from "./ui-text";

const FILES_PAGE_TIMEOUT_MS = 60_000;

/** Opens a project's Files page and waits until it lists this file. */
export async function openFilesPage(page: Page, project: NativeProjectFixture, sourcePath: string) {
  await page.goto(
    e2eUrl(organizationPath(project.organizationSlug, `/projects/${project.projectId}/files`)),
    { waitUntil: "domcontentloaded", timeout: FILES_PAGE_TIMEOUT_MS },
  );
  await fileRow(page, sourcePath).waitFor({ state: "visible", timeout: FILES_PAGE_TIMEOUT_MS });
  // The file menu does not open before the page hydrates.
  await waitForSettledPage(page);
}

/** The row of the file at this path in the Files page tree. */
export function fileRow(page: Page, sourcePath: string): Locator {
  return page.locator(`[data-item-path="${sourcePath}"]`);
}

/** Chooses an action from a file's menu, which the tree shows on the row under the pointer. */
export async function chooseFileAction(page: Page, sourcePath: string, label: MessageDescriptor) {
  await fileRow(page, sourcePath).hover();
  // The file tree library names this button.
  await page.getByRole("button", { name: "Options", exact: true }).click();
  await page.getByRole("menuitem", { name: uiText(label), exact: true }).click();
}

/** The id and path of every source file in a project, with the path its version is found at. */
export async function readSourceFiles(projectId: string) {
  return db
    .select({
      id: schema.repositorySourceFiles.id,
      sourcePath: schema.repositorySourceFiles.sourcePath,
      versionPath: schema.repositorySourceFileVersions.sourcePath,
    })
    .from(schema.repositorySourceFiles)
    .innerJoin(
      schema.repositorySourceFileVersions,
      eq(
        schema.repositorySourceFileVersions.repositorySourceFileId,
        schema.repositorySourceFiles.id,
      ),
    )
    .where(eq(schema.repositorySourceFiles.projectId, projectId))
    .orderBy(schema.repositorySourceFiles.sourcePath);
}
