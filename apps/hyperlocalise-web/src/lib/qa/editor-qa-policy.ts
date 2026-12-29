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
import { UNEDITED_MATCH_CHECK_ID } from "@/lib/qa/unedited-match";
import type { TranslationQaCheckType } from "@/packages/qa/setting-checks/qa-check";
import {
  isQaCheckDismissible,
  QA_CUSTOM_CHECK_ID_PREFIX,
  type QaCheckPolicy,
} from "@/packages/qa/setting-checks/qa-policy";

const EDITOR_CHECK_TYPES: Record<string, TranslationQaCheckType> = {
  "qa-not-localized": "not_localized",
  "qa-whitespace-only": "whitespace_only",
  "qa-same-as-source": "same_as_source",
  "qa-escaped-char-mismatch": "escaped_char_mismatch",
  "qa-numbers-mismatch": "numbers_mismatch",
  "qa-punctuation-mismatch": "punctuation_mismatch",
  "qa-character-case-mismatch": "character_case_mismatch",
  "qa-unreachable-plural-case": "unreachable_plural_case",
  "qa-stray-text": "stray_text",
  "qa-tag-spaces": "tag_spaces",
  "format-whitespace-profile": "whitespace_mismatch",
  length: "length",
  [UNEDITED_MATCH_CHECK_ID]: "unedited_match",
};

/** Pass a locale's policy (`qaPolicyForLocale`): the editor checks one locale at a time. */
export function applyEditorQaPolicy(
  checks: readonly ContentEditorFormatCheck[],
  policy: QaCheckPolicy,
): ContentEditorFormatCheck[] {
  return checks.flatMap((check) => {
    const type =
      EDITOR_CHECK_TYPES[check.id] ??
      (check.id.startsWith(QA_CUSTOM_CHECK_ID_PREFIX)
        ? "custom_check"
        : check.category === "spelling"
          ? "spelling"
          : check.category === "glossary"
            ? "glossary_violation"
            : check.category === "placeholder"
              ? "placeholder_mismatch"
              : check.category === "length"
                ? "length"
                : check.category === "qa"
                  ? null
                  : "format");
    if (!type) return [check];
    const setting = policy[type];
    if (!setting?.enabled) return [];
    if (check.status === "pass") return [check];
    const blocking = setting.severity === "error";
    return [
      {
        ...check,
        status: blocking ? ("fail" as const) : ("warn" as const),
        ...(blocking && !isQaCheckDismissible(setting) ? { mustFix: true } : {}),
      },
    ];
  });
}
