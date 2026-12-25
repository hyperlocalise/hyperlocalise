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
import type { GoSvcClient } from "@/lib/go-svc/go-svc-client";
import type {
  GuidelineCheckFinding,
  GuidelineCheckResult,
} from "@/lib/go-svc/go-svc-guidelines-api";
import { isQaCheckDismissible, type QaCheckSetting } from "@/packages/qa/setting-checks/qa-policy";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-request";

export const EDITOR_GUIDELINE_CHECK_DEBOUNCE_MS = 1_500;
export const GUIDELINE_FORMAT_CHECK_PREFIX = "guideline-";
const GUIDELINE_LIMIT_CHECK_ID = "guideline-limit";

export function isGuidelineFormatCheck(check: ContentEditorFormatCheck) {
  return check.id.startsWith(GUIDELINE_FORMAT_CHECK_PREFIX);
}

/** Keeps live format checks and replaces any previous guideline rows. */
export function mergeGuidelineFormatChecks(
  checks: readonly ContentEditorFormatCheck[],
  guidelineChecks: readonly ContentEditorFormatCheck[],
): ContentEditorFormatCheck[] {
  return [...checks.filter((check) => !isGuidelineFormatCheck(check)), ...guidelineChecks];
}

function guidelineQuote(text: string, start: number, end: number) {
  if (start < 0 || end <= start || end > text.length) {
    return "";
  }
  // An empty model quote is stored as a span of the whole field. That is an
  // omission, so there is no token to highlight.
  if (start === 0 && end === text.length) {
    return "";
  }
  return text.slice(start, end);
}

export function guidelineFormatChecks(input: {
  result: Pick<GuidelineCheckResult, "findings">;
  targetText: string;
  targetLocale: string;
  label: string;
  /** Project QA setting. Warning stays a warning; error needs confirmation to save. */
  severity?: "error" | "warning";
}): ContentEditorFormatCheck[] {
  const status = input.severity === "error" ? "fail" : "warn";
  return input.result.findings.flatMap((finding, index) =>
    guidelineFormatCheck(finding, index, input.targetText, input.targetLocale, input.label, status),
  );
}

function guidelineFormatCheck(
  finding: GuidelineCheckFinding,
  index: number,
  targetText: string,
  targetLocale: string,
  label: string,
  status: "fail" | "warn",
): ContentEditorFormatCheck[] {
  if (finding.field !== "target") {
    return [];
  }
  const message = finding.message.trim();
  if (!message) {
    return [];
  }
  const quote = guidelineQuote(targetText, finding.start, finding.end);
  const suggestion = finding.suggestion?.trim() ?? "";
  const relatedTokens = quote ? [quote, ...(suggestion ? [suggestion] : [])] : undefined;
  return [
    {
      id: `${GUIDELINE_FORMAT_CHECK_PREFIX}${index}`,
      label,
      status,
      category: "qa",
      message: suggestion ? `${message} Suggestion: ${suggestion}` : message,
      appliesToText: targetText,
      appliesToLocale: targetLocale,
      ...(relatedTokens ? { relatedTokens } : {}),
      ...(finding.passageId ? { passageId: finding.passageId } : {}),
      ...(finding.reasoningAvailable ? { reasoningAvailable: true } : {}),
    },
  ];
}

/** Classifier rows that have not been explained yet. */
export function guidelineCheckNeedsExplain(check: ContentEditorFormatCheck) {
  return (
    isGuidelineFormatCheck(check) && Boolean(check.reasoningAvailable) && Boolean(check.passageId)
  );
}

/** Replaces one guideline row with Luna findings. Empty replacements keep the original row. */
export function replaceGuidelineFormatCheck(
  checks: readonly ContentEditorFormatCheck[],
  checkId: string,
  replacements: readonly ContentEditorFormatCheck[],
): ContentEditorFormatCheck[] {
  if (replacements.length === 0) {
    return [...checks];
  }
  const index = checks.findIndex((check) => check.id === checkId);
  if (index < 0) {
    return [...checks, ...replacements];
  }
  return [...checks.slice(0, index), ...replacements, ...checks.slice(index + 1)];
}

/**
 * Save-blocking checks. A stored guideline error blocks only when the current
 * policy still says error and the finding was reported for this text and locale.
 */
export function qaSaveBlockingChecks(
  checks: readonly ContentEditorFormatCheck[],
  reportedChecks: readonly ContentEditorFormatCheck[] = [],
  scope: { text: string; locale: string; guideline: QaCheckSetting },
): ContentEditorFormatCheck[] {
  const guidelineBlocks = scope.guideline.enabled && scope.guideline.severity === "error";
  const guidelineMustFix = guidelineBlocks && !isQaCheckDismissible(scope.guideline);
  const reportedGuidelineFailures = guidelineBlocks
    ? reportedChecks.filter(
        (check) =>
          isGuidelineFormatCheck(check) &&
          check.status === "fail" &&
          check.appliesToText === scope.text &&
          check.appliesToLocale === scope.locale,
      )
    : [];
  return [
    ...checks,
    ...reportedGuidelineFailures.map((check) =>
      guidelineMustFix ? { ...check, mustFix: true } : check,
    ),
  ].filter((check) => check.status === "fail");
}

export function guidelineLimitFormatCheck(
  label: string,
  message: string,
): ContentEditorFormatCheck {
  return {
    id: GUIDELINE_LIMIT_CHECK_ID,
    label,
    status: "warn",
    category: "qa",
    message,
  };
}

function isAbortError(error: unknown) {
  return (
    (error instanceof DOMException && error.name === "AbortError") ||
    (error instanceof Error && error.name === "AbortError")
  );
}

export async function fetchEditorGuidelineChecks(
  input: {
    organizationSlug: string;
    projectId: string;
    sourceLocale: string;
    sourceText: string;
    targetText: string;
    targetLocale: string;
    segmentId: string;
    label: string;
    limitMessage: string;
    severity?: "error" | "warning";
    signal?: AbortSignal;
  },
  client: GoSvcClient,
): Promise<ContentEditorFormatCheck[]> {
  const targetText = input.targetText;
  if (!targetText.trim()) {
    return [];
  }

  const label = input.label;
  try {
    const result = await client.guidelines.check(
      input.organizationSlug,
      guidelineCheckBody({ ...input, targetText }),
      { signal: input.signal },
    );
    return guidelineFormatChecks({
      result,
      targetText,
      targetLocale: input.targetLocale,
      label,
      severity: input.severity,
    });
  } catch (error) {
    if (input.signal?.aborted || isAbortError(error)) {
      throw error;
    }
    if (
      error instanceof GoSvcClientError &&
      (error.status === 402 || error.code === "guideline_check_limit_reached")
    ) {
      return [guidelineLimitFormatCheck(label, input.limitMessage)];
    }
    return [];
  }
}

function guidelineCheckBody(input: {
  projectId: string;
  sourceLocale: string;
  sourceText: string;
  targetText: string;
  targetLocale: string;
  segmentId: string;
}) {
  return {
    projectId: input.projectId,
    sourceLocale: input.sourceLocale,
    targetLocale: input.targetLocale,
    checks: ["target" as const],
    segments: [
      {
        id: input.segmentId,
        source: input.sourceText,
        target: input.targetText,
      },
    ],
  };
}

export async function fetchEditorGuidelineExplain(
  input: {
    organizationSlug: string;
    projectId: string;
    sourceLocale: string;
    sourceText: string;
    targetText: string;
    targetLocale: string;
    segmentId: string;
    label: string;
    checkId: string;
    passageId?: string;
    severity?: "error" | "warning";
    signal?: AbortSignal;
  },
  client: GoSvcClient,
): Promise<ContentEditorFormatCheck[]> {
  const targetText = input.targetText;
  if (!targetText.trim()) {
    return [];
  }

  try {
    const result = await client.guidelines.explain(
      input.organizationSlug,
      {
        ...guidelineCheckBody(input),
        ...(input.passageId ? { passageIds: [input.passageId] } : {}),
      },
      { signal: input.signal },
    );
    return guidelineFormatChecks({
      result,
      targetText,
      targetLocale: input.targetLocale,
      label: input.label,
      severity: input.severity,
    }).map((check, index) => {
      const passageText = result.passages
        .find((passage) => passage.id === check.passageId)
        ?.text.trim();
      return {
        ...check,
        id: index === 0 ? input.checkId : `${input.checkId}-${index}`,
        ...(passageText ? { passageText } : {}),
      };
    });
  } catch (error) {
    if (input.signal?.aborted || isAbortError(error)) {
      throw error;
    }
    if (
      error instanceof GoSvcClientError &&
      (error.status === 402 || error.code === "ai_credit_exhausted")
    ) {
      throw error;
    }
    return [];
  }
}
