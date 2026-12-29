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
import { z } from "zod";
import { createGoSvcServerClient } from "@/lib/go-svc/go-svc-server-client";
import type { AcceptedSpellcheckWords } from "@/lib/spellcheck-dictionary/accepted-words";
import type { TranslationQaCheck, TranslationQaSegmentInput } from "./types";
import type { TranslationQaCheckType } from "@/packages/qa/setting-checks/qa-check";
import { validateTranslationSegment } from "./validate-segment";

import { QA_MODES } from "./check-catalogue";
import {
  activeQaCustomChecks,
  applyQaPolicy,
  QA_CUSTOM_CHECK_ID_PREFIX,
  type QaCheckPolicy,
  type QaCustomCheck,
} from "@/packages/qa/setting-checks/qa-policy";

export const QA_CHECK_VERSION = 4;
const checksSchema = z.array(
  z.object({
    id: z.string(),
    status: z.enum(["pass", "warn", "fail"]),
    message: z.string(),
    category: z.string().optional(),
    relatedTokens: z.array(z.string()).optional(),
  }),
);
const customChecksSchema = z.object({ results: z.array(checksSchema) });
const responseSchema = z.object({
  checks: checksSchema,
  skippedModes: z.array(z.string()).optional(),
});
const CHECK_TYPES = {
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
} as const;

/** Use exactly the editor's Go format, QA and spelling engine, plus its glossary validator. */
export async function validateScanSegment(
  input: TranslationQaSegmentInput,
  accepted: AcceptedSpellcheckWords | undefined,
  policy: QaCheckPolicy,
  { signal }: { signal?: AbortSignal } = {},
) {
  const timeout = AbortSignal.timeout(30_000);
  const customChecks = activeQaCustomChecks(policy);
  const response = await createGoSvcServerClient().qaReport.validateSegment(
    {
      sourceText: input.sourceText,
      targetText: input.targetText,
      sourcePath: input.sourcePath ?? "",
      targetLocale: input.targetLocale,
      maxLength: input.maxLength ?? 0,
      ...(input.messageFormat ? { messageFormat: input.messageFormat } : {}),
      ...(input.placeholderPatterns?.length
        ? { placeholderPatterns: [...input.placeholderPatterns] }
        : {}),
      modes: QA_MODES.filter((mode) => policy[mode].enabled),
      ...(customChecks.length > 0 ? { customChecks } : {}),
      acceptedWords: accepted?.words ?? [],
      ...(accepted?.caseSensitiveWords.length
        ? { caseSensitiveWords: accepted.caseSensitiveWords }
        : {}),
    },
    { signal: signal ? AbortSignal.any([signal, timeout]) : timeout },
  );
  const parsed = responseSchema.safeParse(response);
  if (!parsed.success) throw new Error("QA validation service returned an invalid response.");
  const checks: TranslationQaCheck[] = parsed.data.checks
    .filter((check) => check.status !== "pass")
    .map((check) => ({
      checkType: scanCheckType(check),
      severity: check.status === "fail" ? "error" : "warning",
      category: scanCheckCategory(check),
      message: check.message,
      relatedTokens: check.relatedTokens ?? [],
    }));
  const goReportedPlaceholder = checks.some((check) => check.checkType === "placeholder_mismatch");
  checks.push(
    ...validateTranslationSegment(input).filter((check) => {
      if (check.checkType === "glossary_violation") return true;
      // Go's placeholder failures are the primary result. Keep the TypeScript
      // check when Go did not report one, so disabling format cannot drop it.
      return check.checkType === "placeholder_mismatch" && !goReportedPlaceholder;
    }),
  );
  return { checks: applyQaPolicy(checks, policy), skippedChecks: parsed.data.skippedModes ?? [] };
}

/** Strings one request runs the custom rules on; go-svc takes up to 1,000. */
const CUSTOM_CHECK_SEGMENTS_PER_REQUEST = 500;

/**
 * Runs the project's own rules on a scan page. go-svc does it, not the QA CLI or Lambda: those
 * run a released checker that may not know a rule yet. Returns the failed checks per segment.
 */
export async function runCustomQaChecks(
  rules: readonly QaCustomCheck[],
  segments: readonly Pick<
    TranslationQaSegmentInput,
    "sourceText" | "targetText" | "targetLocale"
  >[],
): Promise<TranslationQaCheck[][]> {
  if (rules.length === 0) return segments.map(() => []);
  const results: TranslationQaCheck[][] = [];
  for (let start = 0; start < segments.length; start += CUSTOM_CHECK_SEGMENTS_PER_REQUEST) {
    const batch = segments.slice(start, start + CUSTOM_CHECK_SEGMENTS_PER_REQUEST);
    const response = customChecksSchema.safeParse(
      await createGoSvcServerClient().qaReport.runCustomChecks(
        {
          checks: rules,
          segments: batch.map(({ sourceText, targetText, targetLocale }) => ({
            sourceText,
            targetText,
            targetLocale,
          })),
        },
        { signal: AbortSignal.timeout(30_000) },
      ),
    );
    if (!response.success || response.data.results.length !== batch.length) {
      throw new Error("QA validation service returned an invalid response.");
    }
    results.push(
      ...response.data.results.map((checks) =>
        checks.map((check) => ({
          checkType: "custom_check" as const,
          severity: "warning" as const,
          category: "qa" as const,
          message: check.message,
          relatedTokens: check.relatedTokens ?? [],
        })),
      ),
    );
  }
  return results;
}

function scanCheckType(check: { id: string; category?: string }): TranslationQaCheckType {
  const known = CHECK_TYPES[check.id as keyof typeof CHECK_TYPES];
  if (known) return known;
  if (check.id.startsWith(QA_CUSTOM_CHECK_ID_PREFIX)) return "custom_check";
  if (check.category === "spelling") return "spelling";
  if (check.category === "placeholder") return "placeholder_mismatch";
  return "format";
}

function scanCheckCategory(check: { category?: string }): TranslationQaCheck["category"] {
  if (check.category === "spelling") return "spelling";
  if (check.category === "length") return "length";
  if (check.category === "qa") return "qa";
  if (check.category === "placeholder") return "placeholder";
  return "syntax";
}
