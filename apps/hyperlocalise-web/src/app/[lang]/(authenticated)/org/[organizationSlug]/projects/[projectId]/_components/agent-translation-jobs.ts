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
import type { ProjectFileRecord } from "@/api/routes/project/project.schema";
import { mapWithConcurrency } from "@/lib/primitives/map-with-concurrency/map-with-concurrency";
import {
  inferSupportedTranslationFileFormat,
  type SupportedTranslationFileFormat,
} from "@/lib/translation/file-formats";

const PROJECT_FILES_PAGE_SIZE = 1_000;
const CREATE_JOB_CONCURRENCY = 4;

type AgentTranslatableFile = {
  storedFileId: string;
  fileFormat: SupportedTranslationFileFormat;
};

type CreateJobOutcome = { ok: true } | { ok: false; message: string };

export async function fetchAllProjectFiles(
  fetchPage: (page: { limit: number; offset: number }) => Promise<ProjectFileRecord[]>,
): Promise<ProjectFileRecord[]> {
  const files: ProjectFileRecord[] = [];
  for (;;) {
    const page = await fetchPage({ limit: PROJECT_FILES_PAGE_SIZE, offset: files.length });
    files.push(...page);
    if (page.length < PROJECT_FILES_PAGE_SIZE) {
      return files;
    }
  }
}

export async function queueAgentTranslationJobs<T>(
  items: T[],
  createJob: (item: T) => Promise<CreateJobOutcome>,
  fallbackMessage: string,
) {
  const outcomes = await mapWithConcurrency(
    items,
    CREATE_JOB_CONCURRENCY,
    async (item): Promise<CreateJobOutcome> => {
      try {
        return await createJob(item);
      } catch (error) {
        return { ok: false, message: error instanceof Error ? error.message : fallbackMessage };
      }
    },
  );

  const createdCount = outcomes.filter((outcome) => outcome.ok).length;
  const firstFailure = outcomes.find((outcome) => !outcome.ok);
  return {
    createdCount,
    totalCount: outcomes.length,
    errorMessage: firstFailure && !firstFailure.ok ? firstFailure.message : null,
  };
}

export function selectAgentTranslatableFiles(
  files: readonly ProjectFileRecord[],
): AgentTranslatableFile[] {
  return files.flatMap((file) => {
    if (file.provider || !file.storedFileId) {
      return [];
    }
    const fileFormat = inferSupportedTranslationFileFormat(file.sourcePath);
    return fileFormat ? [{ storedFileId: file.storedFileId, fileFormat }] : [];
  });
}
