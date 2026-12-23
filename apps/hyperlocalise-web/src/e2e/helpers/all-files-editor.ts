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
/** The editor's list of every file of a project, and what each of those files holds. */
import type { Page, Response } from "playwright";

import { CONTENT_EDITOR_ALL_FILES_SOURCE_PATH } from "@/lib/projects/content-editor-all-files";

import { e2eUrl, organizationPath } from "../constants";
import { forgetEditorTips, QUEUE_PATH, skipEditorIntroduction } from "./content-editor-fixture";
import { readFileStrings } from "./file-settings";
import type { NativeProjectFixture } from "./issue-sheet-fixture";

const PAGE_TIMEOUT_MS = 60_000;
const FRENCH = "fr-FR";

export type AllFilesPage = {
  segments: { externalStringId: string; key: string; sourceText: string; sourcePath?: string }[];
  pagination?: { offset: number; limit: number; totalCount: number; hasMore: boolean };
};

/** The strings and the total in one of the editor's reads of its list. */
export async function readAllFilesPage(response: Response | null) {
  if (!response?.ok()) {
    throw new Error(`The editor could not read its list: ${response?.status()}`);
  }
  const body = (await response.json()) as { contentEditorQueue: AllFilesPage };
  return body.contentEditorQueue;
}

/**
 * Opens the editor on every file of a project as a first visit, and closes its layout question and
 * tour. Sign in first. Returns the first page of strings it read, with the address and token it
 * read them with, to send requests the editor would not.
 */
export async function openAllFiles(
  page: Page,
  project: NativeProjectFixture,
  { branch, locale = FRENCH }: { branch?: string; locale?: string } = {},
) {
  await page.evaluate(() => localStorage.clear());
  await forgetEditorTips(project.organizationId);
  const query = new URLSearchParams({
    sourcePath: CONTENT_EDITOR_ALL_FILES_SOURCE_PATH,
    locale,
    ...(branch ? { branch } : {}),
  });
  const path = `/projects/${project.projectId}/strings?${query}`;
  const [response] = await Promise.all([
    page.waitForResponse(
      (answer) => {
        const url = new URL(answer.url());
        return (
          answer.request().method() === "GET" &&
          url.pathname.endsWith(QUEUE_PATH) &&
          url.searchParams.get("sourcePath") === CONTENT_EDITOR_ALL_FILES_SOURCE_PATH
        );
      },
      { timeout: PAGE_TIMEOUT_MS },
    ),
    page.goto(e2eUrl(organizationPath(project.organizationSlug, path)), {
      waitUntil: "domcontentloaded",
      timeout: PAGE_TIMEOUT_MS,
    }),
  ]);
  const firstPage = await readAllFilesPage(response);
  const authorization = await response.request().headerValue("authorization");
  if (!authorization) throw new Error("The editor read its list without a token");
  await skipEditorIntroduction(page);
  return {
    firstPage,
    base: response.url().split(QUEUE_PATH)[0]!,
    headers: { authorization },
  };
}

export type FileTranslations = Record<
  string,
  Record<string, { text: string | null; status: string | null }>
>;

/**
 * Each file's strings with their translation, by path and then by key: files may share a key. A
 * string without a translation has nulls.
 */
export async function readTranslationsByFile(
  projectId: string,
  sourcePaths: readonly string[],
  { branch, locale }: { branch?: string; locale?: string } = {},
): Promise<FileTranslations> {
  const files = await Promise.all(
    sourcePaths.map(async (sourcePath) => {
      const strings = await readFileStrings(projectId, sourcePath, locale, branch);
      const translations = Object.entries(strings).map(([key, { text, status }]) => [
        key,
        { text, status },
      ]);
      return [sourcePath, Object.fromEntries(translations)];
    }),
  );
  return Object.fromEntries(files);
}
