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
import { type AnyColumn, type SQL, sql } from "drizzle-orm";

import { normalizePlaceholderPatterns } from "@/lib/i18n/placeholder-patterns";

/**
 * SQL for a file's effective custom placeholder patterns: the file's own list, or the project's
 * when the file has none (`placeholder_patterns` is null). Pass the project ID column of the row
 * being read, so a key with no file still gets the project's patterns. The selected value goes through
 * `normalizePlaceholderPatterns`.
 *
 * go-svc and public-api resolve the same way; see `effectivePlaceholderPatternsSQL` there.
 */
export function effectivePlaceholderPatternsSql(
  filePatternsColumn: AnyColumn,
  projectIdColumn: AnyColumn,
): SQL<string[]> {
  return sql`coalesce(${filePatternsColumn}, (select project_defaults.placeholder_patterns from projects project_defaults where project_defaults.id = ${projectIdColumn}))`.mapWith(
    normalizePlaceholderPatterns,
  );
}
