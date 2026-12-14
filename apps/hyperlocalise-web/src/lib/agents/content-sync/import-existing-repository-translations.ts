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
import { basename } from "node:path";

import { createStoredFile } from "@/lib/file-storage/records";
import { getFileStorageAdapter } from "@/lib/file-storage/get-file-storage-adapter";
import { sourceContentType } from "@/lib/file-storage/source-file-metadata";
import { createLogger } from "@/lib/log";
import { isErr } from "@/lib/primitives/result/results";
import { loadProjectTranslationsAsPrefilledEntries } from "@/lib/projects/translations/project-translation-service";
import type { TranslationFileImportQueue } from "@/lib/workflow/types";

import type { ContentSyncRepositoryReader } from "./content-sync-provider";

const logger = createLogger("content-sync-existing-translations");

export type ExistingTranslationFile = {
  /** In the repository. */
  repositoryPath: string;
  /** The source file's path in the project. */
  sourcePath: string;
  locale: string;
};

export type ExistingTranslationsSummary = {
  /** Language files queued for import. */
  queued: number;
  /** Language files left alone because the project already has translations for them. */
  skipped: number;
  /** Language files that could not be read or queued; tried again next run. */
  failed: number;
};

/**
 * Imports the language files a repository already has, the first time a sync sees them: a
 * file is imported only while the project has no translation of its source file for that
 * locale, so later runs never put the repository's copy over work done in the project.
 * Imported text is put in review unless the sync says to approve it; approved translations,
 * hidden or locked strings and text equal to the source are never overwritten.
 */
export async function importExistingRepositoryTranslations(input: {
  organizationId: string;
  projectId: string;
  reader: ContentSyncRepositoryReader;
  commitSha: string;
  files: ExistingTranslationFile[];
  status: "needs_review" | "approved";
  uploadSurface: string;
  importQueue: TranslationFileImportQueue;
}): Promise<ExistingTranslationsSummary> {
  const summary: ExistingTranslationsSummary = { queued: 0, skipped: 0, failed: 0 };
  for (const file of input.files) {
    const current = await loadProjectTranslationsAsPrefilledEntries({
      organizationId: input.organizationId,
      projectId: input.projectId,
      sourcePath: file.sourcePath,
      targetLocale: file.locale,
    });
    if (current.translatedKeyCount > 0) {
      summary.skipped += 1;
      continue;
    }
    const content = await input.reader.readFile({
      commitSha: input.commitSha,
      path: file.repositoryPath,
    });
    if (isErr(content)) {
      summary.failed += 1;
      continue;
    }
    try {
      const filename = basename(file.repositoryPath);
      const storedFile = await createStoredFile({
        organizationId: input.organizationId,
        projectId: input.projectId,
        createdByUserId: null,
        role: "reference",
        sourceKind: "tms_file",
        filename,
        contentType: sourceContentType(filename),
        content: content.value,
        metadata: {
          sourcePath: file.sourcePath,
          targetLocale: file.locale,
          importStatus: input.status,
          uploadSurface: input.uploadSurface,
        },
        adapter: getFileStorageAdapter(),
      });
      await input.importQueue.enqueue({
        organizationId: input.organizationId,
        projectId: input.projectId,
        storedFileId: storedFile.id,
        sourcePath: file.sourcePath,
        targetLocale: file.locale,
        importStatus: input.status,
        translationFilename: filename,
        protections: { allowEqualToSource: false, overwriteApproved: false },
      });
      summary.queued += 1;
    } catch (error) {
      logger.warn(
        { projectId: input.projectId, locale: file.locale, err: error },
        "content sync could not queue an existing translation file",
      );
      summary.failed += 1;
    }
  }
  return summary;
}
