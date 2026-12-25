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
/** Downloading a project's translations from the Files page as a zip. */
import { eq } from "drizzle-orm";
import JSZip from "jszip";
import type { Page } from "playwright";
import { expect } from "vite-plus/test";

import { downloadTranslationsDialogMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/files/_components/download-translations-dialog.messages";
import { projectFileTreeContextMenuMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/files/_components/project-file-tree-context-menu.messages";
import { db, schema } from "@/lib/database/client";

import type { NativeProjectFixture } from "./issue-sheet-fixture";
import {
  chooseApprovedOnly,
  chooseFileAction,
  openFilesPage,
  readPlaywrightDownload,
} from "./project-files";
import { chooseProperty, toggleProperties } from "./property-menu";
import { BACKGROUND_WORK } from "./public-api";
import { uiText } from "./ui-text";
import { waitForDone } from "./done-mark";

type ZipOptions = {
  /** Every file to put in the zip. The first is the one whose menu opens the dialog. */
  sourcePaths: readonly [string, ...string[]];
  /** One language; every language when left out. */
  locale?: string;
  branch?: string;
  approvedOnly?: boolean;
  skipUntranslatedStrings?: boolean;
  skipUntranslatedFiles?: boolean;
  /** The zip misses some files, so the dialog stays open and names them. */
  leavesOut?: boolean;
};

/** Opens the Download dialog from the first file's menu and makes these choices. */
export async function openDownloadDialog(
  page: Page,
  project: NativeProjectFixture,
  { sourcePaths, locale, branch, ...options }: ZipOptions,
) {
  const [first, ...others] = sourcePaths;
  await openFilesPage(page, project, first, branch);
  await chooseFileAction(page, first, projectFileTreeContextMenuMessages.download);
  const dialog = page.getByRole("dialog", {
    name: uiText(downloadTranslationsDialogMessages.title),
  });
  await dialog.waitFor({ state: "visible" });
  if (others.length > 0) {
    await toggleProperties(
      dialog,
      uiText(downloadTranslationsDialogMessages.sourceFilesLabel),
      others,
    );
  }
  await chooseProperty(
    dialog,
    uiText(downloadTranslationsDialogMessages.targetLocaleLabel),
    locale ?? "target locales",
  );
  if (options.approvedOnly) {
    await chooseApprovedOnly(dialog);
  }
  for (const option of ["skipUntranslatedStrings", "skipUntranslatedFiles"] as const) {
    if (options[option]) {
      await dialog
        .getByRole("checkbox", { name: uiText(downloadTranslationsDialogMessages[option]) })
        .check();
    }
  }
  const submit = dialog.getByRole("button", {
    name: uiText(downloadTranslationsDialogMessages.download),
    exact: true,
  });
  return { dialog, submit };
}

/** The project's only build, as the database has it. */
export async function readBuild(projectId: string) {
  const { projectTranslationBuilds: builds } = schema;
  const rows = await db
    .select({
      id: builds.id,
      status: builds.status,
      branchName: builds.branchName,
      fileCount: builds.fileCount,
      skipped: builds.skipped,
      failures: builds.failures,
      error: builds.error,
    })
    .from(builds)
    .where(eq(builds.projectId, projectId));
  expect(rows).toHaveLength(1);
  return rows[0]!;
}

/**
 * Downloads a zip from the Files page. Checks that the page and the database both say the build
 * finished with every file in the zip, and returns the files by path.
 */
export async function downloadZip(page: Page, project: NativeProjectFixture, options: ZipOptions) {
  const { dialog, submit } = await openDownloadDialog(page, project, options);
  const [download] = await Promise.all([
    page.waitForEvent("download", { timeout: BACKGROUND_WORK.timeout }),
    submit.click(),
  ]);
  const zip = await JSZip.loadAsync(await readPlaywrightDownload(download), { checkCRC32: true });
  const files: Record<string, Buffer> = {};
  for (const entry of Object.values(zip.files)) {
    if (!entry.dir) {
      files[entry.name] = await entry.async("nodebuffer");
    }
  }
  const count = Object.keys(files).length;
  if (options.leavesOut) {
    await dialog
      .getByText(uiText(downloadTranslationsDialogMessages.buildSuccess, { count }))
      .waitFor({ state: "visible" });
  } else {
    await waitForDone(page, downloadTranslationsDialogMessages.buildSuccess, { count });
    await dialog.waitFor({ state: "hidden" });
  }

  const build = await readBuild(project.projectId);
  expect(build).toMatchObject({
    status: "finished",
    branchName: options.branch ?? "main",
    fileCount: count,
    failures: [],
    error: null,
  });
  return { files, build, filename: download.suggestedFilename() };
}

/** The files of a zip that holds only JSON, parsed. */
export function parseJsonFiles(files: Record<string, Buffer>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(files).map(([path, content]) => [path, JSON.parse(content.toString("utf8"))]),
  );
}
