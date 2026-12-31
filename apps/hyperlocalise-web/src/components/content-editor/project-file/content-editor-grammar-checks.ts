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
import { apiClient } from "@/lib/api-client-instance";
import type { GrammarMistake } from "@/lib/qa/grammar-mistake";
import { grammarMistakeMessage } from "@/lib/qa/grammar-mistake";
import {
  mapQaFindingToFormatCheck,
  translationQaCheckLabel,
} from "@/lib/qa/map-finding-to-format-check";
import { withoutAcceptedSpelling } from "@/lib/qa/merge-format-checks";
import { GRAMMAR_LIMIT_CHECK_ID } from "@/packages/content-editor/showing-checks/grammar-check-rules";
import {
  aiProofreadingFor,
  qaCheckLevelForLocale,
  type QaCheckPolicy,
} from "@/packages/qa/setting-checks/qa-policy";
import type {
  ContentEditorFormatCheck,
  ContentEditorSegment,
} from "@/packages/strings/describing-strings/string-types";

const MAX_CACHED_ANSWERS = 500;

/** Answers by text, so going back to a string or undoing a change does not ask AI again. */
export type GrammarAnswerCache = Map<string, GrammarMistake[]>;

/** The answer as the rows a scan would show, by the project's settings and dictionaries of now. */
export function grammarFormatChecks(input: {
  mistakes: readonly GrammarMistake[];
  segment: Pick<ContentEditorSegment, "key" | "sourceText" | "targetLocale">;
  value: string;
  policy: Pick<QaCheckPolicy, "grammar" | "spelling">;
  acceptsWord: (word: string, text: string) => boolean;
}): ContentEditorFormatCheck[] {
  const { segment, value } = input;
  const checks = input.mistakes.flatMap((mistake) => {
    const checkType = mistake.kind ?? "grammar";
    if (!aiProofreadingFor(input.policy, segment.targetLocale)[checkType]) return [];
    const level = qaCheckLevelForLocale(input.policy[checkType], segment.targetLocale);
    const check = mapQaFindingToFormatCheck({
      checkType,
      severity: level.severity,
      category: checkType === "spelling" ? "spelling" : "qa",
      message: grammarMistakeMessage(mistake),
      relatedTokens: [mistake.text, mistake.suggestion],
      sourceText: segment.sourceText,
      targetText: value,
      key: segment.key,
      targetLocale: segment.targetLocale,
    });
    return check ? [check] : [];
  });
  return withoutAcceptedSpelling(checks, value, input.acceptsWord);
}

/** The live grammar rows of a text, or null when there is no answer to show. */
export async function fetchEditorGrammarChecks(input: {
  organizationSlug: string;
  projectId: string;
  segment: ContentEditorSegment;
  value: string;
  policy: Pick<QaCheckPolicy, "grammar" | "spelling">;
  acceptsWord: (word: string, text: string) => boolean;
  limitMessage: string;
  cache: GrammarAnswerCache;
  signal?: AbortSignal;
}): Promise<ContentEditorFormatCheck[] | null> {
  const { segment, value, cache } = input;
  const cacheKey = JSON.stringify([segment.targetLocale, segment.sourceText, value]);
  let mistakes = cache.get(cacheKey);
  if (!mistakes) {
    const response = await apiClient.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].files.detail.cat.grammar.$post(
      {
        param: { organizationSlug: input.organizationSlug, projectId: input.projectId },
        json: {
          translationKeyId: segment.id,
          targetLocale: segment.targetLocale,
          sourceText: segment.sourceText,
          targetText: value,
        },
      },
      { init: { signal: input.signal } },
    );
    if (response.status === 402) {
      return [
        {
          id: GRAMMAR_LIMIT_CHECK_ID,
          label: translationQaCheckLabel(
            aiProofreadingFor(input.policy, segment.targetLocale).grammar ? "grammar" : "spelling",
          ),
          status: "warn",
          category: "qa",
          message: input.limitMessage,
        },
      ];
    }
    // Any other refusal leaves the editor as it was: a check must not get in the way of the work.
    if (response.status !== 200) return null;
    ({ mistakes } = await response.json());
    if (cache.size >= MAX_CACHED_ANSWERS) cache.delete(cache.keys().next().value!);
    cache.set(cacheKey, mistakes);
  }
  return grammarFormatChecks({ ...input, mistakes });
}
