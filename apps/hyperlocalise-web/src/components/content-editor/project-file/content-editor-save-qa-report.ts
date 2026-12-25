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
import type { ContentEditorFormatCheck } from "@/packages/strings/describing-strings/string-types";
import type { TranslationSaveQaReport } from "@/lib/qa/revision-qa-check";

/** Ids of checks go-svc's segment validator runs, and so re-runs itself on save. */
const SERVER_CHECK_ID_PREFIXES = ["format-", "custom-placeholder-", "qa-"] as const;
const SERVER_CHECK_IDS = new Set(["length"]);

function isServerCheck(id: string) {
  return (
    SERVER_CHECK_IDS.has(id) || SERVER_CHECK_ID_PREFIXES.some((prefix) => id.startsWith(prefix))
  );
}

/**
 * The save gate's outcome for go-svc: the person saved anyway, and the failing checks only the
 * editor ran (spelling, glossary, guideline). Checks go-svc runs are left out because it re-runs
 * them on the saved text and does not trust the editor's result for those.
 */
export function buildSaveQaReport(
  failures: readonly ContentEditorFormatCheck[],
  overridden: boolean,
): TranslationSaveQaReport {
  const seen = new Set<string>();
  const failed: TranslationSaveQaReport["failed"] = [];
  for (const check of failures) {
    if (check.status === "pass" || isServerCheck(check.id) || seen.has(check.id)) continue;
    seen.add(check.id);
    failed.push({
      id: check.id,
      status: check.status,
      ...(check.category ? { category: check.category } : {}),
    });
  }
  return { overridden, failed };
}
