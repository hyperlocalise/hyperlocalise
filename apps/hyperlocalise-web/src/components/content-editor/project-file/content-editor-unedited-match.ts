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
import { applyEditorQaPolicy } from "@/lib/qa/editor-qa-policy";
import { mapQaFindingToFormatCheck } from "@/lib/qa/map-finding-to-format-check";
import type { TranslationOrigin } from "@/lib/projects/translations/translation-origin-rule";
import { findUneditedMatch, uneditedMatchMessage } from "@/lib/qa/unedited-match";
import { qaPolicyForLocale, type QaCheckPolicy } from "@/packages/qa/setting-checks/qa-policy";
import type {
  ContentEditorFormatCheck,
  ContentEditorSegment,
  ContentEditorTranslationMemoryMatch,
} from "@/packages/strings/describing-strings/string-types";

/** The row a scan would show for a translation that is still that of a close memory match. */
export function uneditedMatchFormatCheck(input: {
  segment: Pick<ContentEditorSegment, "key" | "sourceText" | "targetLocale" | "pluralCategory">;
  value: string;
  matches: readonly ContentEditorTranslationMemoryMatch[];
  savedOrigin: TranslationOrigin | undefined;
  policy: QaCheckPolicy;
}): ContentEditorFormatCheck | null {
  const { segment, value } = input;
  const match = findUneditedMatch(input.matches, segment.sourceText, {
    text: value,
    isMachineText: input.savedOrigin === "machine",
    isPluralForm: Boolean(segment.pluralCategory),
  });
  if (!match) return null;
  const check = mapQaFindingToFormatCheck({
    checkType: "unedited_match",
    severity: "warning",
    category: "qa",
    message: uneditedMatchMessage(match),
    relatedTokens: [],
    sourceText: segment.sourceText,
    targetText: value,
    key: segment.key,
    targetLocale: segment.targetLocale,
  })!;
  const policy = qaPolicyForLocale(input.policy, segment.targetLocale);
  return applyEditorQaPolicy([check], policy)[0] ?? null;
}
