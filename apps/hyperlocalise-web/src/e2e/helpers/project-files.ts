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
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { and, asc, desc, eq } from "drizzle-orm";
import type { Download, FileChooser, Locator, Page } from "playwright";
import type { MessageDescriptor } from "react-intl";
import { expect, vi } from "vite-plus/test";

import { createTranslationJobDialogMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/files/_components/create-translation-job-dialog.messages";
import { downloadTranslationsDialogMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/files/_components/download-translations-dialog.messages";
import { projectFileTreeContextMenuMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/files/_components/project-file-tree-context-menu.messages";
import { projectFilesBranchFilterViewMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/files/_components/project-files-branch-filter-view.messages";
import { projectFilesPageContentMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/files/_components/project-files-page-content.messages";
import { db, schema } from "@/lib/database/client";

import { e2eUrl, organizationPath } from "../constants";
import { waitForSettledPage } from "../fixtures/browser";
import type { NativeProjectFixture } from "./issue-sheet-fixture";
import { BACKGROUND_WORK } from "./public-api";
import { chooseProperty } from "./property-menu";
import { uiText } from "./ui-text";
import { waitForDone } from "./done-mark";

const FILES_PAGE_TIMEOUT_MS = 60_000;
/** Time for an AI job on a file, and the follow-up it starts when it fails, to end. */
const FILE_JOB_WORK = { timeout: 180_000, interval: 1_000 };

/** A file to upload, with its content. */
export type UploadFile = { name: string; mimeType: string; content: string | Buffer };

/** The address of a project's Files page, on `main` or on the version branch named here. */
export function filesPageUrl(project: NativeProjectFixture, branch?: string) {
  const query = branch ? `?${new URLSearchParams({ branch })}` : "";
  return e2eUrl(
    organizationPath(project.organizationSlug, `/projects/${project.projectId}/files${query}`),
  );
}

/** Goes to a project's Files page, whatever it shows: the branch may not exist. */
export async function gotoFilesPage(page: Page, project: NativeProjectFixture, branch?: string) {
  await page.goto(filesPageUrl(project, branch), {
    waitUntil: "domcontentloaded",
    timeout: FILES_PAGE_TIMEOUT_MS,
  });
}

/**
 * Opens a project's Files page and waits until it lists this file. The page shows `main`, or the
 * version branch named here.
 */
export async function openFilesPage(
  page: Page,
  project: NativeProjectFixture,
  sourcePath: string,
  branch?: string,
) {
  await gotoFilesPage(page, project, branch);
  await fileRow(page, sourcePath).waitFor({ state: "visible", timeout: FILES_PAGE_TIMEOUT_MS });
  // The file menu does not open before the page hydrates.
  await waitForSettledPage(page);
}

/** The Files page's branch picker. It shows the branch the page is on. */
export function filesBranchPicker(page: Page): Locator {
  return page.getByRole("combobox", {
    name: uiText(projectFilesBranchFilterViewMessages.branchLabel),
    exact: true,
  });
}

/** Picks a version branch on the open Files page and waits until the page is on it. */
export async function chooseFilesBranch(page: Page, branch: string) {
  await filesBranchPicker(page).click();
  await page.getByRole("option", { name: branch, exact: true }).click();
  await waitForFilesBranch(page, branch);
}

/** Waits until the Files page's picker and address both name this branch. */
export async function waitForFilesBranch(page: Page, branch: string) {
  await page.waitForURL(
    (url) => url.pathname.endsWith("/files") && url.searchParams.get("branch") === branch,
    { timeout: FILES_PAGE_TIMEOUT_MS },
  );
  await filesBranchPicker(page)
    .filter({ hasText: branch })
    .waitFor({ state: "visible", timeout: FILES_PAGE_TIMEOUT_MS });
}

/** The row of the file at this path in the Files page tree. */
export function fileRow(page: Page, sourcePath: string): Locator {
  return page.locator(`[data-source-path="${sourcePath}"]`);
}

/** What the row of a file says below its name: a status, then the folders the tree leaves out. */
export function fileRowStatus(row: Locator): Locator {
  return row.locator('[data-item-section="decoration"] span span:nth-of-type(3)');
}

/** Chooses an action from a file's menu. */
export async function chooseFileAction(page: Page, sourcePath: string, label: MessageDescriptor) {
  await openFileMenu(page, sourcePath);
  await fileMenuItem(page, label).click();
}

/** Opens a file's menu, which the tree shows on the row under the pointer. */
export async function openFileMenu(page: Page, sourcePath: string) {
  await fileRow(page, sourcePath).hover();
  // The file tree library names this button.
  await page.getByRole("button", { name: "Options", exact: true }).click();
  await page.getByRole("menu").first().waitFor({ state: "visible" });
}

/** An item of the file menu that is open. */
export function fileMenuItem(page: Page, label: MessageDescriptor): Locator {
  // Some menu items include a trailing shortcut hint (e.g. "Open Editor Double-click").
  const escaped = uiText(label).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return page.getByRole("menuitem", { name: new RegExp(`^${escaped}(?:\\s|$)`) });
}

/**
 * Opens a project's Files page and picks a file to upload there, without uploading it. The file
 * goes to `main`, or to the version branch named here.
 */
export async function pickUploadFileInBrowser(
  page: Page,
  project: NativeProjectFixture,
  file: UploadFile,
  branch?: string,
) {
  await gotoFilesPage(page, project, branch);
  await pickUploadFile(page, file);
}

/** Picks a file to upload on the open Files page, to the branch it shows, without uploading it. */
export async function pickUploadFile(page: Page, file: UploadFile) {
  await pickUploadFiles(page, [file]);
}

/**
 * Picks several files at once on the open Files page, without uploading them. They join the files
 * picked before.
 */
export async function pickUploadFiles(page: Page, files: UploadFile[]) {
  const picker = await openUploadPicker(page);
  await picker.setFiles(
    files.map(({ name, mimeType, content }) => ({
      name,
      mimeType,
      buffer: typeof content === "string" ? Buffer.from(content) : content,
    })),
  );
}

/** Opens the file picker of the open Files page. */
export async function openUploadPicker(page: Page): Promise<FileChooser> {
  const addFiles = addFilesButton(page);
  await addFiles.waitFor({ state: "visible", timeout: FILES_PAGE_TIMEOUT_MS });
  // The button does not open the file picker before the page hydrates.
  await waitForSettledPage(page);
  const [picker] = await Promise.all([page.waitForEvent("filechooser"), addFiles.click()]);
  return picker;
}

/** The button that opens the file picker. Only people who may upload source files have it. */
export function addFilesButton(page: Page): Locator {
  return page.getByRole("button", {
    name: uiText(projectFilesPageContentMessages.addFiles),
    exact: true,
  });
}

/** The button that uploads the picked files. */
export function uploadButton(page: Page): Locator {
  return page.getByRole("button", {
    name: uiText(projectFilesPageContentMessages.upload),
    exact: true,
  });
}

/**
 * Opens a project's Files page and uploads a file there, as a person does. A file at the same path
 * becomes a new version of it. Returns before the import, which runs in the background. The file
 * goes to `main`, or to the version branch named here.
 */
export async function uploadFileInBrowser(
  page: Page,
  project: NativeProjectFixture,
  file: UploadFile,
  branch?: string,
) {
  await pickUploadFileInBrowser(page, project, file, branch);
  await uploadPickedFile(page, file.name);
}

/** Uploads the picked file and waits until the page says it is uploaded and lists it. */
export async function uploadPickedFile(page: Page, filename: string) {
  await uploadPickedFiles(page, [filename]);
}

/** Uploads the picked files and waits until the page says they are uploaded and lists them. */
export async function uploadPickedFiles(page: Page, filenames: string[]) {
  await uploadButton(page).click();
  // The row of a file that was there before shows at once, so it does not prove the upload.
  await waitForDone(page, projectFilesPageContentMessages.uploadSuccess, {
    count: filenames.length,
  });
  for (const filename of filenames) {
    await fileRow(page, filename).waitFor({ state: "visible", timeout: FILES_PAGE_TIMEOUT_MS });
  }
}

/** The versions of a file, newest first. */
export async function readVersions(projectId: string, path: string, branch = "main") {
  const { repositorySourceFiles: files, repositorySourceFileVersions: versions } = schema;
  return db
    .select({ id: versions.id, ingestState: versions.ingestState })
    .from(versions)
    .innerJoin(files, eq(files.id, versions.repositorySourceFileId))
    .where(
      and(eq(files.projectId, projectId), eq(files.sourcePath, path), eq(files.branchName, branch)),
    )
    .orderBy(desc(versions.createdAt), desc(versions.id));
}

/**
 * Runs `upload` and waits until the version it adds is imported. The strings alone would not show
 * that an upload which changes nothing is done.
 */
export async function waitForImport(
  projectId: string,
  path: string,
  branch: string | undefined,
  upload: () => Promise<void>,
) {
  const before = await readVersions(projectId, path, branch);
  await upload();
  await vi.waitFor(async () => {
    const versions = await readVersions(projectId, path, branch);
    expect(versions).toHaveLength(before.length + 1);
    expect(versions[0]!.ingestState).toBe("ingested");
  }, BACKGROUND_WORK);
}

/**
 * Opens a project's Files page and the dialog that has the agent translate a file. The file is the
 * one on `main`, or on the version branch named here.
 */
export async function openTranslateDialog(
  page: Page,
  project: NativeProjectFixture,
  sourcePath: string,
  branch?: string,
) {
  await openFilesPage(page, project, sourcePath, branch);
  await chooseFileAction(page, sourcePath, projectFileTreeContextMenuMessages.translateWithAgent);
  const dialog = page.getByRole("dialog", {
    name: uiText(createTranslationJobDialogMessages.title),
  });
  await dialog.waitFor({ state: "visible", timeout: 30_000 });
  return dialog;
}

/** Starts the job of an open translate dialog. Returns before the job, which runs in the background. */
export async function submitTranslateDialog(dialog: Locator) {
  await dialog
    .getByRole("button", { name: uiText(createTranslationJobDialogMessages.submit) })
    .click();
  await dialog.waitFor({ state: "hidden", timeout: 30_000 });
}

/** The status of a project's AI jobs, oldest first. */
async function readTranslationJobs(projectId: string) {
  return db
    .select({ id: schema.jobs.id, status: schema.jobs.status })
    .from(schema.jobs)
    .where(and(eq(schema.jobs.projectId, projectId), eq(schema.jobs.kind, "translation")))
    .orderBy(asc(schema.jobs.createdAt));
}

/**
 * Has the agent translate a file, as `translateFileInBrowser` does, and waits until the work is
 * done. Returns the jobs it took: a job that fails starts a follow-up before it ends.
 */
export async function translateFileAndWait(
  page: Page,
  project: NativeProjectFixture,
  sourcePath: string,
) {
  const earlier = new Set((await readTranslationJobs(project.projectId)).map(({ id }) => id));
  await translateFileInBrowser(page, project, sourcePath);
  return vi.waitFor(async () => {
    const jobs = (await readTranslationJobs(project.projectId)).filter(
      ({ id }) => !earlier.has(id),
    );
    expect(jobs).not.toEqual([]);
    for (const { status } of jobs) {
      expect(["queued", "running"]).not.toContain(status);
    }
    return jobs;
  }, FILE_JOB_WORK);
}

/**
 * Opens a project's Files page and has the agent translate a file into the languages the dialog
 * suggests. Returns before the job, which runs in the background. The file is the one on `main`, or
 * on the version branch named here.
 */
export async function translateFileInBrowser(
  page: Page,
  project: NativeProjectFixture,
  sourcePath: string,
  branch?: string,
) {
  await submitTranslateDialog(await openTranslateDialog(page, project, sourcePath, branch));
}

/**
 * Reads a Playwright download into memory. Uses `saveAs()` rather than `download.path()` so it
 * works both with a local browser and when connected to a shared remote Chromium server.
 */
export async function readPlaywrightDownload(download: Download): Promise<Buffer> {
  const dir = await mkdtemp(path.join(tmpdir(), "e2e-download-"));
  const filePath = path.join(dir, download.suggestedFilename() || "download");
  try {
    await download.saveAs(filePath);
    const failure = await download.failure();
    if (failure) {
      throw new Error(`download ${download.suggestedFilename()} failed: ${failure}`);
    }
    return await readFile(filePath);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** Leaves out translations that are not approved, in the open Download translations dialog. */
export async function chooseApprovedOnly(dialog: Locator) {
  await dialog
    .getByRole("combobox", { name: uiText(downloadTranslationsDialogMessages.stringsLabel) })
    .click();
  // The row goes on with a line that explains it.
  await dialog
    .page()
    .getByRole("option", { name: uiText(downloadTranslationsDialogMessages.approvedOnly) })
    .click();
}

/** Downloads one language of a file from its menu, with only approved translations in it. */
export async function downloadApprovedTranslations(page: Page, sourcePath: string, locale: string) {
  return downloadTranslations(page, sourcePath, locale, { approvedOnly: true });
}

/** Downloads one language of a file from its menu, with drafts too unless `approvedOnly` is set. */
export async function downloadTranslations(
  page: Page,
  sourcePath: string,
  locale: string,
  { approvedOnly = false }: { approvedOnly?: boolean } = {},
) {
  await chooseFileAction(page, sourcePath, projectFileTreeContextMenuMessages.download);
  const dialog = page.getByRole("dialog", {
    name: uiText(downloadTranslationsDialogMessages.title),
  });
  await chooseProperty(
    dialog,
    uiText(downloadTranslationsDialogMessages.targetLocaleLabel),
    locale,
  );
  if (approvedOnly) {
    await chooseApprovedOnly(dialog);
  }
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    dialog
      .getByRole("button", {
        name: uiText(downloadTranslationsDialogMessages.download),
        exact: true,
      })
      .click(),
  ]);
  return {
    filename: download.suggestedFilename(),
    content: await readPlaywrightDownload(download),
  };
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

/** The path of every source file on one branch of a project, in order. */
export async function readBranchFilePaths(projectId: string, branchName: string) {
  const rows = await db
    .select({ sourcePath: schema.repositorySourceFiles.sourcePath })
    .from(schema.repositorySourceFiles)
    .where(
      and(
        eq(schema.repositorySourceFiles.projectId, projectId),
        eq(schema.repositorySourceFiles.branchName, branchName),
      ),
    )
    .orderBy(schema.repositorySourceFiles.sourcePath);
  return rows.map(({ sourcePath }) => sourcePath);
}

/** Whether a manager hid the file, or null when the project has no such file. */
export async function readFileHidden(projectId: string, sourcePath: string) {
  const [row] = await db
    .select({ isHidden: schema.repositorySourceFiles.isHidden })
    .from(schema.repositorySourceFiles)
    .where(
      and(
        eq(schema.repositorySourceFiles.projectId, projectId),
        eq(schema.repositorySourceFiles.sourcePath, sourcePath),
      ),
    );
  return row?.isHidden ?? null;
}
