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

import { inferSupportedTranslationFileFormat } from "@/lib/translation/file-formats";

import {
  jsonImportSettingsAreActive,
  normalizeImportSettings,
  type JsonImportSettings,
  type RepositorySourceFileImportSettings,
} from "./source-file-import-settings-schema";

/**
 * JSON Import filters are applied by the CLI parser (`hl entries --import-settings`, the
 * `import_settings` of an `hl run` file mapping, and go-svc's extract), so ingest, jobs and
 * every other reading of a JSON file give the same keys.
 */

/** Sandbox file of the import filters handed to `hl entries` and `hl run`. */
export const JSON_IMPORT_SETTINGS_SANDBOX_FILENAME = ".hl-import-settings.json";

export type JsonCliImportSettings = { json: JsonImportSettings };

export function isJsonTranslationSourcePath(sourcePath: string): boolean {
  const format = inferSupportedTranslationFileFormat(sourcePath);
  return format === "json" || format === "jsonc";
}

/**
 * The file's JSON filters in the shape the CLI reads, or null when the file is not JSON or has
 * no active JSON filters. Only the JSON part is sent: HTML and Excel filters are still applied
 * by the app after `hl entries`.
 */
export function jsonCliImportSettings(
  sourcePath: string,
  settings: RepositorySourceFileImportSettings | null | undefined,
): JsonCliImportSettings | null {
  if (!isJsonTranslationSourcePath(sourcePath)) {
    return null;
  }
  const normalized = normalizeImportSettings(settings);
  return jsonImportSettingsAreActive(normalized.json) ? { json: normalized.json } : null;
}
