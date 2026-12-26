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
import { and, inArray, isNotNull, isNull, or, type SQL } from "drizzle-orm";

import * as schema from "@/lib/database/schema";

/**
 * The queries that concern any of these languages. A query about a string that names no language is
 * about the string in every language. One with neither is about none of them in particular. The Go
 * services keep the same rule in `InLanguageSQL` (internal/queries/queries.go). Keep them in step.
 */
export function queriesInLanguages(targetLocales: string[]): SQL {
  const { targetLocale, translationKeyId } = schema.issueSheetIssues;
  return or(
    inArray(targetLocale, targetLocales),
    and(isNull(targetLocale), isNotNull(translationKeyId)),
  )!;
}
