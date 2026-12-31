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
import { and, asc, eq, gt, inArray, sql } from "drizzle-orm";

import { db, schema, type DatabaseTransaction } from "@/lib/database/client";
import type { TranslationQaSummary } from "@/lib/database/schema/translation-qa";
import { createGoSvcServerClient } from "@/lib/go-svc/go-svc-server-client";
import { createLogger, serializeErrorForLog } from "@/lib/log";

import type { TranslationQaPublishResult } from "./qa-scan-driver";
import {
  DEFAULT_QA_POLICY,
  qaPolicyForAnyLocale,
  resolveQaPolicy,
  type QaCheckPolicy,
} from "@/packages/qa/setting-checks/qa-policy";
import { notifyQaScanSucceeded } from "./qa-scan-notifications";
import {
  commitTranslationQaScanStep,
  loadTranslationQaScanRun,
  uncheckedKeysOf,
} from "./qa-scan-progress";
import {
  disabledQaCheckTypes,
  loadNativeQaProject,
  loadQaScoringPolicy,
  roundAverage,
  scopedFindingFilter,
  scopedKeyFilter,
  scopedLocales,
} from "./qa-scan-shared";
import { countSourceWords } from "@/packages/qa/setting-checks/qa-scoring";
import {
  effectiveEstimationThreshold,
  type QaDomain,
} from "@/packages/qa/setting-checks/quality-domains";
import { QUALITY_ESTIMATOR_VERSION } from "./quality-estimation";
import { QA_CHECK_VERSION } from "./scan-segment-validation";
import type { TranslationQaScanScope } from "./types";
import type {
  TranslationQaCheckType,
  TranslationQaSeverity,
} from "@/packages/qa/setting-checks/qa-check";
import type { TranslationQaEstimationSummary } from "@/packages/qa/following-scans/qa-report";

const logger = createLogger("translation-qa-scan-finalize");

/**
 * Longest any one finalize statement may run. A slow plan then fails its step, and the scan
 * publishes without that extra, instead of holding the database.
 */
export const FINALIZE_STATEMENT_TIMEOUT_MS = 2 * 60 * 1000;
/** Keys read per query when counting source words. */
const WORD_COUNT_PAGE_SIZE = 2_000;

type FinalizeInput = {
  runId: string;
  organizationId: string;
  projectId: string;
  /** Undefined skips the lease check, for direct callers. */
  leaseId?: string | null;
};

async function setStatementTimeout(tx: DatabaseTransaction) {
  await tx.execute(sql.raw(`set local statement_timeout = ${FINALIZE_STATEMENT_TIMEOUT_MS}`));
}

/**
 * Carries reviewers' work from earlier scans onto this one: open errors a reviewer marked by
 * hand, MQM reclassifications and ignores. Only findings of published scans count, so a stopped
 * or failed scan's leftovers never come back. Each statement starts from this run's findings and
 * looks up earlier matches by segment and check through the partial indexes on
 * `translation_qa_findings`, so the cost follows the size of this run, not the project's
 * history. One transaction keeps a retried step from carrying twice.
 */
export async function carryTranslationQaReviewWork(input: FinalizeInput) {
  const run = await loadTranslationQaScanRun(input.runId, input.leaseId);
  if (!run) return;
  const project = await loadNativeQaProject(input);
  if (!project.ok) return;
  const scope = run.summary.scope;
  const locales = scopedLocales(project.targetLocales, scope);

  await db.transaction(async (tx) => {
    await setStatementTimeout(tx);

    // Errors a reviewer marked by hand carry into this scan while the source and translation
    // are unchanged. Once either changes the error is not copied, so the resolve step closes it
    // and the segment goes back to the review queue.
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
        join translation_qa_runs pr on pr.id = old.run_id and pr.status = 'succeeded'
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
          and exists (select 1 from translation_qa_runs pr
            where pr.id = p.run_id and pr.status = 'succeeded')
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
          and exists (select 1 from translation_qa_runs pr
            where pr.id = p.run_id and pr.status = 'succeeded')
          order by p.reviewed_at desc nulls last
          limit 1
        ) p
        where cur.run_id = ${input.runId} and cur.status <> 'ignored'
      ) previous
      where f.id = previous.id`);
  });

  if (run.summary.carryIncomplete) {
    await clearSummaryFlag(input, "carryIncomplete");
  }
}

async function clearSummaryFlag(input: FinalizeInput, flag: keyof TranslationQaSummary) {
  await commitTranslationQaScanStep(input, async (_tx, state) => {
    const { [flag]: _cleared, ...summary } = state.summary;
    return { progress: state.progress, summary: summary as TranslationQaSummary, value: undefined };
  });
}

/**
 * Source words of the scan's visible keys per locale, read from the keys when pages did not
 * count them: every key for the total, and the keys with a translation for the score.
 */
async function countScanSourceWords(input: {
  organizationId: string;
  projectId: string;
  sourceLocale: string;
  scope: TranslationQaScanScope | undefined;
  locales: readonly string[];
}) {
  const translatedWordCountByLocale: Record<string, number> = Object.fromEntries(
    input.locales.map((locale) => [locale, 0]),
  );
  let sourceWords = 0;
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
    const wordsByKey = new Map(
      keys.map((key) => [key.id, countSourceWords(key.sourceText, input.sourceLocale || "und")]),
    );
    for (const words of wordsByKey.values()) sourceWords += words;
    for (const row of translated) {
      if (row.targetLocale in translatedWordCountByLocale) {
        translatedWordCountByLocale[row.targetLocale]! += wordsByKey.get(row.translationKeyId) ?? 0;
      }
    }
    if (keys.length < WORD_COUNT_PAGE_SIZE) break;
    afterKeyId = keys[keys.length - 1]!.id;
  }
  return { sourceWords, translatedWordCountByLocale };
}

/**
 * Asks go-svc for the run's MQM score and stores it on the summary. go-svc scores the findings;
 * the web app counts the words, since only it segments Chinese, Japanese and Thai text. A
 * locale's score covers the source words of its checked, visible keys that have a translation,
 * counted with the source locale's rules (see `countSourceWords`); its total also counts the
 * untranslated keys, so completion shows apart from quality. Pages count both as they go, so
 * this only reads the keys for a run that started before that. A go-svc failure throws: the
 * step retries, then the scan publishes without a score.
 */
export async function scoreTranslationQaRunForPublish(input: FinalizeInput) {
  const run = await loadTranslationQaScanRun(input.runId, input.leaseId);
  if (!run) return;
  const scoringPolicy = await loadQaScoringPolicy(input);
  if (!scoringPolicy.enabled) return;
  const project = await loadNativeQaProject(input);
  if (!project.ok) return;
  const scope = run.summary.scope;
  const locales = scopedLocales(project.targetLocales, scope);
  const counted =
    run.progress.sourceWordsComplete && run.progress.translatedWordCountByLocale
      ? {
          sourceWords: run.progress.sourceWordCount,
          translatedWordCountByLocale: run.progress.translatedWordCountByLocale,
        }
      : await countScanSourceWords({
          ...input,
          sourceLocale: project.sourceLocale,
          scope,
          locales,
        });
  const { quality } = await createGoSvcServerClient().qaReport.score({
    organizationId: input.organizationId,
    projectId: input.projectId,
    runId: input.runId,
    wordCountByLocale: Object.fromEntries(
      locales.map((locale) => [locale, counted.translatedWordCountByLocale[locale] ?? 0]),
    ),
    totalWordCountByLocale: Object.fromEntries(
      locales.map((locale) => [locale, counted.sourceWords]),
    ),
  });
  await commitTranslationQaScanStep(input, async (_tx, state) => {
    const { scoreUnavailable: _cleared, quality: _previous, ...summary } = state.summary;
    return {
      progress: state.progress,
      summary: { ...summary, ...(quality ? { quality } : {}) } as TranslationQaSummary,
      value: undefined,
    };
  });
}

/** Stores the quality-estimate summary when the run's policy estimates quality. */
export async function summarizeTranslationQaEstimates(input: FinalizeInput) {
  const run = await loadTranslationQaScanRun(input.runId, input.leaseId);
  if (!run) return;
  const policy = qaPolicyForAnyLocale(resolveQaPolicy(run.checkPolicy ?? DEFAULT_QA_POLICY));
  if (!policy.quality_estimate.enabled) return;
  const project = await loadNativeQaProject(input);
  if (!project.ok) return;
  const scoringPolicy = await loadQaScoringPolicy(input);
  const scope = run.summary.scope;
  const estimation = await summarizeQualityEstimates({
    organizationId: input.organizationId,
    projectId: input.projectId,
    scope,
    locales: scopedLocales(project.targetLocales, scope),
    domain: scoringPolicy.domain,
    threshold: effectiveEstimationThreshold(scoringPolicy),
  });
  await commitTranslationQaScanStep(input, async (_tx, state) => ({
    progress: state.progress,
    summary: { ...state.summary, estimation },
    value: undefined,
  }));
}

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

export type SupersededFindingsContext = {
  runId: string;
  organizationId: string;
  projectId: string;
  completedAt: Date;
  checkPolicy: QaCheckPolicy | null;
  summary: TranslationQaSummary;
  /** Keys this run could not check, or "all" when too many to list. */
  uncheckedKeys: string[] | "all";
};

/**
 * Closes older findings this run rechecked and no longer finds. Only findings of published
 * scans count. Left open: checks the policy turned off, spelling a locale skipped, guideline
 * checks that halted, were incomplete or did not run because Knowledge was off, estimates and
 * grammar checks that did not finish, checks outside a scoped scan, and keys this run could not check.
 */
export async function resolveSupersededTranslationQaFindings(
  executor: Pick<DatabaseTransaction, "execute">,
  context: SupersededFindingsContext,
) {
  if (context.uncheckedKeys === "all") {
    return;
  }
  const { summary } = context;
  const disabledCheckTypes = disabledQaCheckTypes(context.checkPolicy);
  const guidelineUnchecked = Boolean(
    summary.guidelineCheckHaltCode ||
    summary.guidelineChecksIncomplete ||
    summary.guidelineKnowledgeSkipped,
  );
  const uncheckedKeysFilter =
    context.uncheckedKeys.length > 0
      ? sql`and old.translation_key_id not in (${sql.join(
          context.uncheckedKeys.map((keyId) => sql`${keyId}`),
          sql`, `,
        )})`
      : sql``;
  await executor.execute(sql`update translation_qa_findings old set status = 'resolved',
        reviewed_at = ${context.completedAt}
      where old.project_id = ${context.projectId} and old.status = 'open'
      and old.organization_id = ${context.organizationId}
      and old.run_id <> ${context.runId}
      and exists (select 1 from translation_qa_runs pr
        where pr.id = old.run_id and pr.status = 'succeeded')
      and not (${JSON.stringify(disabledCheckTypes)}::jsonb ? old.check_type)
      and not (old.check_type = 'spelling' and ${JSON.stringify(summary.skippedChecksByLocale ?? {})}::jsonb ? old.target_locale)
      and not (old.check_type = 'guideline' and ${guidelineUnchecked})
      and not (old.check_type = 'quality_estimate' and ${Boolean(summary.estimationIncomplete)})
      and not (old.check_type = 'grammar' and ${Boolean(summary.grammarIncomplete)})
      and ${scopedFindingFilter(summary.scope)}
      ${uncheckedKeysFilter}
      and not exists (select 1 from translation_qa_findings current
          where current.run_id = ${context.runId} and current.translation_key_id = old.translation_key_id
          and current.target_locale = old.target_locale and current.check_type = old.check_type)`);
}

/**
 * Publishes the run: counts its findings, marks it succeeded, closes older findings it no
 * longer finds and stamps the project's last scan, all in one transaction, so a crash leaves
 * either nothing or everything done. Closing older findings runs in a savepoint: if it times
 * out the run still publishes, flagged `resolvePending`, and the recovery sweep retries it.
 */
export async function publishTranslationQaRun(
  input: FinalizeInput,
): Promise<TranslationQaPublishResult> {
  const project = await loadNativeQaProject(input);
  const scoringPolicy = await loadQaScoringPolicy(input);
  return db.transaction(async (tx) => {
    await setStatementTimeout(tx);
    const locked = await tx.execute<{
      status: string;
      lease_id: string | null;
      summary: TranslationQaSummary;
      progress: import("@/lib/database/schema/translation-qa").TranslationQaScanProgress | null;
      check_policy: QaCheckPolicy | null;
    }>(sql`select status, lease_id, summary, progress, check_policy from translation_qa_runs
      where id = ${input.runId} for update`);
    const run = locked.rows[0];
    if (!run || run.status !== "running") {
      logger.info(
        { runId: input.runId, projectId: input.projectId },
        "translation qa scan already completed",
      );
      return { ok: true as const, alreadyCompleted: true };
    }
    if (input.leaseId !== undefined && run.lease_id !== input.leaseId) {
      return { ok: false as const, stopped: true as const };
    }
    if (!project.ok) {
      throw new Error(project.code);
    }

    const scope = run.summary.scope;
    const locales = scopedLocales(project.targetLocales, scope);
    const [keyCountRow] = await tx
      .select({ value: sql<number>`count(*)::int` })
      .from(schema.projectTranslationKeys)
      .where(
        and(
          eq(schema.projectTranslationKeys.organizationId, input.organizationId),
          eq(schema.projectTranslationKeys.projectId, input.projectId),
          eq(schema.projectTranslationKeys.isHidden, false),
          scopedKeyFilter(scope),
        ),
      );
    const groups = await tx
      .select({
        checkType: schema.translationQaFindings.checkType,
        severity: schema.translationQaFindings.severity,
        targetLocale: schema.translationQaFindings.targetLocale,
        count: sql<number>`count(*)::int`,
      })
      .from(schema.translationQaFindings)
      .where(eq(schema.translationQaFindings.runId, input.runId))
      .groupBy(
        schema.translationQaFindings.checkType,
        schema.translationQaFindings.severity,
        schema.translationQaFindings.targetLocale,
      );

    const byCheckType: Partial<Record<TranslationQaCheckType, number>> = {};
    const bySeverity: Partial<Record<TranslationQaSeverity, number>> = {};
    const byLocale: Record<string, number> = {};
    let findingCount = 0;
    let errorCount = 0;
    for (const group of groups) {
      const checkType = group.checkType as TranslationQaCheckType;
      const severity = group.severity as TranslationQaSeverity;
      byCheckType[checkType] = (byCheckType[checkType] ?? 0) + group.count;
      bySeverity[severity] = (bySeverity[severity] ?? 0) + group.count;
      byLocale[group.targetLocale] = (byLocale[group.targetLocale] ?? 0) + group.count;
      findingCount += group.count;
      if (severity === "error") errorCount += group.count;
    }

    const completedAt = new Date();
    const { resolvePending: _previous, ...previousSummary } = run.summary;
    const summary: TranslationQaSummary = {
      ...previousSummary,
      byCheckType,
      bySeverity,
      byLocale,
      checkVersion: QA_CHECK_VERSION,
      skippedChecksByLocale: run.summary.skippedChecksByLocale ?? {},
      ...(scoringPolicy.domain !== "general" ? { qualityDomain: scoringPolicy.domain } : {}),
    };
    try {
      await tx.transaction(async (savepoint) =>
        resolveSupersededTranslationQaFindings(savepoint, {
          runId: input.runId,
          organizationId: input.organizationId,
          projectId: input.projectId,
          completedAt,
          checkPolicy: run.check_policy,
          summary,
          uncheckedKeys: uncheckedKeysOf(run.progress),
        }),
      );
    } catch (error) {
      summary.resolvePending = true;
      logger.warn(
        { runId: input.runId, projectId: input.projectId, err: serializeErrorForLog(error) },
        "translation qa scan published before older findings were closed",
      );
    }

    await tx
      .update(schema.translationQaRuns)
      .set({
        status: "succeeded",
        segmentCount: (keyCountRow?.value ?? 0) * locales.length,
        findingCount,
        errorCount,
        warningCount: findingCount - errorCount,
        summary,
        completedAt,
      })
      .where(eq(schema.translationQaRuns.id, input.runId));

    // A narrowed scan is a workflow's check of its own work, not the project's scheduled scan:
    // it neither resets the schedule nor alerts QA managers.
    if (!scope) {
      await tx
        .update(schema.projects)
        .set({ qaScanLastRunAt: completedAt })
        .where(
          and(
            eq(schema.projects.organizationId, input.organizationId),
            eq(schema.projects.id, input.projectId),
          ),
        );
    }
    logger.info(
      {
        runId: input.runId,
        projectId: input.projectId,
        scoped: Boolean(scope),
        findingCount,
        resolvePending: Boolean(summary.resolvePending),
      },
      "translation qa scan published",
    );
    return { ok: true as const, alreadyCompleted: false };
  });
}

/** Alerts QA managers about a published project-wide scan. Scoped scans alert no one. */
export async function notifyTranslationQaScanPublished(input: { runId: string }) {
  const [run] = await db
    .select({ summary: schema.translationQaRuns.summary })
    .from(schema.translationQaRuns)
    .where(eq(schema.translationQaRuns.id, input.runId))
    .limit(1);
  if (!run || run.summary.scope) return;
  await notifyQaScanSucceeded(input.runId);
}
