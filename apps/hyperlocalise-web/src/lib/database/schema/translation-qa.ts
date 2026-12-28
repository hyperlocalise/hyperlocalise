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
import { sql } from "drizzle-orm";
import {
  boolean,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import type {
  MqmDimension,
  MqmFindingOrigin,
  MqmSeverity,
  MqmSubcategory,
  QeAnnotatedError,
} from "@/packages/qa/setting-checks/mqm";

import type { GrammarMistake } from "@/lib/qa/grammar-mistake";

import { jobs } from "./jobs";
import { organizations, users } from "./organizations";
import { projects } from "./projects";
import { projectTranslationKeys, projectTranslations } from "./project-strings";

export type TranslationQaRunTrigger = "manual" | "scheduled";
/**
 * What started the scan. `trigger` stays manual or scheduled for scheduling and notifications;
 * this tells a person on the QA page apart from a visual workflow or an agent.
 */
export type TranslationQaRunSource = "manual" | "scheduled" | "workflow" | "agent";
export type TranslationQaRunStatus = "queued" | "running" | "succeeded" | "failed";
export type TranslationQaScanCadence = "off" | "daily";
export type TranslationQaSeverity = "error" | "warning";

export type TranslationQaSummary = {
  byCheckType: Record<string, number>;
  bySeverity: Record<string, number>;
  byLocale: Record<string, number>;
  skippedChecksByLocale?: Record<string, string[]>;
  checkVersion?: number;
  /** Set when guideline checks stop early; holds the go-svc error code only. */
  guidelineCheckHaltCode?: string;
  /** A segment or batch was skipped. Later batches still ran. */
  guidelineChecksIncomplete?: boolean;
  /** Knowledge was off or the entitlement read failed, so the checker was not called. */
  guidelineKnowledgeSkipped?: boolean;
  /** MQM score; present when the project scores translations. */
  quality?: import("@/packages/qa/setting-checks/qa-scoring").TranslationQaQuality;
  estimation?: import("@/packages/qa/following-scans/qa-report").TranslationQaEstimationSummary;
  estimationIncomplete?: boolean;
  /** The grammar check did not reach every string, so older grammar findings stay open. */
  grammarIncomplete?: boolean;
  qualityDomain?: import("@/packages/qa/setting-checks/quality-domains").QaDomain;
  /** Part of the project the scan checks; see `TranslationQaScanScope` in `lib/qa/types.ts`. */
  scope?: {
    repositorySourceFileId?: string;
    repositorySourceFileIds?: string[];
    translationKeyIds?: string[];
    targetLocales?: string[];
  };
  /**
   * Segments the checks could not run on, even one at a time. The rest of the scan published;
   * these segments have no findings from this run.
   */
  uncheckedSegmentCount?: number;
  /**
   * Segments go-svc checked one at a time, because the sandbox's QA CLI failed or the page was
   * retried. Their findings are complete. Absent when the CLI checked every page.
   */
  fallbackSegmentCount?: number;
  /** Reviewer decisions from earlier scans (ignores, reclassifications, marked errors) did not carry over. */
  carryIncomplete?: boolean;
  /** The MQM score could not be calculated. Findings are complete. */
  scoreUnavailable?: boolean;
  /**
   * Older findings this scan no longer finds are still open: closing them timed out at publish.
   * The recovery sweep retries it.
   */
  resolvePending?: boolean;
};

/** The part of a scan a run is in. Each phase only starts once the one before it finished. */
export type TranslationQaScanPhase = "checking" | "estimating" | "finalizing";

/**
 * Where a running scan has got to. Every step advances it in the same transaction as the
 * findings it writes, so a resumed workflow continues from here and a retried step that already
 * committed does not write twice.
 */
export type TranslationQaScanProgress = {
  phase: TranslationQaScanPhase;
  /** Key cursor of the next key page to check; null before the first. */
  afterKeyId: string | null;
  /** Set while the current key page still has guideline batches to run. */
  guidelineBatchOffset?: number;
  page: number;
  /** Translation cursor of the next quality-estimate page. */
  afterTranslationId: string | null;
  estimatePage: number;
  /** Source words of the checked keys, counted once per key as each page is checked. */
  sourceWordCount: number;
  /** Every key page was counted, so `sourceWordCount` covers the whole scan. */
  sourceWordsComplete?: boolean;
  /**
   * Source words of the checked keys that have a translation, per locale. The MQM score covers
   * these words; `sourceWordCount` is each locale's total. Missing on runs started before it
   * was counted.
   */
  translatedWordCountByLocale?: Record<string, number>;
};

/**
 * One background QA scan of a native project's stored translations.
 */
export const translationQaRuns = pgTable(
  "translation_qa_runs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    trigger: text("trigger").$type<TranslationQaRunTrigger>().notNull(),
    /** Runs from before this column read as manual; scheduled ones keep `trigger = 'scheduled'`. */
    source: text("source").$type<TranslationQaRunSource>().notNull().default("manual"),
    /** The thing that started it, such as the visual workflow run id. */
    sourceRef: text("source_ref"),
    checkPolicy: jsonb("check_policy")
      .$type<import("@/packages/qa/setting-checks/qa-policy").QaCheckPolicy>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    status: text("status").$type<TranslationQaRunStatus>().notNull().default("queued"),
    createdByUserId: uuid("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    segmentCount: integer("segment_count").notNull().default(0),
    findingCount: integer("finding_count").notNull().default(0),
    errorCount: integer("error_count").notNull().default(0),
    warningCount: integer("warning_count").notNull().default(0),
    summary: jsonb("summary").$type<TranslationQaSummary>().notNull(),
    errorCode: text("error_code"),
    errorMessage: text("error_message"),
    startedAt: timestamp("started_at", { withTimezone: true }),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdateFn(() => new Date()),
    /**
     * Identifies the workflow allowed to write to this run. Resuming a stuck scan rotates it, so
     * steps still running in the old workflow stop writing.
     */
    leaseId: uuid("lease_id"),
    /** Where the scan has got to; see `TranslationQaScanProgress`. Null on runs from before it. */
    progress: jsonb("progress").$type<TranslationQaScanProgress>(),
    /** Times the recovery sweep restarted this scan from its progress. */
    resumeCount: integer("resume_count").notNull().default(0),
  },
  (table) => [
    index("idx_translation_qa_runs_org_project_created").on(
      table.organizationId,
      table.projectId,
      table.createdAt,
    ),
    index("idx_translation_qa_runs_project_status").on(table.projectId, table.status),
    uniqueIndex("translation_qa_runs_one_running_per_project")
      .on(table.organizationId, table.projectId)
      .where(sql`${table.status} = 'running'`),
  ],
);

/**
 * A failing or warning check from a native QA scan.
 */
export const translationQaFindings = pgTable(
  "translation_qa_findings",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    runId: uuid("run_id")
      .notNull()
      .references(() => translationQaRuns.id, { onDelete: "cascade" }),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    translationKeyId: uuid("translation_key_id").references(() => projectTranslationKeys.id, {
      onDelete: "set null",
    }),
    translationId: uuid("translation_id").references(() => projectTranslations.id, {
      onDelete: "set null",
    }),
    sourcePath: text("source_path"),
    key: text("key").notNull(),
    targetLocale: text("target_locale").notNull(),
    checkType: text("check_type").notNull(),
    severity: text("severity").$type<TranslationQaSeverity>().notNull(),
    category: text("category").notNull(),
    status: text("status").$type<"open" | "ignored" | "resolved">().notNull().default("open"),
    ignoreReason: text("ignore_reason"),
    reviewedByUserId: uuid("reviewed_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    ruleVersion: integer("rule_version").notNull().default(1),
    message: text("message").notNull(),
    relatedTokens: jsonb("related_tokens").$type<string[]>().notNull().default([]),
    passageId: text("passage_id"),
    /** The guideline text the finding cites. Saved when someone asks to explain the finding. */
    passageText: text("passage_text"),
    reasoningAvailable: boolean("reasoning_available").notNull().default(false),
    sourceText: text("source_text").notNull(),
    targetText: text("target_text").notNull(),
    /**
     * Who raised the finding: an automatic check, the AI quality annotator, or a reviewer who
     * marked the error by hand.
     */
    origin: text("origin").$type<MqmFindingOrigin>().notNull().default("automatic"),
    /** MQM dimension. Null means the check type's default dimension. */
    mqmDimension: text("mqm_dimension").$type<MqmDimension>(),
    mqmSubcategory: text("mqm_subcategory").$type<MqmSubcategory>(),
    /** MQM severity. Null means the project's penalty for the check type. */
    mqmSeverity: text("mqm_severity").$type<MqmSeverity>(),
    /** Error span in `target_text`, as UTF-16 offsets. Null when the error has no span. */
    spanStart: integer("span_start"),
    spanEnd: integer("span_end"),
    /** Set when a reviewer changed the dimension, subcategory or severity. */
    classifiedByUserId: uuid("classified_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    classifiedAt: timestamp("classified_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    // One string's findings in one locale across runs, for its QA history. Also serves the key
    // foreign key's set null.
    index("idx_translation_qa_findings_key_locale_run").on(
      table.translationKeyId,
      table.targetLocale,
      table.runId,
    ),
    index("idx_translation_qa_findings_translation").on(table.translationId),
    // Also serves the findings list's order within a run, and lookups by run alone.
    index("idx_translation_qa_findings_run_locale").on(
      table.runId,
      table.targetLocale,
      table.key,
      table.id,
    ),
    index("idx_translation_qa_findings_run_check").on(table.runId, table.checkType),
    // A scan's finalize step matches its own findings to earlier runs' by segment and check.
    // These keep each match an index lookup instead of a scan of the project's history.
    index("idx_translation_qa_findings_run_segment").on(
      table.runId,
      table.translationKeyId,
      table.targetLocale,
      table.checkType,
    ),
    index("idx_translation_qa_findings_project_open")
      .on(table.projectId, table.translationKeyId, table.targetLocale, table.checkType)
      .where(sql`${table.status} = 'open'`),
    index("idx_translation_qa_findings_project_ignored")
      .on(table.projectId, table.translationKeyId, table.targetLocale, table.checkType)
      .where(sql`${table.status} = 'ignored'`),
    index("idx_translation_qa_findings_project_classified")
      .on(table.projectId, table.translationKeyId, table.targetLocale, table.checkType)
      .where(sql`${table.classifiedAt} is not null`),
  ],
);

/**
 * The latest AI quality estimate of one stored translation. A scan reuses it while the source
 * text, translation, domain and estimator version are unchanged, so unchanged segments are not
 * sent to the model again.
 */
export const translationQualityEstimates = pgTable(
  "translation_quality_estimates",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    translationId: uuid("translation_id")
      .notNull()
      .references(() => projectTranslations.id, { onDelete: "cascade" }),
    translationKeyId: uuid("translation_key_id")
      .notNull()
      .references(() => projectTranslationKeys.id, { onDelete: "cascade" }),
    targetLocale: text("target_locale").notNull(),
    /** 0–100. */
    score: integer("score").notNull(),
    reason: text("reason").notNull(),
    /** MQM errors the annotator marked in the translation. */
    errors: jsonb("errors").$type<QeAnnotatedError[]>().notNull().default([]),
    /** md5 of the source text and translation the score is for. */
    sourceHash: text("source_hash").notNull(),
    targetHash: text("target_hash").notNull(),
    domain: text("domain")
      .$type<import("@/packages/qa/setting-checks/quality-domains").QaDomain>()
      .notNull(),
    estimatorVersion: integer("estimator_version").notNull(),
    runId: uuid("run_id").references(() => translationQaRuns.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdateFn(() => new Date()),
  },
  (table) => [
    uniqueIndex("translation_quality_estimates_translation").on(table.translationId),
    index("idx_translation_quality_estimates_project_locale").on(
      table.projectId,
      table.targetLocale,
    ),
    // Cascade when a key is deleted.
    index("idx_translation_quality_estimates_translation_key").on(table.translationKeyId),
  ],
);

/**
 * The latest answer of the AI grammar check for one stored translation. A scan reuses it while the
 * source text, translation and check version are unchanged, so a daily scan pays only for strings
 * that changed.
 */
export const translationGrammarChecks = pgTable(
  "translation_grammar_checks",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    translationId: uuid("translation_id")
      .notNull()
      .references(() => projectTranslations.id, { onDelete: "cascade" }),
    /** Empty when the translation has no mistakes. */
    mistakes: jsonb("mistakes").$type<GrammarMistake[]>().notNull().default([]),
    /** md5 of the source text and translation the answer is for. */
    sourceHash: text("source_hash").notNull(),
    targetHash: text("target_hash").notNull(),
    checkVersion: integer("check_version").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdateFn(() => new Date()),
  },
  (table) => [
    uniqueIndex("translation_grammar_checks_translation").on(table.translationId),
    // Cascades when a workspace or project is deleted.
    index("idx_translation_grammar_checks_organization").on(table.organizationId),
    index("idx_translation_grammar_checks_project").on(table.projectId),
  ],
);

/**
 * A quality check of a sample of one finished job's strings in one language. The reviewer's task is
 * a `review` job, which has the reviewer, the status and the dates; this row has what only a sample
 * needs. The pass mark and the weights are copied from the project when the sample is made, so
 * changing them later does not change a result.
 */
export const qualitySamples = pgTable(
  "quality_samples",
  {
    jobId: text("job_id")
      .primaryKey()
      .references(() => jobs.id, { onDelete: "cascade" }),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    // The finished job the strings are from.
    checkedJobId: text("checked_job_id")
      .notNull()
      .references(() => jobs.id, { onDelete: "cascade" }),
    targetLocale: text("target_locale").notNull(),
    // The share of the job's strings that was picked at random, 1 to 100.
    percent: integer("percent").notNull(),
    passMark: numeric("pass_mark", { precision: 5, scale: 2 }).notNull(),
    severityPoints: jsonb("severity_points")
      .$type<Partial<Record<MqmSeverity, number>>>()
      .notNull()
      .default({}),
    dimensionWeights: jsonb("dimension_weights")
      .$type<Partial<Record<MqmDimension, number>>>()
      .notNull()
      .default({}),
    // Set when the reviewer finishes, and emptied again when more strings are added.
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    // The reviewer ended the check with strings left, because it could not pass any more.
    stoppedEarly: boolean("stopped_early").notNull().default(false),
    score: numeric("score", { precision: 5, scale: 2 }),
    passed: boolean("passed"),
    // What a manager did about a failed sample.
    outcome: text("outcome").$type<"sent_back" | "rest">(),
    actedAt: timestamp("acted_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("idx_quality_samples_checked_job").on(table.checkedJobId, table.targetLocale),
    index("idx_quality_samples_organization").on(table.organizationId),
    index("idx_quality_samples_project").on(table.projectId),
  ],
);

/** One string of a sample, with the texts as they were when it was picked. */
export const qualitySampleStrings = pgTable(
  "quality_sample_strings",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    jobId: text("job_id")
      .notNull()
      .references(() => qualitySamples.jobId, { onDelete: "cascade" }),
    // Empty once the string is deleted from the project. The result keeps its texts.
    translationKeyId: uuid("translation_key_id").references(() => projectTranslationKeys.id, {
      onDelete: "set null",
    }),
    // `random` strings give the score. `risky` ones have a low AI estimate and never change it.
    part: text("part").$type<"random" | "risky">().notNull(),
    position: integer("position").notNull(),
    words: integer("words").notNull(),
    sourceText: text("source_text").notNull(),
    targetText: text("target_text").notNull(),
    // The AI quality estimate, 0 to 100, of a risky string.
    estimate: integer("estimate"),
    checkedAt: timestamp("checked_at", { withTimezone: true }),
  },
  (table) => [
    uniqueIndex("quality_sample_strings_position").on(table.jobId, table.position),
    index("idx_quality_sample_strings_translation_key").on(table.translationKeyId),
  ],
);

/** An MQM error the reviewer marked in a string of a sample. */
export const qualitySampleErrors = pgTable(
  "quality_sample_errors",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    sampleStringId: uuid("sample_string_id")
      .notNull()
      .references(() => qualitySampleStrings.id, { onDelete: "cascade" }),
    mqmDimension: text("mqm_dimension").$type<MqmDimension>().notNull(),
    mqmSubcategory: text("mqm_subcategory").$type<MqmSubcategory>(),
    mqmSeverity: text("mqm_severity").$type<MqmSeverity>().notNull(),
    // UTF-16 offsets in the translation, or empty when the error is about the whole string.
    spanStart: integer("span_start"),
    spanEnd: integer("span_end"),
    comment: text("comment").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("idx_quality_sample_errors_string").on(table.sampleStringId, table.createdAt)],
);
