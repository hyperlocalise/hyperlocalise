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
import { resolveHyperlocaliseAgentLanguageModel } from "@/lib/providers/organization-language-model";
import { and, asc, eq, gt, inArray, lt, ne, or, sql } from "drizzle-orm";

import { readAiDisabledBy } from "@/lib/ai/ai-policy";
import { env } from "@/lib/env";
import { trackAiCallTokenUsage } from "@/lib/billing/agent-runtime-usage";
import { AI_CREDIT_EXHAUSTED_CODE, ensureAiFeaturesAllowed } from "@/lib/billing/ai-features";
import { db, schema, type DatabaseTransaction } from "@/lib/database/client";
import { effectivePlaceholderPatternsSql } from "@/lib/projects/files/effective-placeholder-patterns";
import type {
  TranslationQaScanProgress,
  TranslationQaSummary,
} from "@/lib/database/schema/translation-qa";
import type { MessageFormat } from "@/lib/i18n/message-format";
import { createLogger, serializeErrorForLog } from "@/lib/log";
import { hyperlocaliseManagedGatewayModelId } from "@/lib/providers/language-model";
import { loadProjectGlossaryTerms } from "@/lib/providers/provider-job-qa/load-glossary-terms";
import type { TranslationQaScanQueue } from "@/lib/workflow/types";

import { allowedStrayText } from "./allowed-stray-text";
import { emptyTranslationQaSummary } from "./qa-report-store";
import type {
  TranslationQaRunTrigger,
  TranslationQaRunSource,
  TranslationQaScanScope,
} from "./types";
import {
  translationQaCheckTypes,
  type TranslationQaCheckType,
} from "@/packages/qa/setting-checks/qa-check";
import {
  QA_CHECK_VERSION,
  runCustomQaChecks,
  validateScanSegment,
} from "./scan-segment-validation";
import { mapWithConcurrency } from "@/lib/primitives/map-with-concurrency/map-with-concurrency";
import {
  normalizeSpellcheckLocale,
  type AcceptedSpellcheckWords,
} from "@/lib/spellcheck-dictionary/accepted-words";
import { loadAcceptedSpellcheckWords } from "@/lib/spellcheck-dictionary/project-accepted-words";
import {
  aiProofreadingFor,
  runsAiProofreading,
  applyQaPolicyForLocale,
  DEFAULT_QA_POLICY,
  qaCheckLevelForLocale,
  mayRunAiProofreading,
  qaPolicyForAnyLocale,
  resolveQaPolicy,
} from "@/packages/qa/setting-checks/qa-policy";
import { notifyQaScanFailed } from "./qa-scan-notifications";
import { loadQeVisualContext, type QeLoadVisualContext } from "./quality-visual-context";
import {
  resolveWorkspaceQaValidateLambdaFlag,
  resolveWorkspaceQeVisualContextFlag,
} from "@/lib/flags/workspace-flags";
import { qaSeverityForMqm } from "@/packages/qa/setting-checks/mqm";
import { countSourceWords } from "@/packages/qa/setting-checks/qa-scoring";
import { effectiveEstimationThreshold } from "@/packages/qa/setting-checks/quality-domains";
import { repeatsGrammar, type GrammarGenerate } from "./grammar-check";
import { checkGrammarPage } from "./grammar-page";
import type { QeDecide, QeVisualContext } from "./quality-decision";
import {
  estimateQualityClassifyThenExplain,
  qeEstimateNeedsErrors,
} from "./quality-estimate-pipeline";
import {
  isEstimableSegment,
  QE_SEGMENTS_PER_STEP,
  QUALITY_ESTIMATOR_VERSION,
  qualityEstimateFindingMessage,
  type QeEstimate,
  qualityGenerator,
  type QeGenerate,
} from "./quality-estimation";
import {
  GUIDELINE_BATCHES_PER_STEP,
  planScanGuidelineBatches,
  runScanGuidelineChecks,
  type ScanGuidelineBatch,
  type ScanGuidelineSegment,
} from "./scan-guideline-check";
import type { QaPageSegment, QaSegmentResult } from "./qa-validate-report";
import { findUneditedMatchesInPage } from "./unedited-match-page";
import { validateQaPageInLambda } from "./validate-page-in-lambda";
import {
  QaCliUnavailableError,
  qaScanSandboxName,
  releaseQaScanSandbox,
  validateQaPageInSandbox,
} from "./validate-page-in-sandbox";
import {
  driveTranslationQaScan,
  type TranslationQaEstimatePageResult,
  type TranslationQaScanOutcome,
  type TranslationQaScanPageResult,
  type TranslationQaScanSteps,
} from "./qa-scan-driver";
import {
  carryTranslationQaReviewWork,
  notifyTranslationQaScanPublished,
  publishTranslationQaRun,
  scoreTranslationQaRunForPublish,
  summarizeTranslationQaEstimates,
} from "./qa-scan-finalize";
import {
  commitTranslationQaScanStep,
  initialTranslationQaScanProgress,
  loadTranslationQaScanRun,
  markTranslationQaScanIncomplete,
  withUncheckedKeys,
} from "./qa-scan-progress";
import {
  loadNativeQaProject,
  loadQaScoringPolicy,
  scopedKeyFilter,
  scopedLocales,
  touchTranslationQaRun,
} from "./qa-scan-shared";

export type {
  TranslationQaEstimatePageResult,
  TranslationQaScanPageResult,
} from "./qa-scan-driver";

const logger = createLogger("translation-qa-scan");
/** Most keys one page checks. Pages hold fewer when a project has many target languages. */
export const KEY_PAGE_SIZE = 250;
/** Fewest keys one page checks, however many languages the project has. */
const MIN_KEYS_PER_PAGE = 10;
/**
 * Segments (keys × languages) one page aims to check, so a page fits in one step's time
 * whatever the language count. 250 keys × 8 languages is one full page.
 */
export const QA_SEGMENTS_PER_PAGE = 2_000;
const FINDING_INSERT_CHUNK = 100;
/** Concurrent go-svc calls when a page is checked one segment at a time. */
const IN_PROCESS_CHECK_CONCURRENCY = 8;
/**
 * A page checked one segment at a time publishes without the segments that still fail, up to
 * this share of the page. Beyond that go-svc is likely down, so the step fails and retries
 * instead of publishing a hollow result.
 */
const MAX_UNCHECKED_SEGMENT_SHARE = 0.1;
const MIN_UNCHECKED_SEGMENT_ALLOWANCE = 5;
/**
 * No progress for this long means the workflow died. Steps advance the heartbeat at every
 * commit and between guideline batches; the recovery sweep then resumes or fails the run.
 */
export const STALE_RUNNING_SCAN_MS = 20 * 60 * 1000;
/** Attempts per step when a scan runs inline, outside a durable workflow. */
const INLINE_STEP_ATTEMPTS = 3;

type QaScanKeyRow = {
  translationKeyId: string;
  key: string;
  sourceText: string;
  maxLength: number | null;
  pluralCategory: string | null;
  sourcePath: string | null;
  messageFormat: MessageFormat | null;
  placeholderPatterns: string[] | null;
};

export type TranslationQaScanResult =
  | { ok: true; runId: string; leaseId: string }
  | { ok: false; code: "project_not_native" | "scan_in_progress" | "project_not_found" };

/** Keys per page for a project checking this many languages. */
export function keysPerScanPage(localeCount: number) {
  const perLocale = Math.floor(QA_SEGMENTS_PER_PAGE / Math.max(localeCount, 1));
  return Math.min(KEY_PAGE_SIZE, Math.max(MIN_KEYS_PER_PAGE, perLocale));
}

export async function startTranslationQaScan(input: {
  organizationId: string;
  projectId: string;
  trigger: TranslationQaRunTrigger;
  /** Defaults to the trigger: scheduled, or manual. */
  source?: TranslationQaRunSource;
  sourceRef?: string | null;
  createdByUserId?: string | null;
  queue: TranslationQaScanQueue;
}): Promise<TranslationQaScanResult> {
  const project = await loadNativeQaProject(input);
  if (!project.ok) {
    logger.warn(
      { projectId: input.projectId, trigger: input.trigger, code: project.code },
      "translation qa scan not started",
    );
    return project;
  }

  const run = await claimTranslationQaRun(input);
  if (!run.ok) {
    logger.warn(
      { projectId: input.projectId, trigger: input.trigger, code: run.code },
      "translation qa scan not started",
    );
    return run;
  }

  logger.info(
    { runId: run.runId, projectId: input.projectId, trigger: input.trigger },
    "translation qa scan claimed",
  );

  try {
    await input.queue.enqueue({
      runId: run.runId,
      organizationId: input.organizationId,
      projectId: input.projectId,
      leaseId: run.leaseId,
    });
    logger.info(
      { runId: run.runId, projectId: input.projectId, trigger: input.trigger },
      "translation qa scan queued",
    );
    return run;
  } catch (error) {
    await failTranslationQaRun({
      runId: run.runId,
      errorCode: "qa_scan_enqueue_failed",
      errorMessage: error instanceof Error ? error.message : "qa scan could not be queued",
    });
    logger.error(
      {
        runId: run.runId,
        projectId: input.projectId,
        err: serializeErrorForLog(error),
      },
      "translation qa scan could not be queued",
    );
    throw error;
  }
}

/**
 * Runs a scan inline and waits for it. Used where the caller needs the result at once (a visual
 * workflow checking its own work). If a step keeps failing the scan pauses, this throws, and the
 * recovery sweep finishes the run later.
 */
export async function runProjectTranslationQaScan(input: {
  organizationId: string;
  projectId: string;
  trigger: TranslationQaRunTrigger;
  /** Defaults to the trigger: scheduled, or manual. */
  source?: TranslationQaRunSource;
  sourceRef?: string | null;
  createdByUserId?: string | null;
  /** Checks only part of the project; the whole project when unset. */
  scope?: TranslationQaScanScope;
}): Promise<TranslationQaScanResult> {
  const project = await loadNativeQaProject(input);
  if (!project.ok) {
    return project;
  }

  const run = await claimTranslationQaRun(input);
  if (!run.ok) {
    return run;
  }

  await executeTranslationQaScan({
    runId: run.runId,
    organizationId: input.organizationId,
    projectId: input.projectId,
    leaseId: run.leaseId,
  });
  return run;
}

async function retrying<T>(step: (attempt: number) => Promise<T>): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= INLINE_STEP_ATTEMPTS; attempt += 1) {
    try {
      return await step(attempt);
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError;
}

/** The scan's steps as direct calls, each retried, for scans that run outside a workflow. */
function inlineTranslationQaScanSteps(input: {
  runId: string;
  organizationId: string;
  projectId: string;
  leaseId?: string | null;
}): TranslationQaScanSteps {
  return {
    loadProgress: () =>
      retrying(
        async () => (await loadTranslationQaScanRun(input.runId, input.leaseId))?.progress ?? null,
      ),
    scanPage: (cursor) =>
      retrying((attempt) => scanTranslationQaPage({ ...input, ...cursor, attempt })),
    estimatePage: (cursor) =>
      retrying(() =>
        estimateTranslationQaQualityPage({
          ...input,
          afterTranslationId: cursor.afterTranslationId,
        }),
      ),
    markIncomplete: (update) =>
      retrying(async () => {
        await markTranslationQaScanIncomplete({
          runId: input.runId,
          leaseId: input.leaseId,
          ...update,
        });
      }),
    carry: () => retrying(() => carryTranslationQaReviewWork(input)),
    score: () => retrying(() => scoreTranslationQaRunForPublish(input)),
    summarizeEstimates: () => retrying(() => summarizeTranslationQaEstimates(input)),
    publish: () => retrying(() => publishTranslationQaRun(input)),
    notify: () => notifyTranslationQaScanPublished(input),
  };
}

export async function executeTranslationQaScan(input: {
  runId: string;
  organizationId: string;
  projectId: string;
  leaseId?: string | null;
}): Promise<TranslationQaScanOutcome> {
  logger.info(
    { runId: input.runId, projectId: input.projectId },
    "translation qa scan execute started",
  );
  const outcome = await driveTranslationQaScan(inlineTranslationQaScanSteps(input));
  if (outcome.status === "paused") {
    logger.error(
      {
        runId: input.runId,
        projectId: input.projectId,
        phase: outcome.phase,
        error: outcome.error,
      },
      "translation qa scan paused; the recovery sweep resumes it",
    );
    throw new Error(outcome.error);
  }
  logger.info(
    { runId: input.runId, projectId: input.projectId, status: outcome.status },
    "translation qa scan execute finished",
  );
  return outcome;
}

/**
 * Finishes a scan whose checks are done: carries reviewer work, scores, summarises estimates
 * and publishes. An extra that keeps failing is flagged and the scan still publishes.
 */
export async function completeTranslationQaScan(input: {
  runId: string;
  organizationId: string;
  projectId: string;
  leaseId?: string | null;
}) {
  const steps = inlineTranslationQaScanSteps(input);
  const outcome = await driveTranslationQaScan({
    ...steps,
    loadProgress: async () => {
      const progress = await steps.loadProgress();
      return progress ? { ...progress, phase: "finalizing" } : null;
    },
  });
  if (outcome.status === "paused") {
    throw new Error(outcome.error);
  }
  return { ok: true as const, alreadyCompleted: outcome.status !== "published" };
}

function advancePastKeyPage(
  keys: readonly { translationKeyId: string }[],
  pageSize: number,
): TranslationQaScanPageResult {
  const afterKeyId = keys[keys.length - 1]?.translationKeyId ?? null;
  if (!afterKeyId || keys.length < pageSize) {
    return { done: true };
  }
  return { done: false, afterKeyId };
}

function atPageCursor(
  progress: TranslationQaScanProgress,
  cursor: { afterKeyId: string | null; guidelineBatchOffset?: number },
) {
  return (
    progress.phase === "checking" &&
    (progress.afterKeyId ?? null) === (cursor.afterKeyId ?? null) &&
    (progress.guidelineBatchOffset ?? null) === (cursor.guidelineBatchOffset ?? null)
  );
}

function pageResultFromProgress(progress: TranslationQaScanProgress): TranslationQaScanPageResult {
  if (progress.phase !== "checking") {
    return { done: true };
  }
  return {
    done: false,
    afterKeyId: progress.afterKeyId,
    ...(progress.guidelineBatchOffset != null
      ? { guidelineBatchOffset: progress.guidelineBatchOffset }
      : {}),
  };
}

type PageOutcome = {
  result: TranslationQaScanPageResult;
  /** Writes the page's findings and returns the run's new summary, in the commit transaction. */
  write?: (
    tx: DatabaseTransaction,
    summary: TranslationQaSummary,
  ) => Promise<TranslationQaSummary | undefined>;
  /** Source words of the page's keys; counted once, on the page's rule-check pass. */
  sourceWords?: number;
  /** Source words of the page's keys that have a translation, per checked locale. */
  translatedWordsByLocale?: Record<string, number>;
  uncheckedKeyIds?: string[];
};

/** Commits a page's writes together with the cursor that moves past it. */
async function commitScanPage(
  input: {
    runId: string;
    leaseId?: string | null;
    afterKeyId: string | null;
    guidelineBatchOffset?: number;
  },
  outcome: PageOutcome,
): Promise<TranslationQaScanPageResult> {
  const committed = await commitTranslationQaScanStep(
    { runId: input.runId, leaseId: input.leaseId, expect: (p) => atPageCursor(p, input) },
    async (tx, state) => {
      const summary = outcome.write ? await outcome.write(tx, state.summary) : undefined;
      const base = withUncheckedKeysAndWords(state.progress, outcome);
      const { result } = outcome;
      const progress: TranslationQaScanProgress = result.done
        ? {
            ...base,
            phase: "estimating",
            guidelineBatchOffset: undefined,
            page: base.page + 1,
            sourceWordsComplete: true,
            afterTranslationId: null,
            estimatePage: 0,
          }
        : {
            ...base,
            afterKeyId: result.afterKeyId,
            guidelineBatchOffset: result.guidelineBatchOffset,
            page: base.page + 1,
          };
      return { progress, summary, value: undefined };
    },
  );
  if (committed.kind === "stopped") return { done: true, stopped: true };
  if (committed.kind === "already_committed") return pageResultFromProgress(committed.progress);
  return outcome.result;
}

function withUncheckedKeysAndWords(
  progress: TranslationQaScanProgress & { uncheckedKeyIds?: string[]; uncheckedOverflow?: boolean },
  outcome: PageOutcome,
) {
  const next = withUncheckedKeys(progress, outcome.uncheckedKeyIds ?? []);
  const translatedWordCountByLocale = outcome.translatedWordsByLocale
    ? { ...progress.translatedWordCountByLocale }
    : progress.translatedWordCountByLocale;
  for (const [locale, words] of Object.entries(outcome.translatedWordsByLocale ?? {})) {
    translatedWordCountByLocale![locale] = (translatedWordCountByLocale![locale] ?? 0) + words;
  }
  return {
    ...next,
    sourceWordCount: (progress.sourceWordCount ?? 0) + (outcome.sourceWords ?? 0),
    ...(translatedWordCountByLocale ? { translatedWordCountByLocale } : {}),
  };
}

/** The qa-validate Lambda's name when the workspace's scans use it, or null for the sandbox. */
async function qaValidateLambdaFor(organizationId: string): Promise<string | null> {
  const functionName = env.QA_VALIDATE_LAMBDA_FUNCTION;
  if (!functionName) return null;
  return (await resolveWorkspaceQaValidateLambdaFlag({ organizationId })) ? functionName : null;
}

/**
 * Runs a page's rule checks. The first attempt uses the qa-validate Lambda or the sandbox QA CLI,
 * which check the whole page at once. If that fails, or this is a retried step, the page is checked
 * one segment at a time through go-svc, so a segment that breaks the checker costs only that
 * segment. Those come back as null: the page publishes without them, up to
 * `MAX_UNCHECKED_SEGMENT_SHARE`.
 * `fallback` says that go-svc did the checks.
 */
async function checkPageSegments(input: {
  segments: QaPageSegment[];
  inProcessSegments: Parameters<typeof validateScanSegment>[0][];
  policy: Parameters<typeof validateQaPageInSandbox>[0]["policy"];
  glossaryTerms: Parameters<typeof validateQaPageInSandbox>[0]["glossaryTerms"];
  acceptedWordsByLocale: Map<string, AcceptedSpellcheckWords>;
  attempt: number;
  logContext: { organizationId: string; runId: string; projectId: string; page?: number };
}): Promise<{ results: Array<QaSegmentResult | null>; fallback: boolean }> {
  const log = logger.child(input.logContext);
  if (input.attempt <= 1) {
    const page = {
      policy: input.policy,
      glossaryTerms: input.glossaryTerms,
      acceptedWordsByLocale: Object.fromEntries(input.acceptedWordsByLocale),
      segments: input.segments,
      logContext: input.logContext,
    };
    try {
      const functionName = await qaValidateLambdaFor(input.logContext.organizationId);
      const results = functionName
        ? await validateQaPageInLambda({ ...page, functionName })
        : await validateQaPageInSandbox({
            ...page,
            sandboxName: qaScanSandboxName(input.logContext.runId),
          });
      return { results, fallback: false };
    } catch (error) {
      if (error instanceof QaCliUnavailableError) {
        log.warn("QA CLI is not available in sandbox");
      } else {
        log.warn(
          { err: serializeErrorForLog(error), segmentCount: input.segments.length },
          "translation qa scan page validate failed; checking one segment at a time",
        );
      }
    }
  } else {
    log.info({ attempt: input.attempt }, "translation qa scan page retried one segment at a time");
  }

  const startedAt = Date.now();
  const results: Array<QaSegmentResult | null> = await mapWithConcurrency(
    input.inProcessSegments.map((segment, index) => ({ segment, index })),
    IN_PROCESS_CHECK_CONCURRENCY,
    async ({ segment, index }): Promise<QaSegmentResult | null> => {
      try {
        const { checks, skippedChecks } = await validateScanSegment(
          segment,
          input.acceptedWordsByLocale.get(normalizeSpellcheckLocale(segment.targetLocale)),
          input.policy,
        );
        return { id: String(index), checks, skippedChecks };
      } catch (error) {
        log.warn(
          { err: serializeErrorForLog(error), segmentIndex: index },
          "translation qa scan segment could not be checked",
        );
        return null;
      }
    },
  );
  const unchecked = results.filter((result) => result === null).length;
  const allowance = Math.max(
    MIN_UNCHECKED_SEGMENT_ALLOWANCE,
    Math.floor(input.inProcessSegments.length * MAX_UNCHECKED_SEGMENT_SHARE),
  );
  log.info(
    { segmentCount: results.length, unchecked, durationMs: Date.now() - startedAt },
    "translation qa scan page checked one segment at a time",
  );
  if (unchecked > allowance) {
    throw new Error("qa_segment_checks_unavailable");
  }
  return { results, fallback: true };
}

/**
 * Checks one page of a scan. Every page shares the scan's sandbox; the page that ends the
 * checking phase, or finds the run stopped, deletes it.
 */
export async function scanTranslationQaPage(
  input: Parameters<typeof scanTranslationQaPageOnce>[0],
): Promise<TranslationQaScanPageResult> {
  const result = await scanTranslationQaPageOnce(input);
  if (result.done) {
    await releaseQaScanSandbox(
      input.runId,
      logger.child({ runId: input.runId, projectId: input.projectId }),
    );
  }
  return result;
}

async function scanTranslationQaPageOnce(input: {
  runId: string;
  organizationId: string;
  projectId: string;
  afterKeyId: string | null;
  page?: number;
  /** Set while a key page still has guideline batches left. Omit to validate that page. */
  guidelineBatchOffset?: number;
  /** The workflow's lease. Undefined skips the lease and cursor checks, for direct callers. */
  leaseId?: string | null;
  /** The step's attempt. A retried page skips the sandbox and checks one segment at a time. */
  attempt?: number;
}): Promise<TranslationQaScanPageResult> {
  const pageStartedAt = Date.now();
  const checkingGuidelines = input.guidelineBatchOffset != null;
  const guidelineBatchOffset = input.guidelineBatchOffset ?? 0;
  const pageLog = logger.child({
    runId: input.runId,
    projectId: input.projectId,
    page: input.page,
    hasAfterKeyId: Boolean(input.afterKeyId),
    guidelineBatchOffset: checkingGuidelines ? guidelineBatchOffset : undefined,
  });
  const run = await loadTranslationQaScanRun(input.runId, input.leaseId);
  if (!run) {
    pageLog.info("translation qa scan page skipped; run is not running");
    return { done: true, stopped: true };
  }
  if (input.leaseId !== undefined && !atPageCursor(run.progress, input)) {
    pageLog.info("translation qa scan page already committed");
    return pageResultFromProgress(run.progress);
  }

  const project = await loadNativeQaProject(input);
  if (!project.ok) {
    pageLog.error({ code: project.code }, "translation qa scan page aborted");
    await failTranslationQaRun({
      runId: input.runId,
      errorCode: project.code,
      errorMessage: "The project is gone or no longer native.",
    });
    return { done: true, stopped: true };
  }

  const scope = run.summary.scope;
  const locales = scopedLocales(project.targetLocales, scope);
  const pageSize = keysPerScanPage(locales.length);
  const keys: QaScanKeyRow[] = await db
    .select({
      translationKeyId: schema.projectTranslationKeys.id,
      key: schema.projectTranslationKeys.key,
      sourceText: schema.projectTranslationKeys.sourceText,
      maxLength: schema.projectTranslationKeys.maxLength,
      pluralCategory: schema.projectTranslationKeys.pluralCategory,
      sourcePath: schema.repositorySourceFiles.sourcePath,
      messageFormat: schema.repositorySourceFiles.messageFormat,
      placeholderPatterns: effectivePlaceholderPatternsSql(
        schema.repositorySourceFiles.placeholderPatterns,
        schema.projectTranslationKeys.projectId,
      ),
    })
    .from(schema.projectTranslationKeys)
    .leftJoin(
      schema.repositorySourceFiles,
      eq(schema.projectTranslationKeys.repositorySourceFileId, schema.repositorySourceFiles.id),
    )
    .where(
      and(
        eq(schema.projectTranslationKeys.organizationId, input.organizationId),
        eq(schema.projectTranslationKeys.projectId, input.projectId),
        eq(schema.projectTranslationKeys.isHidden, false),
        scopedKeyFilter(scope),
        input.afterKeyId ? gt(schema.projectTranslationKeys.id, input.afterKeyId) : undefined,
      ),
    )
    .orderBy(asc(schema.projectTranslationKeys.id))
    .limit(pageSize);

  if (keys.length === 0) {
    pageLog.info({ keyCount: 0, localeCount: locales.length }, "translation qa scan page empty");
    return commitScanPage(input, { result: { done: true } });
  }

  if (checkingGuidelines && run.summary.guidelineCheckHaltCode) {
    return commitScanPage(input, { result: advancePastKeyPage(keys, pageSize) });
  }

  pageLog.info(
    {
      keyCount: keys.length,
      localeCount: locales.length,
      pageSize,
      guidelineBatchOffset: checkingGuidelines ? guidelineBatchOffset : undefined,
    },
    "translation qa scan page loaded",
  );

  const keyIds = keys.map((row) => row.translationKeyId);
  const translations =
    locales.length === 0
      ? []
      : await db
          .select({
            id: schema.projectTranslations.id,
            translationKeyId: schema.projectTranslations.translationKeyId,
            targetLocale: schema.projectTranslations.targetLocale,
            text: schema.projectTranslations.text,
            origin: schema.projectTranslations.origin,
          })
          .from(schema.projectTranslations)
          .where(
            and(
              eq(schema.projectTranslations.organizationId, input.organizationId),
              eq(schema.projectTranslations.projectId, input.projectId),
              inArray(schema.projectTranslations.translationKeyId, keyIds),
              inArray(schema.projectTranslations.targetLocale, locales),
            ),
          );

  const translationByKeyLocale = new Map(
    translations.map((row) => [`${row.translationKeyId}\0${row.targetLocale}`, row]),
  );

  const projectPolicy = resolveQaPolicy(run.checkPolicy ?? DEFAULT_QA_POLICY);
  // One pass covers every locale, so it runs a check any locale has on; each finding then
  // takes its own locale's level, or is dropped where that locale turns the check off.
  const policy = qaPolicyForAnyLocale(projectPolicy);

  async function insertFindings(
    tx: DatabaseTransaction,
    pending: Array<typeof schema.translationQaFindings.$inferInsert>,
  ) {
    const rows = applyQaPolicyForLocale(pending, projectPolicy, (row) => row.targetLocale);
    for (let index = 0; index < rows.length; index += FINDING_INSERT_CHUNK) {
      await tx
        .insert(schema.translationQaFindings)
        .values(rows.slice(index, index + FINDING_INSERT_CHUNK));
    }
  }

  const requests = keys.flatMap((key) => locales.map((targetLocale) => ({ key, targetLocale })));
  const segmentByKeyLocale = new Map<string, ScanGuidelineSegment>();
  for (const { key, targetLocale } of requests) {
    const translation = translationByKeyLocale.get(`${key.translationKeyId}\0${targetLocale}`);
    segmentByKeyLocale.set(`${key.translationKeyId}\0${targetLocale}`, {
      translationKeyId: key.translationKeyId,
      key: key.key,
      sourceText: key.sourceText,
      targetText: translation?.text ?? "",
      targetLocale,
      translationId: translation?.id ?? null,
      sourcePath: key.sourcePath,
    });
  }
  const guidelineSegments = [...segmentByKeyLocale.values()];

  if (!checkingGuidelines) {
    const glossaryTerms = await loadProjectGlossaryTerms({
      organizationId: input.organizationId,
      projectId: input.projectId,
      sourceLocale: project.sourceLocale,
      targetLocales: project.targetLocales,
    });
    const acceptedWordsByLocale = await loadAcceptedSpellcheckWords(input, locales);
    const segments = requests.map(({ key, targetLocale }, index) => {
      const translation = translationByKeyLocale.get(`${key.translationKeyId}\0${targetLocale}`);
      return {
        id: String(index),
        sourceText: key.sourceText,
        targetText: translation?.text ?? "",
        sourcePath: key.sourcePath ?? "",
        maxLength: key.maxLength ?? 0,
        targetLocale,
        ...(key.messageFormat ? { messageFormat: key.messageFormat } : {}),
        ...(key.placeholderPatterns?.length
          ? { placeholderPatterns: key.placeholderPatterns }
          : {}),
      };
    });
    const { results, fallback } = await checkPageSegments({
      segments,
      inProcessSegments: segments.map((segment, index) => ({
        ...segment,
        glossaryTerms,
        messageFormat: requests[index]?.key.messageFormat ?? null,
        placeholderPatterns: requests[index]?.key.placeholderPatterns ?? null,
      })),
      policy,
      glossaryTerms,
      acceptedWordsByLocale,
      attempt: input.attempt ?? 1,
      logContext: {
        organizationId: input.organizationId,
        runId: input.runId,
        projectId: input.projectId,
        page: input.page,
      },
    });

    // Each rule runs whatever the locale's level: `insertFindings` drops what a locale turns off.
    const customResults = policy.custom_check.enabled
      ? await runCustomQaChecks(projectPolicy.custom_check.rules ?? [], segments)
      : [];
    const uneditedMatches = policy.unedited_match.enabled
      ? await findUneditedMatchesInPage({
          projectId: input.projectId,
          sourceLocale: project.sourceLocale,
          segments: requests.map(({ key, targetLocale }) => {
            const translation = translationByKeyLocale.get(
              `${key.translationKeyId}\0${targetLocale}`,
            );
            return {
              sourceText: key.sourceText,
              targetText: translation?.text ?? "",
              targetLocale,
              origin: translation?.origin ?? null,
              pluralCategory: key.pluralCategory,
            };
          }),
        })
      : [];

    const pendingFindings: Array<typeof schema.translationQaFindings.$inferInsert> = [];
    const skippedChecksByLocale: Record<string, string[]> = {};
    const uncheckedKeyIds = new Set<string>();
    let uncheckedSegmentCount = 0;
    const isAllowedStrayText = allowedStrayText(input);
    for (const [index, { key, targetLocale }] of requests.entries()) {
      const translation = translationByKeyLocale.get(`${key.translationKeyId}\0${targetLocale}`);
      const targetText = translation?.text ?? "";
      const result = results[index];
      if (result === null) {
        uncheckedKeyIds.add(key.translationKeyId);
        uncheckedSegmentCount += 1;
        continue;
      }
      const { checks, skippedChecks = [] } = result ?? { checks: [], skippedChecks: [] };
      if (skippedChecks.length) skippedChecksByLocale[targetLocale] = skippedChecks;
      const uneditedMatch = uneditedMatches[index];
      const ownChecks = uneditedMatch
        ? [
            {
              checkType: "unedited_match",
              severity: policy.unedited_match.severity,
              category: "qa",
              message: uneditedMatch,
              relatedTokens: [],
            },
          ]
        : [];
      for (const check of [...checks, ...(customResults[index] ?? []), ...ownChecks]) {
        if (!translationQaCheckTypes.includes(check.checkType as TranslationQaCheckType)) {
          throw new Error("QA CLI returned an unknown check type");
        }
        if (
          check.checkType === "stray_text" &&
          (await isAllowedStrayText({ targetLocale, sourceText: key.sourceText, targetText }))
        ) {
          continue;
        }
        pendingFindings.push({
          runId: input.runId,
          organizationId: input.organizationId,
          projectId: input.projectId,
          translationKeyId: key.translationKeyId,
          translationId: translation?.id ?? null,
          sourcePath: key.sourcePath,
          key: key.key,
          targetLocale,
          checkType: check.checkType as TranslationQaCheckType,
          severity: check.severity,
          category: check.category,
          message: check.message,
          relatedTokens: check.relatedTokens,
          sourceText: key.sourceText,
          targetText,
          ruleVersion: QA_CHECK_VERSION,
        });
      }
    }
    const sourceWords = keys.reduce(
      (total, key) => total + countSourceWords(key.sourceText, project.sourceLocale || "und"),
      0,
    );
    // The score covers translated segments only, so count each locale's translated words too.
    const translatedWordsByLocale: Record<string, number> = {};
    for (const { key, targetLocale } of requests) {
      const translation = translationByKeyLocale.get(`${key.translationKeyId}\0${targetLocale}`);
      translatedWordsByLocale[targetLocale] ??= 0;
      if (!translation?.text.trim()) continue;
      translatedWordsByLocale[targetLocale] += countSourceWords(
        key.sourceText,
        project.sourceLocale || "und",
      );
    }
    const planned = planScanGuidelineBatches(guidelineSegments);
    const guidelineWorkRemains =
      policy.guideline.enabled &&
      !run.summary.guidelineCheckHaltCode &&
      (planned.batches.length > 0 || planned.skippedOversized);
    const result: TranslationQaScanPageResult = guidelineWorkRemains
      ? { done: false, afterKeyId: input.afterKeyId, guidelineBatchOffset: 0 }
      : advancePastKeyPage(keys, pageSize);
    const committed = await commitScanPage(input, {
      result,
      sourceWords,
      translatedWordsByLocale,
      uncheckedKeyIds: [...uncheckedKeyIds],
      write: async (tx, summary) => {
        await tx
          .delete(schema.translationQaFindings)
          .where(
            and(
              eq(schema.translationQaFindings.runId, input.runId),
              inArray(schema.translationQaFindings.translationKeyId, keyIds),
              summary.guidelineCheckHaltCode
                ? ne(schema.translationQaFindings.checkType, "guideline")
                : undefined,
            ),
          );
        await insertFindings(tx, pendingFindings);
        return {
          ...summary,
          skippedChecksByLocale: { ...summary.skippedChecksByLocale, ...skippedChecksByLocale },
          ...(uncheckedSegmentCount > 0
            ? {
                uncheckedSegmentCount: (summary.uncheckedSegmentCount ?? 0) + uncheckedSegmentCount,
              }
            : {}),
          ...(fallback && segments.length > 0
            ? { fallbackSegmentCount: (summary.fallbackSegmentCount ?? 0) + segments.length }
            : {}),
        };
      },
    });
    pageLog.info(
      {
        keyCount: keys.length,
        localeCount: locales.length,
        segmentCount: segments.length,
        findingCount: pendingFindings.length,
        uncheckedSegmentCount,
        skippedLocaleCount: Object.keys(skippedChecksByLocale).length,
        guidelineWorkRemains,
        durationMs: Date.now() - pageStartedAt,
      },
      "translation qa scan page validated",
    );
    return committed;
  }

  const planned = planScanGuidelineBatches(guidelineSegments);
  const slice = planned.batches.slice(
    guidelineBatchOffset,
    guidelineBatchOffset + GUIDELINE_BATCHES_PER_STEP,
  );
  const guidelineResult = await runScanGuidelineChecks({
    organizationId: input.organizationId,
    projectId: input.projectId,
    sourceLocale: project.sourceLocale,
    segments: guidelineSegments,
    policy,
    alreadyHalted: Boolean(run.summary.guidelineCheckHaltCode),
    batchOffset: guidelineBatchOffset,
    maxBatches: GUIDELINE_BATCHES_PER_STEP,
    onBatchComplete: () => touchTranslationQaRun(input.runId),
  });
  const pendingFindings: Array<typeof schema.translationQaFindings.$inferInsert> = [];
  for (const row of guidelineResult.findings) {
    pendingFindings.push({
      runId: input.runId,
      organizationId: input.organizationId,
      projectId: input.projectId,
      translationKeyId: row.segment.translationKeyId,
      translationId: row.segment.translationId,
      sourcePath: row.segment.sourcePath,
      key: row.segment.key,
      targetLocale: row.segment.targetLocale,
      checkType: "guideline",
      severity: row.check.severity,
      category: row.check.category,
      message: row.check.message,
      relatedTokens: row.check.relatedTokens,
      passageId: row.check.passageId ?? null,
      reasoningAvailable: row.check.reasoningAvailable === true,
      sourceText: row.segment.sourceText,
      targetText: row.segment.targetText,
      ruleVersion: QA_CHECK_VERSION,
    });
  }
  const result: TranslationQaScanPageResult =
    guidelineResult.nextBatchOffset != null
      ? {
          done: false,
          afterKeyId: input.afterKeyId,
          guidelineBatchOffset: guidelineResult.nextBatchOffset,
        }
      : advancePastKeyPage(keys, pageSize);
  const committed = await commitScanPage(input, {
    result,
    write: async (tx, summary) => {
      await deleteGuidelineFindingsForBatches(tx, input.runId, slice);
      await insertFindings(tx, pendingFindings);
      return {
        ...summary,
        ...(!guidelineResult.ok && guidelineResult.haltCode && !summary.guidelineCheckHaltCode
          ? { guidelineCheckHaltCode: guidelineResult.haltCode }
          : {}),
        ...(guidelineResult.incomplete ? { guidelineChecksIncomplete: true } : {}),
        ...(guidelineResult.knowledgeSkipped ? { guidelineKnowledgeSkipped: true } : {}),
      };
    },
  });
  pageLog.info(
    {
      keyCount: keys.length,
      localeCount: locales.length,
      guidelineFindingCount: guidelineResult.findings.length,
      guidelineHaltCode: guidelineResult.haltCode,
      guidelineIncomplete: guidelineResult.incomplete,
      guidelineKnowledgeSkipped: guidelineResult.knowledgeSkipped,
      nextBatchOffset: guidelineResult.nextBatchOffset,
      durationMs: Date.now() - pageStartedAt,
    },
    "translation qa scan guideline slice completed",
  );
  return committed;
}

async function deleteGuidelineFindingsForBatches(
  tx: DatabaseTransaction,
  runId: string,
  batches: readonly ScanGuidelineBatch[],
) {
  for (const batch of batches) {
    const keyIds = [...new Set(batch.segments.map((segment) => segment.translationKeyId))];
    if (keyIds.length === 0) {
      continue;
    }
    await tx
      .delete(schema.translationQaFindings)
      .where(
        and(
          eq(schema.translationQaFindings.runId, runId),
          eq(schema.translationQaFindings.checkType, "guideline"),
          eq(schema.translationQaFindings.targetLocale, batch.targetLocale),
          inArray(schema.translationQaFindings.translationKeyId, keyIds),
        ),
      );
  }
}

function atEstimateCursor(
  progress: TranslationQaScanProgress,
  cursor: { afterTranslationId: string | null },
) {
  return (
    progress.phase === "estimating" &&
    (progress.afterTranslationId ?? null) === (cursor.afterTranslationId ?? null)
  );
}

function estimateResultFromProgress(
  progress: TranslationQaScanProgress,
): TranslationQaEstimatePageResult {
  return progress.phase === "estimating" && progress.afterTranslationId
    ? { done: false, afterTranslationId: progress.afterTranslationId }
    : { done: true };
}

/** Commits an estimate page's writes together with the cursor that moves past it. */
async function commitEstimatePage(
  input: { runId: string; leaseId?: string | null; afterTranslationId: string | null },
  result: TranslationQaEstimatePageResult,
  write?: (
    tx: DatabaseTransaction,
    summary: TranslationQaSummary,
  ) => Promise<TranslationQaSummary | undefined>,
): Promise<TranslationQaEstimatePageResult> {
  const committed = await commitTranslationQaScanStep(
    { runId: input.runId, leaseId: input.leaseId, expect: (p) => atEstimateCursor(p, input) },
    async (tx, state) => {
      const summary = write ? await write(tx, state.summary) : undefined;
      const progress: TranslationQaScanProgress = result.done
        ? { ...state.progress, phase: "finalizing", estimatePage: state.progress.estimatePage + 1 }
        : {
            ...state.progress,
            afterTranslationId: result.afterTranslationId,
            estimatePage: state.progress.estimatePage + 1,
          };
      return { progress, summary, value: undefined };
    },
  );
  if (committed.kind === "stopped") return { done: true, stopped: true };
  if (committed.kind === "already_committed") return estimateResultFromProgress(committed.progress);
  return result;
}

/**
 * Spelling that AI read for a language was not skipped, once every string has its answer: the scan
 * then says so, and closes the older spelling findings that it no longer has.
 */
function withoutSkippedSpelling(
  summary: TranslationQaSummary,
  locales: readonly string[],
): TranslationQaSummary {
  if (summary.grammarIncomplete || locales.length === 0) return summary;
  return {
    ...summary,
    skippedChecksByLocale: Object.fromEntries(
      Object.entries(summary.skippedChecksByLocale ?? {}).flatMap(([locale, checks]) => {
        const left = locales.includes(locale)
          ? checks.filter((check) => check !== "spelling")
          : checks;
        return left.length > 0 ? [[locale, left]] : [];
      }),
    ),
  };
}

/**
 * Runs the checks that send translations to a language model on the next page of translated
 * segments: `grammar` (see `checkGrammarPage`) and `quality_estimate`, where the run's policy
 * enables them. Runs after every key page is validated. A segment whose source, translation,
 * domain and estimator version are unchanged reuses its stored estimate instead of calling the
 * model, unless a raised threshold now needs its errors. Segments below the threshold become
 * findings, replacing any this run already wrote for them, so a retried step does not duplicate
 * them.
 */
export async function estimateTranslationQaQualityPage(input: {
  runId: string;
  organizationId: string;
  projectId: string;
  afterTranslationId: string | null;
  /** The workflow's lease. Undefined skips the lease and cursor checks, for direct callers. */
  leaseId?: string | null;
  /** Tests replace the model calls and the visual context. */
  generate?: QeGenerate;
  generateGrammar?: GrammarGenerate;
  decide?: QeDecide;
  visualContextEnabled?: (input: { organizationId: string }) => Promise<boolean>;
  loadVisualContext?: QeLoadVisualContext;
}): Promise<TranslationQaEstimatePageResult> {
  const run = await loadTranslationQaScanRun(input.runId, input.leaseId);
  if (!run) return { done: true, stopped: true };
  if (input.leaseId !== undefined && !atEstimateCursor(run.progress, input)) {
    return estimateResultFromProgress(run.progress);
  }
  const projectPolicy = resolveQaPolicy(run.checkPolicy ?? DEFAULT_QA_POLICY);
  const enabledAnywhere = qaPolicyForAnyLocale(projectPolicy);
  const proofreadsAnywhere = mayRunAiProofreading(enabledAnywhere);
  if (!enabledAnywhere.quality_estimate.enabled && !proofreadsAnywhere) {
    return commitEstimatePage(input, { done: true });
  }
  // These checks need a model, the rest of the scan does not: without AI it finishes without them.
  if (await readAiDisabledBy(input)) {
    return commitEstimatePage(input, { done: true }, async (_tx, summary) =>
      proofreadsAnywhere ? { ...summary, grammarIncomplete: true } : undefined,
    );
  }

  const project = await loadNativeQaProject(input);
  if (!project.ok) {
    await failTranslationQaRun({
      runId: input.runId,
      errorCode: project.code,
      errorMessage: "The project is gone or no longer native.",
    });
    return { done: true, stopped: true };
  }
  const scoringPolicy = await loadQaScoringPolicy(input);
  const threshold = effectiveEstimationThreshold(scoringPolicy);
  const domain = scoringPolicy.domain;
  const scope = run.summary.scope;
  const isEstimated = (locale: string) =>
    qaCheckLevelForLocale(projectPolicy.quality_estimate, locale).enabled;
  const proofreads = (locale: string) => runsAiProofreading(projectPolicy, locale);
  const locales = scopedLocales(project.targetLocales, scope).filter(
    (locale) => isEstimated(locale) || proofreads(locale),
  );
  if (locales.length === 0) return commitEstimatePage(input, { done: true });
  // The spellchecker skipped these, and AI reads their spelling instead.
  const aiSpellingLocales = locales.filter(
    (locale) => aiProofreadingFor(projectPolicy, locale).spelling,
  );

  const pageRows = await db
    .select({
      translationId: schema.projectTranslations.id,
      translationKeyId: schema.projectTranslations.translationKeyId,
      targetLocale: schema.projectTranslations.targetLocale,
      targetText: schema.projectTranslations.text,
      key: schema.projectTranslationKeys.key,
      sourceText: schema.projectTranslationKeys.sourceText,
      sourcePath: schema.repositorySourceFiles.sourcePath,
      sourceHash: sql<string>`md5(${schema.projectTranslationKeys.sourceText})`,
      targetHash: sql<string>`md5(${schema.projectTranslations.text})`,
    })
    .from(schema.projectTranslations)
    .innerJoin(
      schema.projectTranslationKeys,
      eq(schema.projectTranslations.translationKeyId, schema.projectTranslationKeys.id),
    )
    .leftJoin(
      schema.repositorySourceFiles,
      eq(schema.projectTranslationKeys.repositorySourceFileId, schema.repositorySourceFiles.id),
    )
    .where(
      and(
        eq(schema.projectTranslations.organizationId, input.organizationId),
        eq(schema.projectTranslations.projectId, input.projectId),
        eq(schema.projectTranslationKeys.isHidden, false),
        inArray(schema.projectTranslations.targetLocale, locales),
        sql`btrim(${schema.projectTranslations.text}) <> ''`,
        scopedKeyFilter(scope),
        input.afterTranslationId
          ? gt(schema.projectTranslations.id, input.afterTranslationId)
          : undefined,
      ),
    )
    .orderBy(asc(schema.projectTranslations.id))
    .limit(QE_SEGMENTS_PER_STEP);
  if (pageRows.length === 0) {
    return commitEstimatePage(input, { done: true }, async (_tx, summary) =>
      withoutSkippedSpelling(summary, aiSpellingLocales),
    );
  }

  const translationIds = pageRows.map((row) => row.translationId);
  const grammar = await checkGrammarPage({
    runId: input.runId,
    organizationId: input.organizationId,
    projectId: input.projectId,
    sourceLocale: project.sourceLocale,
    policy: projectPolicy,
    rows: pageRows.filter((row) => proofreads(row.targetLocale)),
    generate: input.generateGrammar,
  });

  const rows = pageRows.filter((row) => isEstimated(row.targetLocale));
  const stored = await db
    .select({
      translationId: schema.translationQualityEstimates.translationId,
      score: schema.translationQualityEstimates.score,
      reason: schema.translationQualityEstimates.reason,
      errors: schema.translationQualityEstimates.errors,
      sourceHash: schema.translationQualityEstimates.sourceHash,
      targetHash: schema.translationQualityEstimates.targetHash,
      domain: schema.translationQualityEstimates.domain,
      estimatorVersion: schema.translationQualityEstimates.estimatorVersion,
    })
    .from(schema.translationQualityEstimates)
    .where(inArray(schema.translationQualityEstimates.translationId, translationIds));
  const storedById = new Map(stored.map((row) => [row.translationId, row]));

  const estimates = new Map<string, QeEstimate>();
  let misses: Array<(typeof rows)[number] & { id: string }> = [];
  let incomplete = false;
  for (const row of rows) {
    const previous = storedById.get(row.translationId);
    const reusable =
      previous !== undefined &&
      previous.sourceHash === row.sourceHash &&
      previous.targetHash === row.targetHash &&
      previous.domain === domain &&
      previous.estimatorVersion === QUALITY_ESTIMATOR_VERSION;
    if (reusable) {
      // One that needs its errors is also a miss, and keeps this estimate if the model fails.
      estimates.set(row.translationId, {
        score: previous.score,
        reason: previous.reason,
        errors: previous.errors,
      });
      if (!qeEstimateNeedsErrors(previous, threshold)) continue;
    }
    if (isEstimableSegment(row)) {
      misses.push({ ...row, id: row.translationId });
    }
  }

  const cachedCount = rows.length - misses.length;

  const reviewer =
    !input.generate && misses.length
      ? await resolveHyperlocaliseAgentLanguageModel({
          organizationId: input.organizationId,
          projectId: input.projectId,
          capability: "proofreading",
        })
      : null;
  const ownModel = reviewer !== null && reviewer.source !== "gateway";
  let classifierAllowed = true;
  if (misses.length > 0) {
    const allowed = await ensureAiFeaturesAllowed({
      organizationId: input.organizationId,
      projectId: input.projectId,
      modelSource: "managed",
    });
    if (!allowed.ok) {
      classifierAllowed = false;
      const useOwnModel = ownModel && allowed.error.code === AI_CREDIT_EXHAUSTED_CODE;
      logger.warn(
        {
          runId: input.runId,
          projectId: input.projectId,
          code: allowed.error.code,
          segmentCount: misses.length,
          useOwnModel,
        },
        "translation qa scan may not use AI credit for quality estimates",
      );
      // Only the classifier spends AI credit when the workspace pays its own provider, so its
      // model scores the strings alone. Otherwise the page keeps the estimates it has.
      if (!useOwnModel) {
        misses = [];
        incomplete = true;
      }
    }
  }

  // Bound screenshots go with the classifier only where the workspace turned it on.
  const visualByKey =
    classifierAllowed &&
    misses.length > 0 &&
    (await (input.visualContextEnabled ?? resolveWorkspaceQeVisualContextFlag)({
      organizationId: input.organizationId,
    }))
      ? await (input.loadVisualContext ?? loadQeVisualContext)({
          organizationId: input.organizationId,
          projectId: input.projectId,
          translationKeyIds: [...new Set(misses.map((miss) => miss.translationKeyId))],
        })
      : new Map<string, QeVisualContext>();
  const pipeline = await estimateQualityClassifyThenExplain({
    sourceLocale: project.sourceLocale,
    domain,
    threshold,
    segments: misses.map((miss) => ({
      ...miss,
      visual: visualByKey.get(miss.translationKeyId) ?? null,
    })),
    decide: classifierAllowed ? input.decide : null,
    generate: reviewer ? qualityGenerator(reviewer.model) : input.generate,
  });
  const fresh = new Map<string, QeEstimate>();
  for (const miss of misses) {
    const estimate = pipeline.estimates.get(miss.id);
    if (!estimate) continue;
    estimates.set(miss.id, estimate);
    if (!pipeline.unexplained.has(miss.id)) fresh.set(miss.id, estimate);
  }
  if (pipeline.incomplete || pipeline.unexplained.size > 0) incomplete = true;
  if (misses.length > 0) {
    logger.info(
      {
        runId: input.runId,
        segmentCount: misses.length,
        ...pipeline.stats,
        unexplained: pipeline.unexplained.size,
      },
      "quality estimate page classified",
    );
  }

  await trackAiCallTokenUsage({
    organizationId: input.organizationId,
    source: "translation_qa_quality_estimate",
    lineItemId: "ai.check.tokens",
    tokenUsage: pipeline.generateUsage,
    modelId: reviewer?.modelId ?? hyperlocaliseManagedGatewayModelId,
    credentialSource: ownModel ? "byok" : "gateway",
    projectId: input.projectId,
  });
  for (const [modelId, tokenUsage] of pipeline.decisionUsage) {
    await trackAiCallTokenUsage({
      organizationId: input.organizationId,
      source: "translation_qa_quality_estimate",
      lineItemId: "ai.check.tokens",
      tokenUsage,
      modelId,
      // Decision models run on our AI Gateway key; there is no workspace key for them.
      credentialSource: "gateway",
      projectId: input.projectId,
    });
  }

  const rowById = new Map(rows.map((row) => [row.translationId, row]));
  const upserts = [...fresh].map(([translationId, estimate]) => {
    const row = rowById.get(translationId)!;
    return {
      organizationId: input.organizationId,
      projectId: input.projectId,
      translationId,
      translationKeyId: row.translationKeyId,
      targetLocale: row.targetLocale,
      score: estimate.score,
      reason: estimate.reason,
      errors: estimate.errors,
      sourceHash: row.sourceHash,
      targetHash: row.targetHash,
      domain,
      estimatorVersion: QUALITY_ESTIMATOR_VERSION,
      runId: input.runId,
    };
  });
  // Each MQM error the annotator marked is a finding go-svc scores on its own. A segment scored
  // below the threshold with no marked error gets one finding for the whole segment, scored by
  // the check's penalty.
  const findings = [...grammar.findings];
  for (const row of rows) {
    const estimate = estimates.get(row.translationId);
    if (!estimate) continue;
    const base = {
      runId: input.runId,
      organizationId: input.organizationId,
      projectId: input.projectId,
      translationKeyId: row.translationKeyId,
      translationId: row.translationId,
      sourcePath: row.sourcePath,
      key: row.key,
      targetLocale: row.targetLocale,
      checkType: "quality_estimate",
      category: "qa",
      sourceText: row.sourceText,
      targetText: row.targetText,
      ruleVersion: QA_CHECK_VERSION,
      origin: "ai" as const,
    };
    if (estimate.errors.length > 0) {
      const grammarMistakes = grammar.mistakes.get(row.translationId) ?? [];
      for (const error of estimate.errors) {
        // The grammar check reported it already, with a fix.
        if (repeatsGrammar(error, grammarMistakes)) continue;
        findings.push({
          ...base,
          severity: qaSeverityForMqm(error.severity),
          message: error.explanation,
          relatedTokens: error.spanStart == null || !error.text ? [] : [error.text],
          mqmDimension: error.dimension,
          mqmSubcategory: error.subcategory,
          mqmSeverity: error.severity,
          spanStart: error.spanStart,
          spanEnd: error.spanEnd,
        });
      }
    } else if (estimate.score < threshold) {
      findings.push({
        ...base,
        // Marked errors take their severity from MQM; a low score takes the locale's level.
        severity: qaCheckLevelForLocale(projectPolicy.quality_estimate, row.targetLocale).severity,
        message: qualityEstimateFindingMessage(estimate, threshold),
        relatedTokens: [],
      });
    }
  }
  const last = pageRows[pageRows.length - 1]!.translationId;
  const result: TranslationQaEstimatePageResult =
    pageRows.length < QE_SEGMENTS_PER_STEP
      ? { done: true }
      : { done: false, afterTranslationId: last };
  const committed = await commitEstimatePage(input, result, async (tx, summary) => {
    if (upserts.length > 0) {
      await tx
        .insert(schema.translationQualityEstimates)
        .values(upserts)
        .onConflictDoUpdate({
          target: schema.translationQualityEstimates.translationId,
          set: {
            score: sql`excluded.score`,
            reason: sql`excluded.reason`,
            errors: sql`excluded.errors`,
            sourceHash: sql`excluded.source_hash`,
            targetHash: sql`excluded.target_hash`,
            domain: sql`excluded.domain`,
            estimatorVersion: sql`excluded.estimator_version`,
            runId: sql`excluded.run_id`,
            updatedAt: new Date(),
          },
        });
    }

    await tx
      .delete(schema.translationQaFindings)
      .where(
        and(
          eq(schema.translationQaFindings.runId, input.runId),
          or(
            inArray(schema.translationQaFindings.checkType, ["quality_estimate", "grammar"]),
            and(
              eq(schema.translationQaFindings.checkType, "spelling"),
              eq(schema.translationQaFindings.origin, "ai"),
            ),
          ),
          inArray(schema.translationQaFindings.translationId, translationIds),
        ),
      );
    for (let index = 0; index < findings.length; index += FINDING_INSERT_CHUNK) {
      await tx
        .insert(schema.translationQaFindings)
        .values(findings.slice(index, index + FINDING_INSERT_CHUNK));
    }
    const next = {
      ...summary,
      ...(incomplete ? { estimationIncomplete: true } : {}),
      ...(grammar.incomplete ? { grammarIncomplete: true } : {}),
    };
    return result.done ? withoutSkippedSpelling(next, aiSpellingLocales) : next;
  });
  logger.info(
    {
      runId: input.runId,
      projectId: input.projectId,
      segmentCount: pageRows.length,
      grammarCheckedCount: grammar.askedCount,
      grammarFindingCount: grammar.findings.length,
      cachedCount,
      estimatedCount: fresh.size,
      findingCount: findings.length,
      incomplete,
      grammarIncomplete: grammar.incomplete,
    },
    "translation qa scan quality estimate page completed",
  );

  return committed;
}

export async function failTranslationQaRun(input: {
  runId: string;
  errorCode: string;
  errorMessage: string;
}) {
  const failed = await db
    .update(schema.translationQaRuns)
    .set({
      status: "failed",
      errorCode: input.errorCode,
      errorMessage: input.errorMessage,
      completedAt: new Date(),
    })
    .where(
      and(
        eq(schema.translationQaRuns.id, input.runId),
        eq(schema.translationQaRuns.status, "running"),
      ),
    )
    .returning({ id: schema.translationQaRuns.id });
  if (failed.length > 0) {
    await notifyQaScanFailed(input.runId);
  }
}

/**
 * A member stops a running scan. The run fails with `qa_scan_cancelled` and keeps no results.
 * The workflow stops on its own: every step checks that the run is still running before it
 * does any work, so the step in flight is the last one. No failure alert goes out, since the
 * member chose to stop it.
 */
export async function stopTranslationQaRun(input: {
  organizationId: string;
  projectId: string;
  runId: string;
}): Promise<{ ok: true } | { ok: false; code: "scan_not_running" }> {
  const stopped = await db
    .update(schema.translationQaRuns)
    .set({
      status: "failed",
      errorCode: "qa_scan_cancelled",
      errorMessage: "A member stopped the scan.",
      completedAt: new Date(),
    })
    .where(
      and(
        eq(schema.translationQaRuns.id, input.runId),
        eq(schema.translationQaRuns.organizationId, input.organizationId),
        eq(schema.translationQaRuns.projectId, input.projectId),
        eq(schema.translationQaRuns.status, "running"),
      ),
    )
    .returning({ id: schema.translationQaRuns.id });
  if (stopped.length === 0) {
    return { ok: false, code: "scan_not_running" };
  }
  logger.info(
    { runId: input.runId, projectId: input.projectId },
    "translation qa scan stopped by member",
  );
  return { ok: true };
}

export async function reclaimStaleTranslationQaRuns(input?: {
  organizationId?: string;
  projectId?: string;
}) {
  const cutoff = new Date(Date.now() - STALE_RUNNING_SCAN_MS);
  const filters = [
    eq(schema.translationQaRuns.status, "running"),
    lt(schema.translationQaRuns.updatedAt, cutoff),
  ];
  if (input?.organizationId) {
    filters.push(eq(schema.translationQaRuns.organizationId, input.organizationId));
  }
  if (input?.projectId) {
    filters.push(eq(schema.translationQaRuns.projectId, input.projectId));
  }

  const reclaimed = await db
    .update(schema.translationQaRuns)
    .set({
      status: "failed",
      errorCode: "qa_scan_stale",
      errorMessage: "Scan did not finish before the lease expired.",
      completedAt: new Date(),
    })
    .where(and(...filters))
    .returning({
      runId: schema.translationQaRuns.id,
      projectId: schema.translationQaRuns.projectId,
    });
  for (const run of reclaimed) {
    logger.error(
      { runId: run.runId, projectId: run.projectId, failureCode: "qa_scan_stale" },
      "translation qa scan timed out",
    );
    await notifyQaScanFailed(run.runId);
  }
}

export async function claimTranslationQaRun(input: {
  organizationId: string;
  projectId: string;
  trigger: TranslationQaRunTrigger;
  /** Defaults to the trigger: scheduled, or manual. */
  source?: TranslationQaRunSource;
  sourceRef?: string | null;
  createdByUserId?: string | null;
  scope?: TranslationQaScanScope;
}): Promise<TranslationQaScanResult> {
  await reclaimStaleTranslationQaRuns({
    organizationId: input.organizationId,
    projectId: input.projectId,
  });

  try {
    const [projectPolicy] = await db
      .select({ policy: schema.projects.qaCheckPolicy })
      .from(schema.projects)
      .where(
        and(
          eq(schema.projects.id, input.projectId),
          eq(schema.projects.organizationId, input.organizationId),
        ),
      )
      .limit(1);
    const [run] = await db
      .insert(schema.translationQaRuns)
      .values({
        organizationId: input.organizationId,
        projectId: input.projectId,
        trigger: input.trigger,
        source: input.source ?? (input.trigger === "scheduled" ? "scheduled" : "manual"),
        sourceRef: input.sourceRef ?? null,
        checkPolicy: projectPolicy?.policy ?? DEFAULT_QA_POLICY,
        status: "running",
        leaseId: crypto.randomUUID(),
        progress: initialTranslationQaScanProgress(),
        createdByUserId: input.createdByUserId ?? null,
        summary: {
          ...emptyTranslationQaSummary(),
          ...(input.scope ? { scope: input.scope } : {}),
        },
        startedAt: new Date(),
      })
      .returning({ id: schema.translationQaRuns.id, leaseId: schema.translationQaRuns.leaseId });

    if (!run) {
      return { ok: false, code: "project_not_found" };
    }
    return { ok: true, runId: run.id, leaseId: run.leaseId! };
  } catch (error) {
    if (isUniqueViolation(error)) {
      return { ok: false, code: "scan_in_progress" };
    }
    throw error;
  }
}

function isUniqueViolation(error: unknown) {
  if (!(error instanceof Error)) {
    return false;
  }
  if ("code" in error && error.code === "23505") {
    return true;
  }
  const cause = "cause" in error ? error.cause : undefined;
  return typeof cause === "object" && cause !== null && "code" in cause && cause.code === "23505";
}
