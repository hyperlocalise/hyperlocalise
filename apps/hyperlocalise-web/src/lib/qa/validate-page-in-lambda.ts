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
import { invokeLambda, type LambdaInvocationError } from "@/lib/aws/invoke-lambda";
import { createLogger } from "@/lib/log";
import { isErr } from "@/lib/primitives/result/results";
import { mapWithConcurrency } from "@/lib/primitives/map-with-concurrency/map-with-concurrency";
import type { AcceptedSpellcheckWords } from "@/lib/spellcheck-dictionary/accepted-words";

import type { QaCheckPolicy } from "@/packages/qa/setting-checks/qa-policy";
import {
  qaValidateReportSchema,
  type QaPageSegment,
  type QaSegmentResult,
} from "./qa-validate-report";
import type { TranslationQaGlossaryTerm } from "./types";

const logger = createLogger("translation-qa-lambda");

/** The request version apps/qa-validate-lambda reads. */
const QA_VALIDATE_SCHEMA_VERSION = 1;
/**
 * A synchronous invocation's request and response are limited to 6 MB each. Requests are planned to
 * stay under this, which leaves room for the response and for the request's other fields.
 */
export const QA_VALIDATE_REQUEST_BYTES = 4_000_000;
/** Room for segments in a request, however much the terms and words of its language take. */
const QA_VALIDATE_MIN_SEGMENT_BYTES = 1_000_000;
/** Longer than the Lambda's own timeout (2 minutes), so the Lambda reports its timeout first. */
const QA_VALIDATE_TIMEOUT_MS = 150_000;
/** Requests of one page that run at once. Nearly every page is one request. */
const QA_VALIDATE_CONCURRENCY = 4;
/** How many times a request whose response is too large, or that needs too much memory, is halved. */
const QA_VALIDATE_MAX_HALVINGS = 3;

type QaPageContext = {
  glossaryTerms: readonly TranslationQaGlossaryTerm[];
  acceptedWordsByLocale: Record<string, AcceptedSpellcheckWords>;
};

export type QaValidateRequestPlan = QaPageContext & { segments: QaPageSegment[] };

export class QaValidateLambdaError extends Error {
  constructor(readonly error: LambdaInvocationError) {
    const type = error.code === "lambda_function_error" ? ` (${error.errorType ?? "unknown"})` : "";
    super(
      `The qa-validate Lambda failed: ${error.code}${type}`,
      error.code === "lambda_invoke_failed" ? { cause: error.cause } : undefined,
    );
    this.name = "QaValidateLambdaError";
  }
}

function jsonBytes(value: unknown) {
  // The comma that separates it from the next one counts too.
  return Buffer.byteLength(JSON.stringify(value), "utf8") + 1;
}

function languageOf(locale: string) {
  return locale.trim().toLowerCase().split(/[-_]/, 1)[0]!;
}

/** The glossary terms and accepted words of one language, whatever their region. */
function contextForLanguage(context: QaPageContext, language: string): QaPageContext {
  return {
    glossaryTerms: context.glossaryTerms.filter(
      (term) => languageOf(term.targetLocale) === language,
    ),
    acceptedWordsByLocale: Object.fromEntries(
      Object.entries(context.acceptedWordsByLocale).filter(
        ([locale]) => languageOf(locale) === language,
      ),
    ),
  };
}

/**
 * Splits a page into requests of at most `maxBytes`. Usually the page is one request. Otherwise
 * languages are packed together, each with only its own glossary terms and accepted words, and a
 * language that is too large by itself is split by segments. Regions of a language stay together,
 * because "fr-FR" uses the terms of "fr" when it has none.
 */
export function planQaValidateRequests(
  page: QaPageContext & { segments: readonly QaPageSegment[] },
  maxBytes = QA_VALIDATE_REQUEST_BYTES,
): QaValidateRequestPlan[] {
  const whole = {
    segments: [...page.segments],
    glossaryTerms: page.glossaryTerms,
    acceptedWordsByLocale: page.acceptedWordsByLocale,
  };
  if (page.segments.length === 0) return [];
  if (jsonBytes(whole) <= maxBytes) return [whole];

  const segmentsByLanguage = Map.groupBy(page.segments, (segment) =>
    languageOf(segment.targetLocale),
  );
  const plans: QaValidateRequestPlan[] = [];
  let open: { plan: QaValidateRequestPlan; bytes: number } | null = null;
  for (const [language, segments] of segmentsByLanguage) {
    const context = contextForLanguage(page, language);
    const contextBytes = jsonBytes(context);
    const languageBytes =
      contextBytes + segments.reduce((bytes, segment) => bytes + jsonBytes(segment), 0);
    if (open && open.bytes + languageBytes <= maxBytes) {
      open.bytes += languageBytes;
      open.plan.segments.push(...segments);
      open.plan.glossaryTerms = [...open.plan.glossaryTerms, ...context.glossaryTerms];
      Object.assign(open.plan.acceptedWordsByLocale, context.acceptedWordsByLocale);
      continue;
    }
    open = null;
    // Terms and words are repeated in each request. When they alone nearly fill one, a request may
    // grow past the plan, so that the segments do not end up in hundreds of requests.
    const languageMaxBytes = Math.max(maxBytes, contextBytes + QA_VALIDATE_MIN_SEGMENT_BYTES);
    for (const segment of segments) {
      const bytes = jsonBytes(segment);
      if (!open || (open.plan.segments.length > 0 && open.bytes + bytes > languageMaxBytes)) {
        open = {
          plan: {
            segments: [],
            glossaryTerms: context.glossaryTerms,
            acceptedWordsByLocale: { ...context.acceptedWordsByLocale },
          },
          bytes: contextBytes,
        };
        plans.push(open.plan);
      }
      open.plan.segments.push(segment);
      open.bytes += bytes;
    }
  }
  return plans;
}

/**
 * Runs a page's rule checks in the qa-validate Lambda. It runs the checks of the deployed commit,
 * where the sandbox runs those of a released `hl`. Throws when a request fails, and the caller then
 * checks the page one segment at a time.
 */
export async function validateQaPageInLambda(input: {
  functionName: string;
  segments: QaPageSegment[];
  policy: QaCheckPolicy;
  glossaryTerms: readonly TranslationQaGlossaryTerm[];
  acceptedWordsByLocale: Record<string, AcceptedSpellcheckWords>;
  logContext: { organizationId: string; projectId: string; runId: string; page?: number };
}): Promise<QaSegmentResult[]> {
  const startedAt = Date.now();
  // The scan's estimate phase runs `quality_estimate` and `grammar`, go-svc `custom_check`, and the
  // scan itself `unedited_match`; the Lambda has none of them.
  const {
    quality_estimate: _qualityEstimate,
    custom_check: _customCheck,
    grammar: _grammar,
    unedited_match: _uneditedMatch,
    ...checks
  } = input.policy;
  const checkLevels = Object.fromEntries(
    Object.entries(checks).map(([checkType, { enabled, severity }]) => [
      checkType,
      { enabled, severity },
    ]),
  );

  async function check(plan: QaValidateRequestPlan, halvings: number): Promise<QaSegmentResult[]> {
    const accepted = Object.entries(plan.acceptedWordsByLocale);
    const response = await invokeLambda(
      input.functionName,
      {
        schemaVersion: QA_VALIDATE_SCHEMA_VERSION,
        ...input.logContext,
        policy: {
          version: 1,
          checks: checkLevels,
          glossaryTerms: plan.glossaryTerms,
          acceptedWordsByLocale: Object.fromEntries(
            accepted.map(([locale, { words }]) => [locale, words]),
          ),
          caseSensitiveWordsByLocale: Object.fromEntries(
            accepted
              .filter(([, { caseSensitiveWords }]) => caseSensitiveWords.length > 0)
              .map(([locale, { caseSensitiveWords }]) => [locale, caseSensitiveWords]),
          ),
        },
        segments: plan.segments,
      },
      { timeoutMs: QA_VALIDATE_TIMEOUT_MS },
    );
    if (isErr(response)) {
      const { code } = response.error;
      const tooMuch = code === "lambda_payload_too_large" || code === "lambda_out_of_memory";
      if (tooMuch && halvings < QA_VALIDATE_MAX_HALVINGS && plan.segments.length > 1) {
        const middle = Math.ceil(plan.segments.length / 2);
        const first = await check(
          { ...plan, segments: plan.segments.slice(0, middle) },
          halvings + 1,
        );
        const second = await check(
          { ...plan, segments: plan.segments.slice(middle) },
          halvings + 1,
        );
        return [...first, ...second];
      }
      throw new QaValidateLambdaError(response.error);
    }
    const parsed = qaValidateReportSchema.safeParse(response.value);
    if (
      !parsed.success ||
      parsed.data.results.length !== plan.segments.length ||
      parsed.data.results.some((result, index) => result.id !== plan.segments[index]!.id)
    ) {
      throw new QaValidateLambdaError({ code: "lambda_invalid_response" });
    }
    return parsed.data.results;
  }

  const plans = planQaValidateRequests(input);
  const reports = await mapWithConcurrency(plans, QA_VALIDATE_CONCURRENCY, (plan) =>
    check(plan, 0),
  );
  const resultById = new Map(reports.flat().map((result) => [result.id, result]));
  logger.info(
    {
      ...input.logContext,
      segmentCount: input.segments.length,
      requestCount: plans.length,
      glossaryTermCount: input.glossaryTerms.length,
      durationMs: Date.now() - startedAt,
    },
    "qa lambda page validate completed",
  );
  return input.segments.map((segment) => resultById.get(segment.id)!);
}
