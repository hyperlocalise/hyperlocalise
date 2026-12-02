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
import { and, asc, count, eq, gt, inArray, lt, ne, sql } from "drizzle-orm";

import { addAiTokenUsage, trackAiCallTokenUsage } from "@/lib/billing/agent-runtime-usage";
import type { AiTokenUsage } from "@/lib/billing/usage-control";
import { db, schema } from "@/lib/database/client";
import type { MessageFormat } from "@/lib/i18n/message-format";
import { createLogger, serializeErrorForLog } from "@/lib/log";
import { hyperlocaliseManagedGatewayModelId } from "@/lib/providers/language-model";
import { loadProjectGlossaryTerms } from "@/lib/providers/provider-job-qa/load-glossary-terms";
import type { TranslationQaScanQueue } from "@/lib/workflow/types";

import { emptyTranslationQaSummary } from "./qa-report-store";
import {
  translationQaCheckTypes,
  type TranslationQaCheckType,
  type TranslationQaEstimationSummary,
  type TranslationQaRunTrigger,
  type TranslationQaScanScope,
  type TranslationQaSeverity,
} from "./types";
import { QA_CHECK_VERSION, validateScanSegment } from "./scan-segment-validation";
import { mapWithConcurrency } from "@/lib/primitives/map-with-concurrency/map-with-concurrency";
import { isErr } from "@/lib/primitives/result/results";
import { capResolvedSpellcheckWords } from "@/lib/spellcheck-dictionary/normalize-word";
import {
  applyQaPolicyForLocale,
  DEFAULT_QA_POLICY,
  qaCheckLevelForLocale,
  qaPolicyForAnyLocale,
  resolveQaPolicy,
  type QaCheckPolicy,
} from "./qa-policy";
import { notifyQaScanFailed, notifyQaScanSucceeded } from "./qa-scan-notifications";
import { createGoSvcServerClient } from "@/lib/go-svc/go-svc-server-client";
import { qaSeverityForMqm } from "./mqm";
import { countSourceWords, resolveQaScoringPolicy, type TranslationQaQuality } from "./qa-scoring";
import { effectiveEstimationThreshold, type QaDomain } from "./quality-domains";
import {
  estimateQualityBatch,
  isEstimableSegment,
  planQualityEstimateBatches,
  QE_CONCURRENCY,
  QE_SEGMENTS_PER_STEP,
  QUALITY_ESTIMATOR_VERSION,
  qualityEstimateFindingMessage,
  type QeEstimate,
  type QeGenerate,
} from "./quality-estimation";
import {
  GUIDELINE_BATCHES_PER_STEP,
  planScanGuidelineBatches,
  runScanGuidelineChecks,
  type ScanGuidelineBatch,
  type ScanGuidelineSegment,
} from "./scan-guideline-check";
import { QaCliUnavailableError, validateQaPageInSandbox } from "./validate-page-in-sandbox";

const logger = createLogger("translation-qa-scan");
export const KEY_PAGE_SIZE = 250;
const FINDING_INSERT_CHUNK = 100;
const MAX_SCAN_PAGES = 50_000;
/** No page progress for this long means the workflow died and the row can be reclaimed. */
export const STALE_RUNNING_SCAN_MS = 30 * 60 * 1000;
/** Longest any one finalize carry statement may run before the step fails and retries. */
const FINALIZE_STATEMENT_TIMEOUT_MS = 2 * 60 * 1000;

type QaScanKeyRow = {
  translationKeyId: string;
  key: string;
  sourceText: string;
  maxLength: number | null;
  sourcePath: string | null;
  messageFormat: MessageFormat | null;
  placeholderPatterns: string[] | null;
};

type NativeQaProject = {
  id: string;
  sourceLocale: string;
  targetLocales: string[];
};

export type TranslationQaScanResult =
  | { ok: true; runId: string }
  | { ok: false; code: "project_not_native" | "scan_in_progress" | "project_not_found" };

export type TranslationQaScanPageResult =
  | { done: true }
  | { done: false; afterKeyId: string | null; guidelineBatchOffset?: number };

export type TranslationQaEstimatePageResult =
  | { done: true }
  | { done: false; afterTranslationId: string };

/** Pages of quality estimates one scan can take; far above any real project. */
const MAX_ESTIMATE_PAGES = 100_000;

export async function startTranslationQaScan(input: {
  organizationId: string;
  projectId: string;
  trigger: TranslationQaRunTrigger;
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

export async function runProjectTranslationQaScan(input: {
  organizationId: string;
  projectId: string;
  trigger: TranslationQaRunTrigger;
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
  });
  return run;
}

export async function executeTranslationQaScan(input: {
  runId: string;
  organizationId: string;
  projectId: string;
}) {
  logger.info(
    { runId: input.runId, projectId: input.projectId },
    "translation qa scan execute started",
  );
  let failureCode = "qa_scan_processing_failed";
  try {
    let afterKeyId: string | null = null;
    let guidelineBatchOffset: number | undefined;
    for (let page = 0; page < MAX_SCAN_PAGES; page += 1) {
      const result = await scanTranslationQaPage({
        ...input,
        afterKeyId,
        page,
        guidelineBatchOffset,
      });
      if (result.done) {
        logger.info(
          { runId: input.runId, projectId: input.projectId, page },
          "translation qa scan pages finished",
        );
        break;
      }
      afterKeyId = result.afterKeyId;
      guidelineBatchOffset = result.guidelineBatchOffset;
    }

    let afterTranslationId: string | null = null;
    for (let page = 0; page < MAX_ESTIMATE_PAGES; page += 1) {
      const result = await estimateTranslationQaQualityPage({ ...input, afterTranslationId });
      if (result.done) break;
      afterTranslationId = result.afterTranslationId;
    }

    failureCode = "qa_scan_finalization_failed";
    await completeTranslationQaScan(input);
  } catch (error) {
    await failTranslationQaRun({
      runId: input.runId,
      errorCode: failureCode,
      errorMessage: error instanceof Error ? error.message : "qa scan failed",
    });
    logger.error(
      {
        runId: input.runId,
        projectId: input.projectId,
        failureCode,
        err: serializeErrorForLog(error),
      },
      "translation qa scan failed",
    );
    throw error;
  }
}

function advancePastKeyPage(
  keys: readonly { translationKeyId: string }[],
): TranslationQaScanPageResult {
  const afterKeyId = keys[keys.length - 1]?.translationKeyId ?? null;
  if (!afterKeyId || keys.length < KEY_PAGE_SIZE) {
    return { done: true };
  }
  return { done: false, afterKeyId };
}

async function persistGuidelineMarkers(
  runId: string,
  markers: { haltCode?: string; incomplete?: boolean; knowledgeSkipped?: boolean },
) {
  const patch: Record<string, string | boolean> = {};
  if (markers.haltCode) {
    patch.guidelineCheckHaltCode = markers.haltCode;
  }
  if (markers.incomplete) {
    patch.guidelineChecksIncomplete = true;
  }
  if (markers.knowledgeSkipped) {
    patch.guidelineKnowledgeSkipped = true;
  }
  if (Object.keys(patch).length === 0) {
    return;
  }
  await db.execute(
    sql`update translation_qa_runs set summary = coalesce(summary, '{}'::jsonb) || ${JSON.stringify(patch)}::jsonb
      where id = ${runId}`,
  );
}

async function deleteGuidelineFindingsForBatches(
  runId: string,
  batches: readonly ScanGuidelineBatch[],
) {
  for (const batch of batches) {
    const keyIds = [...new Set(batch.segments.map((segment) => segment.translationKeyId))];
    if (keyIds.length === 0) {
      continue;
    }
    await db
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

export async function scanTranslationQaPage(input: {
  runId: string;
  organizationId: string;
  projectId: string;
  afterKeyId: string | null;
  page?: number;
  /** Set while a key page still has guideline batches left. Omit to validate that page. */
  guidelineBatchOffset?: number;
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
  const run = await loadRunningQaScan(input.runId);
  if (!run) {
    pageLog.info("translation qa scan page skipped; run is not running");
    return { done: true };
  }

  const project = await loadNativeQaProject(input);
  if (!project.ok) {
    pageLog.error({ code: project.code }, "translation qa scan page aborted");
    throw new Error(project.code);
  }

  const scope = run.summary.scope;
  const locales = scopedLocales(project.targetLocales, scope);
  const keys: QaScanKeyRow[] = await db
    .select({
      translationKeyId: schema.projectTranslationKeys.id,
      key: schema.projectTranslationKeys.key,
      sourceText: schema.projectTranslationKeys.sourceText,
      maxLength: schema.projectTranslationKeys.maxLength,
      sourcePath: schema.repositorySourceFiles.sourcePath,
      messageFormat: schema.repositorySourceFiles.messageFormat,
      placeholderPatterns: schema.repositorySourceFiles.placeholderPatterns,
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
    .limit(KEY_PAGE_SIZE);

  if (keys.length === 0) {
    pageLog.info({ keyCount: 0, localeCount: locales.length }, "translation qa scan page empty");
    return { done: true };
  }

  if (checkingGuidelines && run.summary.guidelineCheckHaltCode) {
    return advancePastKeyPage(keys);
  }

  pageLog.info(
    {
      keyCount: keys.length,
      localeCount: locales.length,
      guidelineBatchOffset: checkingGuidelines ? guidelineBatchOffset : undefined,
    },
    "translation qa scan page loaded",
  );

  const keyIds = keys.map((row) => row.translationKeyId);
  if (!checkingGuidelines) {
    await db
      .delete(schema.translationQaFindings)
      .where(
        and(
          eq(schema.translationQaFindings.runId, input.runId),
          inArray(schema.translationQaFindings.translationKeyId, keyIds),
          run.summary.guidelineCheckHaltCode
            ? ne(schema.translationQaFindings.checkType, "guideline")
            : undefined,
        ),
      );
  }

  const translations =
    locales.length === 0
      ? []
      : await db
          .select({
            id: schema.projectTranslations.id,
            translationKeyId: schema.projectTranslations.translationKeyId,
            targetLocale: schema.projectTranslations.targetLocale,
            text: schema.projectTranslations.text,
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

  let pendingFindings: Array<typeof schema.translationQaFindings.$inferInsert> = [];

  const projectPolicy = resolveQaPolicy(run.checkPolicy ?? DEFAULT_QA_POLICY);
  // One pass covers every locale, so it runs a check any locale has on; each finding then
  // takes its own locale's level, or is dropped where that locale turns the check off.
  const policy = qaPolicyForAnyLocale(projectPolicy);

  async function flushFindings() {
    const rows = applyQaPolicyForLocale(pendingFindings, projectPolicy, (row) => row.targetLocale);
    pendingFindings = [];
    if (rows.length === 0) {
      return;
    }
    await db.insert(schema.translationQaFindings).values(rows);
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
    const wordRows = await db.execute<{ locale: string; word: string }>(sql`
      select w.locale, w.word from project_spellcheck_word_libraries p
      join spellcheck_word_libraries d on d.id = p.library_id and d.status = 'active'
      join spellcheck_word_library_words w on w.library_id = d.id
      where p.organization_id = ${input.organizationId} and p.project_id = ${input.projectId}
      order by p.priority, w.created_at, w.id`);
    const acceptedWordsByLocale = acceptedSpellcheckWordsByLocale(wordRows.rows);
    const skippedChecksByLocale: Record<string, string[]> = {};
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
    let results: Awaited<ReturnType<typeof validateQaPageInSandbox>>;
    try {
      results = await validateQaPageInSandbox({
        policy,
        glossaryTerms,
        acceptedWordsByLocale: Object.fromEntries(acceptedWordsByLocale),
        segments,
        logContext: {
          runId: input.runId,
          projectId: input.projectId,
          page: input.page,
        },
      });
    } catch (error) {
      if (!(error instanceof QaCliUnavailableError)) {
        pageLog.error(
          { err: serializeErrorForLog(error), segmentCount: segments.length },
          "translation qa scan page sandbox validate failed",
        );
        throw error;
      }
      logger.warn(
        { runId: input.runId, projectId: input.projectId, page: input.page },
        "QA CLI is not available in sandbox",
      );
      const fallbackStartedAt = Date.now();
      const fallbackSegments = segments.map((segment, index) => ({
        ...segment,
        glossaryTerms,
        messageFormat: requests[index]?.key.messageFormat ?? null,
        placeholderPatterns: requests[index]?.key.placeholderPatterns ?? null,
      }));
      results = await mapWithConcurrency(fallbackSegments, 8, async (segment) => {
        const { checks, skippedChecks } = await validateScanSegment(
          segment,
          acceptedWordsByLocale.get(normalizeQaSpellcheckLocale(segment.targetLocale)) ?? [],
          policy,
        );
        return { id: segment.id, checks, skippedChecks };
      });
      pageLog.info(
        {
          segmentCount: segments.length,
          durationMs: Date.now() - fallbackStartedAt,
        },
        "translation qa scan page used in-process fallback",
      );
    }
    for (const [index, { key, targetLocale }] of requests.entries()) {
      const translation = translationByKeyLocale.get(`${key.translationKeyId}\0${targetLocale}`);
      const targetText = translation?.text ?? "";
      const { checks, skippedChecks = [] } = results[index] ?? { checks: [], skippedChecks: [] };
      if (skippedChecks.length) skippedChecksByLocale[targetLocale] = skippedChecks;
      for (const check of checks) {
        if (!translationQaCheckTypes.includes(check.checkType as TranslationQaCheckType)) {
          throw new Error("QA CLI returned an unknown check type");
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
        if (pendingFindings.length >= FINDING_INSERT_CHUNK) await flushFindings();
      }
    }
    await flushFindings();
    await db.execute(sql`update translation_qa_runs set summary = jsonb_set(summary, '{skippedChecksByLocale}',
      coalesce(summary->'skippedChecksByLocale', '{}'::jsonb) || ${JSON.stringify(skippedChecksByLocale)}::jsonb)
      where id = ${input.runId}`);
    const planned = planScanGuidelineBatches(guidelineSegments);
    const guidelineWorkRemains =
      policy.guideline.enabled &&
      !run.summary.guidelineCheckHaltCode &&
      (planned.batches.length > 0 || planned.skippedOversized);
    await touchTranslationQaRun(input.runId);
    pageLog.info(
      {
        keyCount: keys.length,
        localeCount: locales.length,
        segmentCount: segments.length,
        findingCount: results.reduce((count, result) => count + result.checks.length, 0),
        skippedLocaleCount: Object.keys(skippedChecksByLocale).length,
        guidelineWorkRemains,
        durationMs: Date.now() - pageStartedAt,
      },
      "translation qa scan page validated",
    );
    if (guidelineWorkRemains) {
      return { done: false, afterKeyId: input.afterKeyId, guidelineBatchOffset: 0 };
    }
    return advancePastKeyPage(keys);
  }

  const planned = planScanGuidelineBatches(guidelineSegments);
  const slice = planned.batches.slice(
    guidelineBatchOffset,
    guidelineBatchOffset + GUIDELINE_BATCHES_PER_STEP,
  );
  if (slice.length > 0) {
    await deleteGuidelineFindingsForBatches(input.runId, slice);
  }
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
    if (pendingFindings.length >= FINDING_INSERT_CHUNK) await flushFindings();
  }
  await flushFindings();
  await persistGuidelineMarkers(input.runId, {
    haltCode:
      !guidelineResult.ok && guidelineResult.haltCode && !run.summary.guidelineCheckHaltCode
        ? guidelineResult.haltCode
        : undefined,
    incomplete: guidelineResult.incomplete,
    knowledgeSkipped: guidelineResult.knowledgeSkipped,
  });
  await touchTranslationQaRun(input.runId);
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
  if (guidelineResult.nextBatchOffset != null) {
    return {
      done: false,
      afterKeyId: input.afterKeyId,
      guidelineBatchOffset: guidelineResult.nextBatchOffset,
    };
  }
  return advancePastKeyPage(keys);
}

/**
 * Estimates the quality of the next page of translated segments when the run's policy enables
 * `quality_estimate`. Runs after every key page is validated. A segment whose source, translation,
 * domain and estimator version are unchanged reuses its stored estimate instead of calling the
 * model. Segments below the threshold become findings, replacing any this run already wrote for
 * them, so a retried step does not duplicate them.
 */
export async function estimateTranslationQaQualityPage(input: {
  runId: string;
  organizationId: string;
  projectId: string;
  afterTranslationId: string | null;
  /** Tests replace the model call. */
  generate?: QeGenerate;
}): Promise<TranslationQaEstimatePageResult> {
  const run = await loadRunningQaScan(input.runId);
  if (!run) return { done: true };
  const projectPolicy = resolveQaPolicy(run.checkPolicy ?? DEFAULT_QA_POLICY);
  const setting = qaPolicyForAnyLocale(projectPolicy).quality_estimate;
  if (!setting.enabled) return { done: true };

  const project = await loadNativeQaProject(input);
  if (!project.ok) throw new Error(project.code);
  const scoringPolicy = await loadQaScoringPolicy(input);
  const threshold = effectiveEstimationThreshold(scoringPolicy);
  const domain = scoringPolicy.domain;
  const scope = run.summary.scope;
  const locales = scopedLocales(project.targetLocales, scope).filter(
    (locale) => qaCheckLevelForLocale(projectPolicy.quality_estimate, locale).enabled,
  );
  if (locales.length === 0) return { done: true };

  const rows = await db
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
  if (rows.length === 0) return { done: true };

  const translationIds = rows.map((row) => row.translationId);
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
  const misses: Array<(typeof rows)[number] & { id: string }> = [];
  let incomplete = false;
  for (const row of rows) {
    const previous = storedById.get(row.translationId);
    if (
      previous &&
      previous.sourceHash === row.sourceHash &&
      previous.targetHash === row.targetHash &&
      previous.domain === domain &&
      previous.estimatorVersion === QUALITY_ESTIMATOR_VERSION
    ) {
      estimates.set(row.translationId, {
        score: previous.score,
        reason: previous.reason,
        errors: previous.errors,
      });
    } else if (isEstimableSegment(row)) {
      misses.push({ ...row, id: row.translationId });
    }
  }

  const batches = planQualityEstimateBatches(misses);
  const fresh = new Map<string, QeEstimate>();
  let tokenUsage: AiTokenUsage | null = null;
  await mapWithConcurrency(batches, QE_CONCURRENCY, async (batch) => {
    const result = await estimateQualityBatch(
      {
        sourceLocale: project.sourceLocale,
        targetLocale: batch[0]!.targetLocale,
        domain,
        segments: batch,
      },
      {
        generate: input.generate,
        onUsage: (usage) => {
          tokenUsage = addAiTokenUsage(tokenUsage, usage);
        },
      },
    );
    if (isErr(result)) {
      incomplete = true;
      return;
    }
    for (const segment of batch) {
      const estimate = result.value.get(segment.id);
      if (!estimate) {
        incomplete = true;
        continue;
      }
      fresh.set(segment.id, estimate);
      estimates.set(segment.id, estimate);
    }
  });

  await trackAiCallTokenUsage({
    organizationId: input.organizationId,
    source: "translation_qa_quality_estimate",
    tokenUsage,
    modelId: hyperlocaliseManagedGatewayModelId,
    credentialSource: "gateway",
    projectId: input.projectId,
  });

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
  if (upserts.length > 0) {
    await db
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

  await db
    .delete(schema.translationQaFindings)
    .where(
      and(
        eq(schema.translationQaFindings.runId, input.runId),
        eq(schema.translationQaFindings.checkType, "quality_estimate"),
        inArray(schema.translationQaFindings.translationId, translationIds),
      ),
    );
  // Each MQM error the annotator marked is a finding go-svc scores on its own. A segment scored
  // below the threshold with no marked error gets one finding for the whole segment, scored by
  // the check's penalty.
  const findings: Array<typeof schema.translationQaFindings.$inferInsert> = [];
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
      for (const error of estimate.errors) {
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
  for (let index = 0; index < findings.length; index += FINDING_INSERT_CHUNK) {
    await db
      .insert(schema.translationQaFindings)
      .values(findings.slice(index, index + FINDING_INSERT_CHUNK));
  }
  if (incomplete) {
    await db.execute(
      sql`update translation_qa_runs set summary = coalesce(summary, '{}'::jsonb) || '{"estimationIncomplete":true}'::jsonb
        where id = ${input.runId}`,
    );
  }
  await touchTranslationQaRun(input.runId);
  logger.info(
    {
      runId: input.runId,
      projectId: input.projectId,
      segmentCount: rows.length,
      cachedCount: rows.length - misses.length,
      estimatedCount: fresh.size,
      findingCount: findings.length,
      incomplete,
    },
    "translation qa scan quality estimate page completed",
  );

  const last = rows[rows.length - 1]!.translationId;
  return rows.length < QE_SEGMENTS_PER_STEP
    ? { done: true }
    : { done: false, afterTranslationId: last };
}

export async function completeTranslationQaScan(input: {
  runId: string;
  organizationId: string;
  projectId: string;
}) {
  const run = await loadRunningQaScan(input.runId);
  if (!run) {
    logger.info(
      { runId: input.runId, projectId: input.projectId },
      "translation qa scan already completed",
    );
    return { ok: true as const, alreadyCompleted: true as const };
  }

  logger.info(
    { runId: input.runId, projectId: input.projectId },
    "translation qa scan finalization started",
  );

  const project = await loadNativeQaProject(input);
  if (!project.ok) {
    throw new Error(project.code);
  }

  const scope = run.summary.scope;
  const locales = scopedLocales(project.targetLocales, scope);
  const [keyCountRow] = await db
    .select({ value: count() })
    .from(schema.projectTranslationKeys)
    .where(
      and(
        eq(schema.projectTranslationKeys.organizationId, input.organizationId),
        eq(schema.projectTranslationKeys.projectId, input.projectId),
        eq(schema.projectTranslationKeys.isHidden, false),
        scopedKeyFilter(scope),
      ),
    );

  // Carry reviewers' work from earlier scans onto this one. Each statement starts from this
  // run's findings (or the project's open reviewer findings) and looks up earlier matches by
  // segment and check through the partial indexes on `translation_qa_findings`, so the cost
  // follows the size of this run rather than the project's whole scan history. One transaction
  // keeps a retried step from carrying twice, and the timeout stops a slow plan from pinning
  // the database: the step fails and the workflow retries it.
  await db.transaction(async (tx) => {
    await tx.execute(sql.raw(`set local statement_timeout = ${FINALIZE_STATEMENT_TIMEOUT_MS}`));

    // Errors a reviewer marked by hand carry into this scan while the source and translation
    // are unchanged. Once either changes the error is not copied, so the resolve step below
    // closes it and the segment goes back to the review queue.
    await tx.execute(sql`insert into translation_qa_findings (run_id, organization_id, project_id,
          translation_key_id, translation_id, source_path, key, target_locale, check_type, severity,
          category, message, related_tokens, source_text, target_text, rule_version, origin,
          mqm_dimension, mqm_subcategory, mqm_severity, span_start, span_end, classified_by_user_id,
          classified_at)
        select distinct on (old.translation_key_id, old.target_locale, old.message, old.span_start,
            old.span_end, old.rule_version)
          ${input.runId}, old.organization_id, old.project_id, old.translation_key_id, t.id,
          old.source_path, old.key, old.target_locale, old.check_type, old.severity, old.category,
          old.message, old.related_tokens, old.source_text, old.target_text, old.rule_version,
          old.origin, old.mqm_dimension, old.mqm_subcategory, old.mqm_severity, old.span_start,
          old.span_end, old.classified_by_user_id, old.classified_at
        from translation_qa_findings old
        join project_translation_keys k on k.id = old.translation_key_id and k.is_hidden = false
        join project_translations t on t.translation_key_id = old.translation_key_id
          and t.target_locale = old.target_locale
        where old.project_id = ${input.projectId} and old.status = 'open'
        and old.organization_id = ${input.organizationId}
        and old.run_id <> ${input.runId} and old.origin = 'reviewer'
        and k.source_text = old.source_text and t.text = old.target_text
        and ${JSON.stringify(locales)}::jsonb ? old.target_locale
        and ${scopedFindingFilter(scope)}
        and not exists (select 1 from translation_qa_findings cur
          where cur.run_id = ${input.runId} and cur.translation_key_id = old.translation_key_id
          and cur.target_locale = old.target_locale and cur.check_type = old.check_type
          and cur.origin = 'reviewer' and cur.message = old.message
          and cur.rule_version = old.rule_version
          and cur.span_start is not distinct from old.span_start
          and cur.span_end is not distinct from old.span_end)
        order by old.translation_key_id, old.target_locale, old.message, old.span_start,
          old.span_end, old.rule_version, old.created_at desc`);

    // A reviewer's MQM reclassification carries like an exception: only for the exact text,
    // rule version, diagnostic and span. The latest classification of that match wins.
    await tx.execute(sql`update translation_qa_findings f set mqm_dimension = previous.mqm_dimension,
        mqm_subcategory = previous.mqm_subcategory, mqm_severity = previous.mqm_severity,
        severity = case when f.origin = 'automatic' then f.severity else previous.severity end,
        classified_by_user_id = previous.classified_by_user_id,
        classified_at = previous.classified_at
      from (
        select cur.id, p.mqm_dimension, p.mqm_subcategory, p.mqm_severity, p.severity,
          p.classified_by_user_id, p.classified_at
        from translation_qa_findings cur
        cross join lateral (
          select p.mqm_dimension, p.mqm_subcategory, p.mqm_severity, p.severity,
            p.classified_by_user_id, p.classified_at
          from translation_qa_findings p
          where p.project_id = cur.project_id and p.classified_at is not null
          and p.translation_key_id = cur.translation_key_id
          and p.target_locale = cur.target_locale and p.check_type = cur.check_type
          and p.run_id <> cur.run_id and p.organization_id = cur.organization_id
          and p.message = cur.message and p.source_text = cur.source_text
          and p.target_text = cur.target_text and p.rule_version = cur.rule_version
          and p.span_start is not distinct from cur.span_start
          and p.span_end is not distinct from cur.span_end
          order by p.classified_at desc
          limit 1
        ) p
        where cur.run_id = ${input.runId} and cur.classified_at is null
      ) previous
      where f.id = previous.id`);

    // Carry exceptions only for the exact text, rule version and diagnostic. A changed
    // translation or rule automatically returns to the review queue. This runs before the
    // counts so the quality score leaves out findings a reviewer already ignored.
    await tx.execute(sql`update translation_qa_findings f set status = 'ignored',
        ignore_reason = previous.ignore_reason, reviewed_at = previous.reviewed_at,
        reviewed_by_user_id = previous.reviewed_by_user_id
      from (
        select cur.id, p.ignore_reason, p.reviewed_at, p.reviewed_by_user_id
        from translation_qa_findings cur
        cross join lateral (
          select p.ignore_reason, p.reviewed_at, p.reviewed_by_user_id
          from translation_qa_findings p
          where p.project_id = cur.project_id and p.status = 'ignored'
          and p.translation_key_id = cur.translation_key_id
          and p.target_locale = cur.target_locale and p.check_type = cur.check_type
          and p.run_id <> cur.run_id and p.organization_id = cur.organization_id
          and p.message = cur.message and p.source_text = cur.source_text
          and p.target_text = cur.target_text and p.rule_version = cur.rule_version
          and p.span_start is not distinct from cur.span_start
          and p.span_end is not distinct from cur.span_end
          order by p.reviewed_at desc nulls last
          limit 1
        ) p
        where cur.run_id = ${input.runId} and cur.status <> 'ignored'
      ) previous
      where f.id = previous.id`);
  });

  const findingRows = await db
    .select({
      checkType: schema.translationQaFindings.checkType,
      severity: schema.translationQaFindings.severity,
      targetLocale: schema.translationQaFindings.targetLocale,
      status: schema.translationQaFindings.status,
    })
    .from(schema.translationQaFindings)
    .where(eq(schema.translationQaFindings.runId, input.runId));

  const scoringPolicy = await loadQaScoringPolicy(input);
  const quality = scoringPolicy.enabled
    ? await scoreTranslationQaRun({
        runId: input.runId,
        organizationId: input.organizationId,
        projectId: input.projectId,
        sourceLocale: project.sourceLocale,
        scope,
        locales,
      })
    : undefined;
  const estimation = qaPolicyForAnyLocale(resolveQaPolicy(run.checkPolicy ?? DEFAULT_QA_POLICY))
    .quality_estimate.enabled
    ? await summarizeQualityEstimates({
        organizationId: input.organizationId,
        projectId: input.projectId,
        scope,
        locales,
        domain: scoringPolicy.domain,
        threshold: effectiveEstimationThreshold(scoringPolicy),
      })
    : undefined;

  const byCheckType: Partial<Record<TranslationQaCheckType, number>> = {};
  const bySeverity: Partial<Record<TranslationQaSeverity, number>> = {};
  const byLocale: Record<string, number> = {};
  let errorCount = 0;
  let warningCount = 0;

  for (const row of findingRows) {
    const checkType = row.checkType as TranslationQaCheckType;
    const severity = row.severity as TranslationQaSeverity;
    byCheckType[checkType] = (byCheckType[checkType] ?? 0) + 1;
    bySeverity[severity] = (bySeverity[severity] ?? 0) + 1;
    byLocale[row.targetLocale] = (byLocale[row.targetLocale] ?? 0) + 1;
    if (severity === "error") {
      errorCount += 1;
    } else {
      warningCount += 1;
    }
  }

  const completedAt = new Date();
  const updated = await db
    .update(schema.translationQaRuns)
    .set({
      status: "succeeded",
      segmentCount: (keyCountRow?.value ?? 0) * locales.length,
      findingCount: findingRows.length,
      errorCount,
      warningCount,
      summary: {
        byCheckType,
        bySeverity,
        byLocale,
        checkVersion: QA_CHECK_VERSION,
        skippedChecksByLocale: run.summary.skippedChecksByLocale ?? {},
        guidelineCheckHaltCode: run.summary.guidelineCheckHaltCode,
        guidelineChecksIncomplete: run.summary.guidelineChecksIncomplete,
        guidelineKnowledgeSkipped: run.summary.guidelineKnowledgeSkipped,
        ...(quality ? { quality } : {}),
        ...(estimation ? { estimation } : {}),
        ...(run.summary.estimationIncomplete ? { estimationIncomplete: true } : {}),
        ...(scoringPolicy.domain !== "general" ? { qualityDomain: scoringPolicy.domain } : {}),
        ...(scope ? { scope } : {}),
      },
      completedAt,
    })
    .where(
      and(
        eq(schema.translationQaRuns.id, input.runId),
        eq(schema.translationQaRuns.status, "running"),
      ),
    )
    .returning({ id: schema.translationQaRuns.id });

  if (updated.length === 0) {
    return { ok: true as const, alreadyCompleted: true as const };
  }

  // Older snapshots become fixed only after this run rechecked that check and
  // no longer finds it. Disabled policy checks were not rechecked, including
  // spelling turned off in policy. Skipped spelling was not rechecked either.
  // A guideline halt, a skipped batch, or a page that did not call the checker
  // because Knowledge was off leaves previous guideline findings open.
  const disabledCheckTypes = disabledQaCheckTypes(run.checkPolicy);
  const guidelineUnchecked = Boolean(
    run.summary.guidelineCheckHaltCode ||
    run.summary.guidelineChecksIncomplete ||
    run.summary.guidelineKnowledgeSkipped,
  );
  await db.execute(sql`update translation_qa_findings old set status = 'resolved', reviewed_at = ${completedAt}
      where old.organization_id = ${input.organizationId} and old.project_id = ${input.projectId}
      and old.run_id <> ${input.runId} and old.status = 'open'
      and not (${JSON.stringify(disabledCheckTypes)}::jsonb ? old.check_type)
      and not (old.check_type = 'spelling' and ${JSON.stringify(run.summary.skippedChecksByLocale ?? {})}::jsonb ? old.target_locale)
      and not (old.check_type = 'guideline' and ${guidelineUnchecked})
      and not (old.check_type = 'quality_estimate' and ${Boolean(run.summary.estimationIncomplete)})
      and ${scopedFindingFilter(scope)}
      and not exists (select 1 from translation_qa_findings current
          where current.run_id = ${input.runId} and current.translation_key_id = old.translation_key_id
          and current.target_locale = old.target_locale and current.check_type = old.check_type)`);
  // A narrowed scan is a workflow's check of its own work, not the project's scheduled scan: it
  // neither resets the schedule nor alerts QA managers.
  if (scope) {
    logger.info(
      { runId: input.runId, projectId: input.projectId, findingCount: findingRows.length },
      "scoped translation qa scan completed",
    );
    return { ok: true as const, alreadyCompleted: false as const };
  }
  await db
    .update(schema.projects)
    .set({ qaScanLastRunAt: completedAt })
    .where(
      and(
        eq(schema.projects.organizationId, input.organizationId),
        eq(schema.projects.id, input.projectId),
      ),
    );

  logger.info(
    {
      runId: input.runId,
      projectId: input.projectId,
      segmentCount: (keyCountRow?.value ?? 0) * locales.length,
      findingCount: findingRows.length,
    },
    "translation qa scan completed",
  );
  await notifyQaScanSucceeded(input.runId);

  return { ok: true as const, alreadyCompleted: false as const };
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
        checkPolicy: projectPolicy?.policy ?? DEFAULT_QA_POLICY,
        status: "running",
        createdByUserId: input.createdByUserId ?? null,
        summary: {
          ...emptyTranslationQaSummary(),
          ...(input.scope ? { scope: input.scope } : {}),
        },
        startedAt: new Date(),
      })
      .returning({ id: schema.translationQaRuns.id });

    if (!run) {
      return { ok: false, code: "project_not_found" };
    }
    return { ok: true, runId: run.id };
  } catch (error) {
    if (isUniqueViolation(error)) {
      return { ok: false, code: "scan_in_progress" };
    }
    throw error;
  }
}

async function loadNativeQaProject(input: {
  organizationId: string;
  projectId: string;
}): Promise<
  ({ ok: true } & NativeQaProject) | { ok: false; code: "project_not_native" | "project_not_found" }
> {
  const [project] = await db
    .select({
      id: schema.projects.id,
      source: schema.projects.source,
      sourceLocale: schema.projects.sourceLocale,
      targetLocales: schema.projects.targetLocales,
    })
    .from(schema.projects)
    .where(
      and(
        eq(schema.projects.organizationId, input.organizationId),
        eq(schema.projects.id, input.projectId),
      ),
    )
    .limit(1);

  if (!project) {
    return { ok: false, code: "project_not_found" };
  }
  if (project.source !== "native") {
    return { ok: false, code: "project_not_native" };
  }
  return {
    ok: true,
    id: project.id,
    sourceLocale: project.sourceLocale ?? "",
    targetLocales: project.targetLocales,
  };
}

async function loadRunningQaScan(runId: string) {
  const [run] = await db
    .select({
      id: schema.translationQaRuns.id,
      summary: schema.translationQaRuns.summary,
      checkPolicy: schema.translationQaRuns.checkPolicy,
    })
    .from(schema.translationQaRuns)
    .where(
      and(eq(schema.translationQaRuns.id, runId), eq(schema.translationQaRuns.status, "running")),
    )
    .limit(1);
  return run ?? null;
}

async function touchTranslationQaRun(runId: string) {
  await db
    .update(schema.translationQaRuns)
    .set({ updatedAt: new Date() })
    .where(
      and(eq(schema.translationQaRuns.id, runId), eq(schema.translationQaRuns.status, "running")),
    );
}

/** The project's target locales a scan checks: all of them, or those its scope names. */
function scopedLocales(
  projectLocales: readonly string[],
  scope: TranslationQaScanScope | undefined,
) {
  const locales = uniqueSortedLocales(projectLocales);
  if (!scope?.targetLocales || scope.targetLocales.length === 0) return locales;
  const wanted = new Set(scope.targetLocales);
  return locales.filter((locale) => wanted.has(locale));
}

async function loadQaScoringPolicy(input: { organizationId: string; projectId: string }) {
  const [projectRow] = await db
    .select({ policy: schema.projects.qaScoringPolicy })
    .from(schema.projects)
    .where(
      and(
        eq(schema.projects.organizationId, input.organizationId),
        eq(schema.projects.id, input.projectId),
      ),
    )
    .limit(1);
  return resolveQaScoringPolicy(projectRow?.policy);
}

/** Keys read per query when counting source words. */
const WORD_COUNT_PAGE_SIZE = 2_000;

/**
 * MQM score for a finished run, or undefined when the project does not score translations.
 * go-svc scores the run's findings; the web app counts the words, since only it segments
 * Chinese, Japanese and Thai text. A locale's score covers the source words of its checked,
 * visible keys that have a translation, counted with the source locale's rules (see
 * `countSourceWords`). Its total also counts the untranslated keys, so the page can show
 * completion apart from quality. A go-svc failure throws so the workflow step retries.
 */
async function scoreTranslationQaRun(input: {
  runId: string;
  organizationId: string;
  projectId: string;
  sourceLocale: string;
  scope: TranslationQaScanScope | undefined;
  locales: readonly string[];
}): Promise<TranslationQaQuality | undefined> {
  const wordCountByLocale: Record<string, number> = Object.fromEntries(
    input.locales.map((locale) => [locale, 0]),
  );
  const totalWordCountByLocale: Record<string, number> = { ...wordCountByLocale };
  let afterKeyId: string | null = null;
  for (;;) {
    const keys: Array<{ id: string; sourceText: string }> = await db
      .select({
        id: schema.projectTranslationKeys.id,
        sourceText: schema.projectTranslationKeys.sourceText,
      })
      .from(schema.projectTranslationKeys)
      .where(
        and(
          eq(schema.projectTranslationKeys.organizationId, input.organizationId),
          eq(schema.projectTranslationKeys.projectId, input.projectId),
          eq(schema.projectTranslationKeys.isHidden, false),
          scopedKeyFilter(input.scope),
          afterKeyId ? gt(schema.projectTranslationKeys.id, afterKeyId) : undefined,
        ),
      )
      .orderBy(asc(schema.projectTranslationKeys.id))
      .limit(WORD_COUNT_PAGE_SIZE);
    if (keys.length === 0) break;
    const translated =
      input.locales.length === 0
        ? []
        : await db
            .select({
              translationKeyId: schema.projectTranslations.translationKeyId,
              targetLocale: schema.projectTranslations.targetLocale,
            })
            .from(schema.projectTranslations)
            .where(
              and(
                inArray(
                  schema.projectTranslations.translationKeyId,
                  keys.map((key) => key.id),
                ),
                inArray(schema.projectTranslations.targetLocale, [...input.locales]),
                sql`btrim(${schema.projectTranslations.text}) <> ''`,
              ),
            );
    const translatedLocales = new Map<string, string[]>();
    for (const row of translated) {
      const locales = translatedLocales.get(row.translationKeyId) ?? [];
      locales.push(row.targetLocale);
      translatedLocales.set(row.translationKeyId, locales);
    }
    for (const key of keys) {
      const words = countSourceWords(key.sourceText, input.sourceLocale || "und");
      for (const locale of input.locales) totalWordCountByLocale[locale]! += words;
      for (const locale of translatedLocales.get(key.id) ?? []) {
        if (locale in wordCountByLocale) wordCountByLocale[locale]! += words;
      }
    }
    if (keys.length < WORD_COUNT_PAGE_SIZE) break;
    afterKeyId = keys[keys.length - 1]!.id;
  }
  const { quality } = await createGoSvcServerClient().qaReport.score({
    organizationId: input.organizationId,
    projectId: input.projectId,
    runId: input.runId,
    wordCountByLocale,
    totalWordCountByLocale,
  });
  return quality ?? undefined;
}

function roundAverage(value: number | null) {
  return value == null ? null : Math.round(value * 10) / 10;
}

/**
 * Current estimates of the run's translated segments: those whose stored score is for the
 * same source text, translation, domain and estimator version.
 */
async function summarizeQualityEstimates(input: {
  organizationId: string;
  projectId: string;
  scope: TranslationQaScanScope | undefined;
  locales: readonly string[];
  domain: QaDomain;
  threshold: number;
}): Promise<TranslationQaEstimationSummary> {
  const t = schema.projectTranslations;
  const k = schema.projectTranslationKeys;
  const e = schema.translationQualityEstimates;
  const rows =
    input.locales.length === 0
      ? []
      : await db
          .select({
            locale: t.targetLocale,
            segmentCount: sql<number>`count(*)::int`,
            estimatedCount: sql<number>`count(${e.id})::int`,
            scoreSum: sql<number>`coalesce(sum(${e.score}), 0)::int`,
            belowThresholdCount: sql<number>`(count(*) filter (where ${e.score} < ${input.threshold}))::int`,
          })
          .from(t)
          .innerJoin(k, eq(t.translationKeyId, k.id))
          .leftJoin(
            e,
            and(
              eq(e.translationId, t.id),
              sql`${e.sourceHash} = md5(${k.sourceText})`,
              sql`${e.targetHash} = md5(${t.text})`,
              eq(e.domain, input.domain),
              eq(e.estimatorVersion, QUALITY_ESTIMATOR_VERSION),
            ),
          )
          .where(
            and(
              eq(t.organizationId, input.organizationId),
              eq(t.projectId, input.projectId),
              eq(k.isHidden, false),
              inArray(t.targetLocale, [...input.locales]),
              sql`btrim(${t.text}) <> ''`,
              scopedKeyFilter(input.scope),
            ),
          )
          .groupBy(t.targetLocale);

  const byLocale: TranslationQaEstimationSummary["byLocale"] = {};
  let segmentCount = 0;
  let estimatedCount = 0;
  let scoreSum = 0;
  let belowThresholdCount = 0;
  for (const row of rows.toSorted((a, b) => a.locale.localeCompare(b.locale))) {
    byLocale[row.locale] = {
      segmentCount: row.segmentCount,
      estimatedCount: row.estimatedCount,
      averageScore: roundAverage(row.estimatedCount ? row.scoreSum / row.estimatedCount : null),
      belowThresholdCount: row.belowThresholdCount,
    };
    segmentCount += row.segmentCount;
    estimatedCount += row.estimatedCount;
    scoreSum += row.scoreSum;
    belowThresholdCount += row.belowThresholdCount;
  }
  return {
    threshold: input.threshold,
    domain: input.domain,
    segmentCount,
    estimatedCount,
    averageScore: roundAverage(estimatedCount ? scoreSum / estimatedCount : null),
    belowThresholdCount,
    byLocale,
  };
}

function scopedKeyFilter(scope: TranslationQaScanScope | undefined) {
  return scope?.repositorySourceFileId
    ? eq(schema.projectTranslationKeys.repositorySourceFileId, scope.repositorySourceFileId)
    : undefined;
}

/**
 * Keeps a scoped scan from resolving findings it did not recheck: those of other files or
 * languages stay open. Reads the `old` alias of the resolve query in `completeTranslationQaScan`.
 */
function scopedFindingFilter(scope: TranslationQaScanScope | undefined) {
  const conditions = [sql`true`];
  if (scope?.targetLocales && scope.targetLocales.length > 0) {
    conditions.push(
      sql`old.target_locale in (${sql.join(
        scope.targetLocales.map((locale) => sql`${locale}`),
        sql`, `,
      )})`,
    );
  }
  if (scope?.repositorySourceFileId) {
    conditions.push(sql`old.translation_key_id in (select k.id from project_translation_keys k
        where k.repository_source_file_id = ${scope.repositorySourceFileId})`);
  }
  return sql.join(conditions, sql` and `);
}

function uniqueSortedLocales(locales: readonly string[]) {
  return [...new Set(locales)].toSorted();
}

function disabledQaCheckTypes(policy: QaCheckPolicy | null | undefined) {
  const resolved = qaPolicyForAnyLocale(resolveQaPolicy(policy));
  return translationQaCheckTypes.filter((checkType) => !resolved[checkType].enabled);
}

function normalizeQaSpellcheckLocale(locale: string) {
  return locale.toLowerCase().replaceAll("_", "-");
}

function acceptedSpellcheckWordsByLocale(rows: readonly { locale: string; word: string }[]) {
  const wordsByLocale = new Map<string, string[]>();
  const seenByLocale = new Map<string, Set<string>>();
  for (const row of rows) {
    const locale = normalizeQaSpellcheckLocale(row.locale);
    let words = wordsByLocale.get(locale);
    let seen = seenByLocale.get(locale);
    if (!words || !seen) {
      words = [];
      seen = new Set();
      wordsByLocale.set(locale, words);
      seenByLocale.set(locale, seen);
    }
    if (seen.has(row.word)) continue;
    seen.add(row.word);
    words.push(row.word);
  }

  const accepted = new Map<string, string[]>();
  for (const [locale, words] of wordsByLocale) {
    accepted.set(locale, capResolvedSpellcheckWords(words));
  }
  return accepted;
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
