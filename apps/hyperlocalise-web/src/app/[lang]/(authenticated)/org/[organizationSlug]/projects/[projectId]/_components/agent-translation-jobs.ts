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
import {
  inferSupportedTranslationFileFormat,
  type SupportedTranslationFileFormat,
} from "@/lib/translation/file-formats";

const PROJECT_FILES_PAGE_SIZE = 1_000;

export type AgentTranslatableFile = {
  storedFileId: string;
  sourcePath: string;
  fileFormat: SupportedTranslationFileFormat;
};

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

export function selectAgentTranslatableFiles(
  files: readonly ProjectFileRecord[],
): AgentTranslatableFile[] {
  return files.flatMap((file) => {
    if (file.provider || !file.storedFileId) {
      return [];
    }
    const fileFormat = inferSupportedTranslationFileFormat(file.sourcePath);
    return fileFormat
      ? [{ storedFileId: file.storedFileId, sourcePath: file.sourcePath, fileFormat }]
      : [];
  });
}
