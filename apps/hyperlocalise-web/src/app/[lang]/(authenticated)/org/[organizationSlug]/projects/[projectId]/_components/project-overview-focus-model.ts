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
import type { ProjectLocaleProgressRow } from "@/api/routes/project/project.schema";
import type { ProjectSourceChanges } from "@/lib/go-svc/go-svc-project-api";
import type { JobEventRecord } from "@/lib/job-events/job-events-contract";

import { getJobTargetLocaleIds, type ApiJob } from "../../../jobs/_components/job-row";
import type { ContentSource } from "@/packages/projects/tracking-syncs/content-source";
import type { ProjectListRow } from "@/packages/projects/tracking-projects/project-list";

import {
  awaitingReviewStrings,
  awaitingReviewWords,
  hasUntranslatedWork,
  hasWorkAwaitingReview,
  isRetryQueued,
  type OverviewJob,
  untranslatedStrings,
  untranslatedWords,
  wordProgressTotals,
} from "./project-overview-languages-model";

export type QaAttention = {
  errorCount: number;
  /** Locales with QA errors, most issues first. */
  locales: readonly string[];
  /** The check type with the most findings, such as `placeholders`. */
  topCheckType: string | null;
};

export type AttentionItem =
  | { kind: "failed"; job: ApiJob }
  | { kind: "sync"; source: ContentSource }
  | { kind: "retry-queued"; job: ApiJob }
  | { kind: "review"; job: ApiJob }
  | { kind: "qa"; qa: QaAttention };

export type TmsStatus = "connected" | "disconnected";

export type ProjectOverviewFocus =
  | { kind: "setup" }
  | { kind: "tms"; status: TmsStatus }
  | { kind: "attention"; items: AttentionItem[]; heading: "needs-attention" | "updates" }
  | { kind: "agent-running"; jobs: ApiJob[] }
  | { kind: "agent-review"; jobs: ApiJob[] }
  | { kind: "source-updated"; changes: ProjectSourceChanges; locales: string[] }
  | { kind: "work-to-translate"; words: number; strings: number; locales: string[] }
  | { kind: "ready-to-review"; words: number; strings: number; locales: string[] }
  | { kind: "caught-up" };

export function isAgentJob(job: ApiJob) {
  return job.assigneeType === "agent";
}

/** Failures, retries and reviews that someone should act on, newest first. */
export function buildAttentionItems(
  jobs: readonly OverviewJob[],
  qa: QaAttention | null,
  syncs: readonly ContentSource[] = [],
): AttentionItem[] {
  const sorted = jobs.toSorted((left, right) => right.updatedAt.localeCompare(left.updatedAt));
  const items: AttentionItem[] = [];
  for (const job of sorted) {
    if (isRetryQueued(job)) items.push({ kind: "retry-queued", job });
  }
  for (const job of sorted) {
    if (job.status === "failed" && !job.failureSettled) items.push({ kind: "failed", job });
  }
  for (const job of sorted) {
    if (job.status === "waiting_for_review") items.push({ kind: "review", job });
  }
  if (qa && qa.errorCount > 0) items.push({ kind: "qa", qa });

  for (const source of syncs) {
    if (source.status === "failed") items.push({ kind: "sync", source });
  }

  const rank = { sync: 0, failed: 1, "retry-queued": 2, review: 3, qa: 4 } as const;
  return items.toSorted((left, right) => rank[left.kind] - rank[right.kind]);
}

/** The syncs that feed the whole project. An automation or a workflow tells about itself. */
export function projectSyncsOf(sources: readonly ContentSource[]): ContentSource[] {
  return sources.filter(
    (source) => source.setUpIn === "sync" || source.setUpIn === "github_integration",
  );
}

/** What people should know first. */
const SYNC_URGENCY = {
  failed: 0,
  needs_look: 1,
  running: 2,
  synced: 3,
  never: 4,
  skipped: 5,
  paused: 6,
} as const satisfies Record<ContentSource["status"], number>;

/** The one sync that speaks for all of them: the most urgent, and among those the latest. */
export function mostUrgentSync(syncs: readonly ContentSource[]): ContentSource | null {
  return (
    syncs
      .toSorted(
        (left, right) =>
          SYNC_URGENCY[left.status] - SYNC_URGENCY[right.status] ||
          (right.lastSyncedAt ?? "").localeCompare(left.lastSyncedAt ?? ""),
      )
      .at(0) ?? null
  );
}

/** A native project with no languages, or nothing imported and nothing run yet. */
export function needsProjectSetup(input: {
  project: Pick<ProjectListRow, "source" | "targetLocales" | "sourceLocaleLocked">;
  locales: readonly ProjectLocaleProgressRow[];
  localesLoaded: boolean;
  jobs: readonly ApiJob[];
}) {
  if (input.project.source !== "native") return false;
  if (input.project.targetLocales.length === 0) return true;
  if (input.project.sourceLocaleLocked) return false;
  return (
    input.localesLoaded &&
    input.jobs.length === 0 &&
    wordProgressTotals(input.locales).total === 0 &&
    input.locales.every((row) => row.phrases.total === 0)
  );
}

/**
 * The languages where the last sync's or upload's strings still need work, those without a
 * translation first. Empty when the source did not change, and for a project's first import, whose
 * strings are simply ready to translate.
 */
export function sourceChangePendingLocales(changes: ProjectSourceChanges | null): string[] {
  if (!changes || changes.strings === 0 || changes.firstImport) return [];
  const untranslated = changes.locales.filter((row) => row.untranslatedStrings > 0);
  const outdated = changes.locales.filter(
    (row) => row.untranslatedStrings === 0 && row.outdatedStrings > 0,
  );
  return [...untranslated, ...outdated].map((row) => row.locale);
}

export function deriveProjectOverviewFocus(input: {
  project: ProjectListRow;
  jobs: readonly OverviewJob[];
  locales: readonly ProjectLocaleProgressRow[];
  localesLoaded: boolean;
  qa: QaAttention | null;
  needsTmsReconnect: boolean;
  /** Null while it loads, and for TMS projects. */
  sourceChanges?: ProjectSourceChanges | null;
  /** The syncs that feed the whole project. */
  syncs?: readonly ContentSource[];
}): ProjectOverviewFocus {
  const { project, jobs, locales } = input;
  if (project.source === "external_tms") {
    return { kind: "tms", status: input.needsTmsReconnect ? "disconnected" : "connected" };
  }
  if (needsProjectSetup(input)) return { kind: "setup" };

  const agentReviews = jobs.filter((job) => job.status === "waiting_for_review" && isAgentJob(job));
  const attention = buildAttentionItems(
    // Agent proposals have their own panel unless something else also needs someone.
    jobs,
    input.qa,
    input.syncs,
  );
  const blocking = attention.filter(
    (item) =>
      item.kind === "sync" ||
      item.kind === "failed" ||
      item.kind === "qa" ||
      (item.kind === "review" && !isAgentJob(item.job)),
  );
  if (blocking.length > 0) {
    return { kind: "attention", items: attention, heading: "needs-attention" };
  }
  const running = jobs.filter(
    (job) => isAgentJob(job) && (job.status === "running" || job.status === "queued"),
  );
  if (attention.some((item) => item.kind === "retry-queued")) {
    return { kind: "attention", items: attention, heading: "updates" };
  }
  if (running.length > 0) return { kind: "agent-running", jobs: running };
  if (agentReviews.length > 0) return { kind: "agent-review", jobs: agentReviews };

  const changes = input.sourceChanges ?? null;
  const pendingLocales = sourceChangePendingLocales(changes);
  if (changes && pendingLocales.length > 0) {
    return { kind: "source-updated", changes, locales: pendingLocales };
  }

  const remaining = locales.filter(hasUntranslatedWork);
  if (remaining.length > 0) {
    return {
      kind: "work-to-translate",
      words: remaining.reduce((sum, row) => sum + untranslatedWords(row), 0),
      strings: remaining.reduce((sum, row) => sum + untranslatedStrings(row), 0),
      locales: remaining.map((row) => row.locale),
    };
  }
  // Everything is translated, but not everything is approved yet.
  const awaiting = locales.filter(hasWorkAwaitingReview);
  if (awaiting.length > 0) {
    return {
      kind: "ready-to-review",
      words: awaiting.reduce((sum, row) => sum + awaitingReviewWords(row), 0),
      strings: awaiting.reduce((sum, row) => sum + awaitingReviewStrings(row), 0),
      locales: awaiting.map((row) => row.locale),
    };
  }
  return { kind: "caught-up" };
}

export type JobProgressSummary = {
  translated: number;
  total: number;
  /** Per locale, from the latest `locale_progress` event of the latest run. */
  byLocale: ReadonlyMap<string, { translated: number; total: number }>;
};

/** Sums the latest `locale_progress` per job and locale. Events of older runs are ignored. */
export function summarizeJobProgress(
  eventsByJob: ReadonlyArray<readonly JobEventRecord[]>,
): JobProgressSummary {
  const byLocale = new Map<string, { translated: number; total: number }>();
  for (const events of eventsByJob) {
    const latestRun = events
      .toSorted((left, right) => right.createdAt.localeCompare(left.createdAt))
      .find((event) => event.workflowRunId)?.workflowRunId;
    const latestByLocale = new Map<string, { translated: number; total: number; at: string }>();
    for (const event of events) {
      if (event.type !== "locale_progress" || !event.locale) continue;
      if (latestRun && event.workflowRunId && event.workflowRunId !== latestRun) continue;
      const current = latestByLocale.get(event.locale);
      if (!current || event.createdAt > current.at) {
        latestByLocale.set(event.locale, {
          translated: event.payload.translatedCount,
          // Strings left for people are not the job's to finish.
          total: event.payload.totalCount - (event.payload.heldCount ?? 0),
          at: event.createdAt,
        });
      }
    }
    for (const [locale, progress] of latestByLocale) {
      const sum = byLocale.get(locale) ?? { translated: 0, total: 0 };
      byLocale.set(locale, {
        translated: sum.translated + progress.translated,
        total: sum.total + progress.total,
      });
    }
  }
  let translated = 0;
  let total = 0;
  for (const value of byLocale.values()) {
    translated += value.translated;
    total += value.total;
  }
  return { translated, total, byLocale };
}

/**
 * The languages of a job that did not finish: those whose latest outcome, in any of its runs, is
 * not `locale_completed`. go-svc works out the same list when it retries them.
 */
export function remainingJobLocales(
  targetLocales: readonly string[],
  events: readonly JobEventRecord[],
): string[] {
  const finished = new Map<string, boolean>();
  for (const event of events.toSorted((left, right) =>
    left.createdAt.localeCompare(right.createdAt),
  )) {
    if (!event.locale) continue;
    if (event.type === "locale_completed") finished.set(event.locale, true);
    if (event.type === "locale_failed") finished.set(event.locale, false);
  }
  return targetLocales.filter((locale) => !finished.get(locale));
}

/** A file's name without its folders. */
export function sourceFileName(sourcePath: string) {
  return sourcePath.split("/").at(-1) || sourcePath;
}

/** Distinct source files the jobs work on, for "3 files". */
export function jobSourceFiles(jobs: readonly ApiJob[]): string[] {
  const files = new Set<string>();
  for (const job of jobs) {
    const name = job.sourceFilename ?? job.sourcePath;
    if (name) files.add(name);
  }
  return [...files];
}

export function jobLocales(jobs: readonly ApiJob[]): string[] {
  return [...new Set(jobs.flatMap((job) => getJobTargetLocaleIds(job)))];
}
