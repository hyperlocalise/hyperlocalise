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
import type { ProjectSourceStringEntry } from "@/api/routes/project/project.schema";

import { applyHtmlIngestEntryKeys, utf8FromStoredFileContent } from "./html-ingest-entries";
import { entriesFromHlOutput, type HlEntriesPayload } from "./hl-entries";
import {
  importSettingsAreActive,
  normalizeImportSettings,
  type RepositorySourceFileImportSettings,
} from "./source-file-import-settings-schema";

/**
 * The strings ingest stores for a file, from what `hl entries` read of it: HTML keyed by its
 * element paths, and Excel read through the file's import settings. A JSON file's Import filters
 * are applied by `hl entries` itself (`--import-settings`), so its entries arrive filtered. Ingest and anything
 * that must predict it (a translation sent as another project's source) both go through here.
 */
export async function applyIngestKeyLayout(
  extractedEntries: HlEntriesPayload,
  options?: {
    sourcePath?: string;
    sourceContent?: unknown;
    importSettings?: RepositorySourceFileImportSettings;
  },
): Promise<ProjectSourceStringEntry[]> {
  const sourceText = utf8FromStoredFileContent(options?.sourceContent);
  const settings = normalizeImportSettings(options?.importSettings);
  let payload = extractedEntries;
  if (options?.sourcePath && sourceText) {
    payload = applyHtmlIngestEntryKeys(options.sourcePath, sourceText, payload, {
      excludedElements: settings.html.excludedElements,
      metaNames: settings.html.metaNames,
      icuSubfilter: settings.html.icuSubfilter,
    });
  }
  if (options?.sourcePath && options.sourceContent && importSettingsAreActive(settings)) {
    const { applyXlsxIngestEntries } = await import("./xlsx-ingest-entries");
    payload = await applyXlsxIngestEntries(
      options.sourcePath,
      options.sourceContent,
      payload,
      settings.excel,
    );
  }
  return entriesFromHlOutput(payload, true);
}
