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

import {
  excelImportSettingsAreActive,
  htmlImportSettingsAreActive,
  jsonImportSettingsAreActive,
  normalizeImportSettings,
  officeImportSettingsAreActive,
  sourcePathImportKind,
  type RepositorySourceFileImportSettings,
} from "./source-file-import-settings-schema";

/**
 * Import settings are applied only by the CLI parser (`hl entries --import-settings`, the
 * `import_settings` of an `hl run` file mapping, and go-svc's extract), so ingest, jobs and
 * every other reading of a JSON, HTML, Excel, Word or PowerPoint file give the same keys.
 */

/** Sandbox file of the import settings handed to `hl entries` and `hl run`. */
export const IMPORT_SETTINGS_SANDBOX_FILENAME = ".hl-import-settings.json";

export type CliImportSettings = RepositorySourceFileImportSettings;

/**
 * The file's normalised import settings in the shape the CLI reads, or null when the section
 * for the file's format (`json`, `html`, `excel` or `office`) is not active. The CLI reads only the
 * section for the file's format.
 */
export function cliImportSettings(
  sourcePath: string,
  settings: RepositorySourceFileImportSettings | null | undefined,
): CliImportSettings | null {
  const normalized = normalizeImportSettings(settings);
  switch (sourcePathImportKind(sourcePath)) {
    case "json":
      return jsonImportSettingsAreActive(normalized.json) ? normalized : null;
    case "html":
      return htmlImportSettingsAreActive(normalized.html) ? normalized : null;
    case "excel":
      return excelImportSettingsAreActive(normalized.excel) ? normalized : null;
    case "office":
      return officeImportSettingsAreActive(normalized.office) ? normalized : null;
    default:
      return null;
  }
}
