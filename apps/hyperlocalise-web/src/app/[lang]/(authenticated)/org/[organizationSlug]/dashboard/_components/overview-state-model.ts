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
import type { QaAttention } from "@/packages/qa/following-scans/qa-attention";
import {
  resolveDefaultJobContentEditorQueueFilter,
  type JobContentEditorTarget,
} from "@/lib/projects/job-content-editor-routing";
import { getDueUrgency } from "@/lib/time-zone/due-urgency";
import { isWaitingTask } from "@/lib/projects/jobs/person-task";
import type { ProjectLocaleProgressRow } from "@/lib/projects/locale-progress/project-locale-progress";
import type {
  OverviewOpenWork,
  OverviewRisk,
  OverviewRiskGroup,
  OverviewRiskKind,
  OverviewRisks,
  OverviewSummary,
  OverviewWorkload,
} from "@/lib/workspace/overview-snapshot-model";

import type { JobRow } from "../../jobs/_components/job-row";
import {
  buildJobContentEditorHref,
  buildJobDetailHref,
  compareJobsDueSoonestFirst,
  jobDueDate,
} from "../../jobs/_components/jobs-view-helpers";
import { isClosedJobStatus } from "@/packages/jobs/tracking-jobs/job-status";
import { isStaleJob } from "@/packages/jobs/tracking-jobs/my-jobs-sections";

export const OVERVIEW_ATTENTION_LIMIT = 3;
export const OVERVIEW_ASSIGNMENT_LIMIT = 3;
/** Above this many projects the page does not claim that everything is reviewed. */
export const OVERVIEW_COMPLETION_PROJECT_LIMIT = 12;

/** What the person's role lets them see and do on the overview. */
export type OverviewViewer = {
  /** Translators and reviewers: their own work comes before the team's. */
  isContributor: boolean;
  canManageJobs: boolean;
  canCreateProject: boolean;
  canAddContent: boolean;
  canInviteMembers: boolean;
};

export type OverviewLoadState = { isLoading: boolean; isError: boolean };
export type OverviewLoadable<T> = OverviewLoadState & { data: T | undefined };

export type OverviewWork = {
  openJobCount: number;
  projectCount: number;
  nextDueAt: string | null;
};

export type OverviewSetupStepId = "project" | "content" | "teammates";
export type OverviewSetupStep = { id: OverviewSetupStepId; done: boolean };

export type OverviewMode =
  /** Not known yet. The team's numbers are held back from someone who may get their own. */
  | { kind: "loading"; holdMetrics: boolean }
  | { kind: "setup"; steps: OverviewSetupStep[]; firstProjectId: string | null }
  | {
      kind: "personal";
      assignments: JobRow[];
      /** Some of the person's work could not be loaded, so the counts may be low. */
      isPartial: boolean;
      /** A list was full, so there may be more assignments than these. */
      isCapped: boolean;
      /** The latest refresh failed, so these are the assignments from before it. */
      isOutdated: boolean;
    }
  | { kind: "attention"; risks: OverviewRiskGroup; projectCount: number | null }
  | { kind: "caught_up"; languageCount: number }
  | { kind: "default"; work: OverviewWork | null; attentionFailed: boolean };

// --- Work of connected projects, read live from the provider ---

function isOpenJob(job: Pick<JobRow, "status">) {
  return !isClosedJobStatus(job.status) && job.status !== "failed";
}

function earliest(dates: readonly (string | null)[]): string | null {
  let first: string | null = null;
  for (const date of dates) {
    if (!date || Number.isNaN(Date.parse(date))) continue;
    if (first === null || Date.parse(date) < Date.parse(first)) first = date;
  }
  return first;
}

export function openWorkFromJobs(jobs: readonly JobRow[], now: number): OverviewOpenWork {
  const open = jobs.filter(isOpenJob);
  return {
    openJobCount: open.length,
    projectIds: [...new Set(open.flatMap((job) => (job.projectId ? [job.projectId] : [])))],
    nextDueAt: earliest(
      open.map(jobDueDate).filter((due) => due !== null && Date.parse(due) >= now),
    ),
  };
}

const RISK_ORDER: Record<OverviewRiskKind, number> = {
  delivery_failed: 0,
  overdue: 1,
  job_failed: 2,
  due_soon: 3,
};

function compareRisks(a: OverviewRisk, b: OverviewRisk) {
  const byKind = RISK_ORDER[a.kind] - RISK_ORDER[b.kind];
  if (byKind !== 0) return byKind;
  if (a.dueAt === b.dueAt) return 0;
  if (!a.dueAt) return 1;
  if (!b.dueAt) return -1;
  return Date.parse(a.dueAt) - Date.parse(b.dueAt);
}

function riskKindOfJob(job: JobRow, now: number): OverviewRiskKind | null {
  if (job.status === "failed") return "job_failed";
  if (!isOpenJob(job)) return null;
  const urgency = getDueUrgency(jobDueDate(job), now);
  if (urgency === "overdue") return "overdue";
  return urgency === "soon" ? "due_soon" : null;
}

export function risksFromJobs(
  organizationSlug: string,
  jobs: readonly JobRow[],
  now: number,
): OverviewRiskGroup {
  const risks = jobs.flatMap((job): OverviewRisk[] => {
    const kind = riskKindOfJob(job, now);
    if (!kind) return [];
    return [
      {
        id: job.id,
        source: "job",
        kind,
        title: job.externalTitle?.trim()
          ? { kind: "text", text: job.externalTitle.trim() }
          : { kind: "id", id: job.id },
        projectId: job.projectId,
        projectName: job.projectName,
        jobKind: job.kind,
        status: job.status,
        targetLocales:
          job.externalTargetLocales ?? (job.reviewTargetLocale ? [job.reviewTargetLocale] : []),
        owners: job.externalAssignedUsers ?? [],
        assignedToAgent: false,
        dueAt: jobDueDate(job),
        href: buildJobDetailHref(organizationSlug, job.projectId, job.id),
      },
    ];
  });
  return { total: risks.length, items: risks.toSorted(compareRisks) };
}

/** Live provider jobs, once loaded, replace what was last stored about connected projects. */
export function mergeOverviewRisks(
  stored: OverviewRisks,
  liveConnected?: OverviewRiskGroup,
): OverviewRiskGroup {
  const connected = liveConnected ?? stored.connected;
  return {
    total: stored.native.total + connected.total,
    items: [...stored.native.items, ...connected.items]
      .toSorted(compareRisks)
      .slice(0, OVERVIEW_ATTENTION_LIMIT),
  };
}

export function mergeOverviewWork(
  summary: OverviewSummary,
  liveConnected?: OverviewOpenWork,
): OverviewWork {
  const connected = liveConnected ?? summary.connected;
  return {
    openJobCount: summary.native.openJobCount + connected.openJobCount,
    projectCount: new Set([...summary.native.projectIds, ...connected.projectIds]).size,
    nextDueAt: earliest([summary.native.nextDueAt, connected.nextDueAt]),
  };
}

// --- The person's own assignments ---

/** Open assignments that are still live, soonest due first; tasks that cannot start yet go last. */
export function selectOverviewAssignments(jobs: readonly JobRow[], now: number): JobRow[] {
  return jobs
    .filter(
      (job) =>
        !isClosedJobStatus(job.status) && !isStaleJob({ ...job, dueDate: jobDueDate(job) }, now),
    )
    .toSorted(
      (a, b) =>
        Number(isWaitingTask(a)) - Number(isWaitingTask(b)) || compareJobsDueSoonestFirst(a, b),
    );
}

export type OverviewAssignmentActionKind = "continue" | "translate" | "review" | "error" | "view";

export type OverviewAssignmentAction = {
  kind: OverviewAssignmentActionKind;
  href: string | null;
};

/** The button of an assignment. It opens the task's own strings whenever there is an editor. */
export function overviewAssignmentAction(
  organizationSlug: string,
  job: JobRow & Pick<JobContentEditorTarget, "afterJobId">,
  workload: OverviewWorkload | undefined,
): OverviewAssignmentAction {
  const detailHref = buildJobDetailHref(organizationSlug, job.projectId, job.id);
  if (job.status === "failed") return { kind: "error", href: detailHref };
  const editorHref = buildJobContentEditorHref(organizationSlug, job.projectId, job);
  if (!editorHref) return { kind: "view", href: detailHref };
  switch (resolveDefaultJobContentEditorQueueFilter(job)) {
    case "needs_review":
      return { kind: "review", href: editorHref };
    case "untranslated": {
      const started =
        job.status === "running" ||
        (workload !== undefined &&
          workload.untranslatedStrings > 0 &&
          workload.awaitingReviewStrings > 0);
      return { kind: started ? "continue" : "translate", href: editorHref };
    }
    default:
      return { kind: "view", href: editorHref };
  }
}

// --- Project progress ---

export type OverviewProgress = {
  approvedPercent: number;
  awaitingPercent: number;
  untranslatedPercent: number;
  locales: string[];
  awaitingLanguageCount: number;
  lastActivityAt: string | null;
  isComplete: boolean;
};

export type OverviewProgressState =
  | { status: "loading" }
  | { status: "unavailable" }
  | { status: "ready"; progress: OverviewProgress };

/** A whole percent that says 0 or 100 only when that is exact. */
function wholePercent(count: number, total: number) {
  if (count <= 0) return 0;
  if (count >= total) return 100;
  return Math.min(99, Math.max(1, Math.round((count / total) * 100)));
}

/** Null when nothing was counted: no strings, or a provider that reports none. */
export function summarizeOverviewProgress(
  rows: readonly ProjectLocaleProgressRow[],
): OverviewProgress | null {
  // Strings such as "..." have no words, so approved words alone do not mean everything is reviewed.
  const isComplete = rows.every(
    ({ words, phrases }) =>
      words.total + phrases.total > 0 &&
      words.approved >= words.total &&
      phrases.approved >= phrases.total,
  );
  const hasWords = rows.some((row) => row.words.total > 0);
  const wordsHideWork =
    !isComplete &&
    rows.every((row) => row.words.approved >= row.words.total) &&
    rows.some((row) => row.phrases.approved < row.phrases.total);
  const unit = hasWords && !wordsHideWork ? "words" : "phrases";
  let total = 0;
  let approved = 0;
  let translated = 0;
  let awaitingLanguageCount = 0;
  for (const row of rows) {
    const counts = row[unit];
    total += counts.total;
    approved += Math.min(counts.approved, counts.total);
    translated += Math.min(Math.max(counts.translated, counts.approved), counts.total);
    if (counts.translated > counts.approved) awaitingLanguageCount += 1;
  }
  if (total === 0) return null;

  return {
    approvedPercent: wholePercent(approved, total),
    awaitingPercent: wholePercent(translated - approved, total),
    untranslatedPercent: wholePercent(total - translated, total),
    locales: rows.map((row) => row.locale),
    awaitingLanguageCount,
    lastActivityAt:
      rows
        .flatMap((row) => (row.lastActivityAt ? [row.lastActivityAt] : []))
        .toSorted((a, b) => Date.parse(b) - Date.parse(a))[0] ?? null,
    isComplete,
  };
}

// --- Which overview to show ---

/** The first steps still open to this person, or null once the workspace is set up. */
export function resolveOverviewSetup(
  summary: OverviewSummary,
  liveProjectCount: number,
  viewer: OverviewViewer,
): OverviewSetupStep[] | null {
  const hasProject = summary.setup.hasProject || liveProjectCount > 0;
  const hasContent = summary.setup.hasContent || liveProjectCount > 0;
  if (hasProject && hasContent) return null;

  const steps: (OverviewSetupStep & { allowed: boolean })[] = [
    { id: "project", done: hasProject, allowed: viewer.canCreateProject },
    { id: "content", done: hasContent, allowed: viewer.canAddContent },
    { id: "teammates", done: summary.setup.hasTeammates, allowed: viewer.canInviteMembers },
  ];
  const allowed = steps.filter((step) => step.allowed).map(({ id, done }) => ({ id, done }));
  return allowed.some((step) => !step.done) ? allowed : null;
}

export type OverviewClearInput = {
  work: OverviewLoadable<OverviewWork>;
  risks: OverviewLoadable<OverviewRiskGroup>;
  connectedJobs: OverviewLoadState;
  liveProjects: OverviewLoadState;
  /** Open queries; left out when the workspace has no Queries. */
  openQueries: OverviewLoadable<number> | null;
  /** Failed automations, null inside when they could not be read; left out when switched off. */
  failedAutomations: OverviewLoadable<number | null> | null;
  qa: OverviewLoadable<QaAttention>;
  /** Everything the person can open, or null when there are too many to check. */
  projectIds: readonly string[] | null;
};

/**
 * Whether nothing is left to do, before looking at translation progress. Every source has to have
 * loaded: a failed one means "not clear", never "nothing there".
 */
export function resolveOverviewClear(input: OverviewClearInput): "clear" | "open" | "loading" {
  const { work, risks, openQueries, failedAutomations, qa } = input;
  const sources = [
    work,
    risks,
    input.connectedJobs,
    input.liveProjects,
    qa,
    ...(openQueries ? [openQueries] : []),
    ...(failedAutomations ? [failedAutomations] : []),
  ];
  if (sources.some((source) => source.isError)) return "open";
  if (
    (work.data && work.data.openJobCount > 0) ||
    (risks.data && risks.data.total > 0) ||
    (openQueries?.data ?? 0) > 0 ||
    (failedAutomations?.data !== undefined && failedAutomations.data !== 0) ||
    (qa.data && (qa.data.errors > 0 || qa.data.failedScans > 0))
  ) {
    return "open";
  }
  if (sources.some((source) => source.isLoading)) return "loading";
  if (
    !work.data ||
    !risks.data ||
    !qa.data ||
    (openQueries && openQueries.data === undefined) ||
    (failedAutomations && failedAutomations.data === undefined)
  ) {
    return "open";
  }
  return input.projectIds !== null && input.projectIds.length > 0 ? "clear" : "open";
}

/** The number of reviewed languages when every project is complete; null when one is not. */
export function completedLanguageCount(
  states: readonly OverviewProgressState[],
): number | "loading" | null {
  const locales = new Set<string>();
  let loading = false;
  for (const state of states) {
    if (state.status === "loading") {
      loading = true;
      continue;
    }
    if (state.status === "unavailable" || !state.progress.isComplete) return null;
    for (const locale of state.progress.locales) locales.add(locale);
  }
  if (loading) return "loading";
  return locales.size > 0 ? locales.size : null;
}

export type OverviewModeInput = {
  viewer: OverviewViewer;
  summary: OverviewLoadable<OverviewSummary>;
  liveProjects: OverviewLoadable<readonly { id: string }[]>;
  work: OverviewWork | undefined;
  risks: OverviewLoadable<OverviewRiskGroup>;
  assignments: OverviewLoadState & { data: JobRow[]; isCapped: boolean; isOutdated: boolean };
  clear: "clear" | "open" | "loading";
  completedLanguages: number | "loading" | null;
};

export function resolveOverviewMode(input: OverviewModeInput): OverviewMode {
  const { viewer, summary, liveProjects, risks, assignments } = input;
  const loading: OverviewMode = { kind: "loading", holdMetrics: viewer.isContributor };

  if (summary.isLoading) return loading;
  if (summary.data) {
    const live = liveProjects.data ?? [];
    const steps = resolveOverviewSetup(summary.data, live.length, viewer);
    if (steps) {
      if (liveProjects.isLoading) return loading;
      // Connected projects that could not be read may well be the workspace's content.
      if (!liveProjects.isError) {
        return { kind: "setup", steps, firstProjectId: summary.data.projectIds[0] ?? null };
      }
    }
  }

  if (viewer.isContributor) {
    if (assignments.isLoading && assignments.data.length === 0) return loading;
    if (
      assignments.data.length > 0 ||
      assignments.isError ||
      assignments.isCapped ||
      assignments.isOutdated
    ) {
      return {
        kind: "personal",
        assignments: assignments.data,
        isPartial: assignments.isError,
        isCapped: assignments.isCapped,
        isOutdated: assignments.isOutdated,
      };
    }
  } else {
    if (risks.isLoading) return loading;
    if (risks.data && risks.data.items.length > 0) {
      const { items, total } = risks.data;
      const projects = new Set(items.flatMap((risk) => (risk.projectId ? [risk.projectId] : [])));
      return {
        kind: "attention",
        risks: risks.data,
        projectCount: total === items.length && projects.size > 0 ? projects.size : null,
      };
    }
  }

  if (input.clear === "loading") return loading;
  if (input.clear === "clear") {
    if (input.completedLanguages === "loading") return loading;
    if (input.completedLanguages !== null) {
      return { kind: "caught_up", languageCount: input.completedLanguages };
    }
  }

  return {
    kind: "default",
    work: input.work ?? null,
    attentionFailed: !viewer.isContributor && risks.isError,
  };
}
