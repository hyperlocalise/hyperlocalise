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
/**
 * The server's must-fix QA rule for writes made in this app, such as a file a person imports.
 * It is the TypeScript side of `internal/i18n/qaenforce` (Go), which holds editor saves and the
 * public API to the same rule: a check is must fix for a locale when it is on as an error there
 * and the project turned off "dismissible" for it. Only the deterministic checks go-svc runs are
 * enforced: format, placeholders, length and the segment QA modes. Spelling, glossary and
 * guideline checks stay with the editor.
 */
import { createGoSvcServerClient } from "@/lib/go-svc/go-svc-server-client";
import type { ValidateSegmentBody } from "@/lib/go-svc/go-svc-client.types";
import type { MessageFormat } from "@/lib/i18n/message-format";
import { mapWithConcurrency } from "@/lib/primitives/map-with-concurrency/map-with-concurrency";

import type { allowedStrayText } from "./allowed-stray-text";
import {
  isQaCheckMustFix,
  QA_CUSTOM_CHECK_ID_PREFIX,
  type QaCheckPolicy,
  type QaCustomCheck,
  resolveQaPolicy,
} from "@/packages/qa/setting-checks/qa-policy";
import type { TranslationQaCheckType } from "@/packages/qa/setting-checks/qa-check";

const MUST_FIX_CHECK_TIMEOUT_MS = 10_000;
const MUST_FIX_CHECK_CONCURRENCY = 8;

/** The segment QA modes go-svc runs, as `segmentvalidate.KnownQAModes` names them. */
const SEGMENT_QA_MODES = [
  "same_as_source",
  "whitespace_only",
  "not_localized",
  "escaped_char_mismatch",
  "numbers_mismatch",
  "punctuation_mismatch",
  "character_case_mismatch",
  "unreachable_plural_case",
  "stray_text",
  "tag_spaces",
] as const satisfies readonly TranslationQaCheckType[];

/** Check types go-svc can run on one segment: the QA modes plus format, placeholders and length. */
const SERVER_CHECK_TYPES = new Set<string>([
  ...SEGMENT_QA_MODES,
  "format",
  "whitespace_mismatch",
  "placeholder_mismatch",
  "length",
  "custom_check",
]);

/** Policy check type for a go-svc check, as `qavalidate.CheckType` maps it. */
const CHECK_TYPE_BY_ID: Record<string, TranslationQaCheckType> = {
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
};

function checkTypeOf(check: { id?: unknown; category?: unknown }): string {
  const byId = typeof check.id === "string" ? CHECK_TYPE_BY_ID[check.id] : undefined;
  if (byId) return byId;
  if (typeof check.id === "string" && check.id.startsWith(QA_CUSTOM_CHECK_ID_PREFIX)) {
    return "custom_check";
  }
  return check.category === "placeholder" ? "placeholder_mismatch" : "format";
}

/**
 * The check types the project's policy makes must fix for one target locale that the server
 * can run. The policy is read with its defaults (`resolveQaPolicy`), so the character limit is
 * must fix unless the project made it dismissible, a warning or off.
 */
export function serverMustFixCheckTypes(
  policy: Partial<QaCheckPolicy> | null | undefined,
  targetLocale: string,
): Set<string> {
  const types = new Set<string>();
  for (const [checkType, setting] of Object.entries(resolveQaPolicy(policy))) {
    if (!setting || !SERVER_CHECK_TYPES.has(checkType)) continue;
    if (checkType === "custom_check" && !setting.rules?.length) continue;
    if (isQaCheckMustFix(setting, targetLocale)) types.add(checkType);
  }
  return types;
}

/** Whether the character limit is the only must-fix check, so rows without a limit pass. */
export function onlyCharacterLimit(mustFixTypes: ReadonlySet<string>) {
  return mustFixTypes.size === 1 && mustFixTypes.has("length");
}

export type MustFixCheckRow = {
  sourceText: string;
  targetText: string;
  sourcePath: string;
  maxLength?: number | null;
  messageFormat?: MessageFormat | null;
  placeholderPatterns?: readonly string[] | null;
};

export type MustFixViolation = { checkType: string; message: string };

export type ValidateMustFixSegment = (
  body: ValidateSegmentBody,
  options: { signal: AbortSignal },
) => Promise<{ checks: unknown[] }>;

const validateWithGoSvc: ValidateMustFixSegment = (body, options) =>
  createGoSvcServerClient().qaReport.validateSegment(body, options);

/**
 * Runs the must-fix checks on each row and returns the rows that fail, by index, with their
 * first failure. Empty text is not checked: clearing a translation is not a QA failure. A
 * go-svc error is thrown rather than read as a pass, so a must-fix rule is never skipped.
 */
export async function findMustFixViolations(
  input: {
    mustFixTypes: ReadonlySet<string>;
    /** The project's own rules, run when `custom_check` is must fix. */
    customChecks?: readonly QaCustomCheck[];
    targetLocale: string;
    rows: readonly MustFixCheckRow[];
    /** Whether the project asked for the text a stray text finding is about. */
    isAllowedStrayText?: ReturnType<typeof allowedStrayText>;
    signal?: AbortSignal;
  },
  validate: ValidateMustFixSegment = validateWithGoSvc,
): Promise<Map<number, MustFixViolation>> {
  const violations = new Map<number, MustFixViolation>();
  if (input.mustFixTypes.size === 0 || input.rows.length === 0) return violations;
  const customChecks = input.mustFixTypes.has("custom_check") ? (input.customChecks ?? []) : [];
  const modes = SEGMENT_QA_MODES.filter((mode) => input.mustFixTypes.has(mode));
  // The character limit is must fix in most projects, but only strings with a limit can fail it.
  const lengthOnly = onlyCharacterLimit(input.mustFixTypes);
  const indexed = input.rows.map((row, index) => ({ row, index }));
  await mapWithConcurrency(indexed, MUST_FIX_CHECK_CONCURRENCY, async ({ row, index }) => {
    if (!row.targetText.trim()) return;
    if (lengthOnly && !(row.maxLength && row.maxLength > 0)) return;
    const signal = input.signal
      ? AbortSignal.any([input.signal, AbortSignal.timeout(MUST_FIX_CHECK_TIMEOUT_MS)])
      : AbortSignal.timeout(MUST_FIX_CHECK_TIMEOUT_MS);
    const { checks } = await validate(
      {
        sourceText: row.sourceText,
        targetText: row.targetText,
        sourcePath: row.sourcePath,
        ...(row.maxLength && row.maxLength > 0 ? { maxLength: row.maxLength } : {}),
        ...(row.messageFormat ? { messageFormat: row.messageFormat } : {}),
        ...(row.placeholderPatterns?.length
          ? { placeholderPatterns: [...row.placeholderPatterns] }
          : {}),
        ...(customChecks.length > 0 ? { customChecks } : {}),
        modes,
        targetLocale: input.targetLocale,
        acceptedWords: [],
      },
      { signal },
    );
    for (const check of checks) {
      if (typeof check !== "object" || check === null) continue;
      const { status, message } = check as { status?: unknown; message?: unknown };
      if (status !== "fail" && status !== "warn") continue;
      const checkType = checkTypeOf(check as { id?: unknown; category?: unknown });
      if (!input.mustFixTypes.has(checkType)) continue;
      if (
        checkType === "stray_text" &&
        (await input.isAllowedStrayText?.({ ...row, targetLocale: input.targetLocale }))
      ) {
        continue;
      }
      violations.set(index, {
        checkType,
        message: typeof message === "string" ? message.split(" | ")[0]!.trim() : checkType,
      });
      return;
    }
  });
  return violations;
}
