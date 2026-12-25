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
import { percentOf } from "@/lib/primitives/percent-done";

import type {
  OverviewOpenWork,
  OverviewPersonal,
  OverviewRisk,
  OverviewRiskGroup,
  OverviewRiskKind,
  OverviewRisks,
  OverviewSummary,
  OverviewWorkload,
} from "./overview";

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
  canImportLanguageAssets: boolean;
};

export type OverviewLoadState = { isLoading: boolean; isError: boolean };
export type OverviewLoadable<T> = OverviewLoadState & { data: T | undefined };

export type OverviewWork = {
  openJobCount: number;
  projectCount: number;
  nextDueAt: string | null;
};

export type GetStartedStepId =
  | "project"
  | "content"
  | "languageAssets"
  | "job"
  | "teammates"
  | "delivery";
export type GetStartedStep = { id: GetStartedStepId; done: boolean };

/** The first steps of a workspace, from its first project to its first delivery. */
export type OverviewGetStarted = {
  steps: GetStartedStep[];
  /** The step to do now. */
  nextStep: GetStartedStepId;
  /** Nothing to translate yet, so the page has nothing else to show. */
  isBlank: boolean;
  firstProjectId: string | null;
  fileCount: number;
};

export type OverviewAssignmentActionKind = "continue" | "translate" | "review" | "error" | "view";

export type OverviewAssignmentAction = {
  kind: OverviewAssignmentActionKind;
  href: string | null;
};

/** A job of the reader, with the button that opens it. */
export type OverviewAssignment = {
  id: string;
  title: string;
  projectId: string | null;
  projectName: string | null;
  targetLocales: readonly string[];
  dueAt: string | null;
  action: OverviewAssignmentAction;
  /** How much is left, once that is known. */
  workload?: OverviewWorkload;
};

export type OverviewMode =
  /** Not known yet. The team's numbers are held back from someone who may get their own. */
  | { kind: "loading"; holdMetrics: boolean }
  | { kind: "setup" }
  | {
      kind: "personal";
      assignments: OverviewAssignment[];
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

/** The soonest of the dates that are known. */
export function earliest(dates: readonly (string | null)[]): string | null {
  let first: string | null = null;
  for (const date of dates) {
    if (!date || Number.isNaN(Date.parse(date))) continue;
    if (first === null || Date.parse(date) < Date.parse(first)) first = date;
  }
  return first;
}

const RISK_ORDER: Record<OverviewRiskKind, number> = {
  delivery_failed: 0,
  overdue: 1,
  job_failed: 2,
  due_soon: 3,
};

/** The most urgent first, then what is due soonest. */
export function compareRisks(a: OverviewRisk, b: OverviewRisk) {
  const byKind = RISK_ORDER[a.kind] - RISK_ORDER[b.kind];
  if (byKind !== 0) return byKind;
  if (a.dueAt === b.dueAt) return 0;
  if (!a.dueAt) return 1;
  if (!b.dueAt) return -1;
  return Date.parse(a.dueAt) - Date.parse(b.dueAt);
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

// --- Project progress ---

type OverviewCounts = { total: number; translated: number; approved: number };

/** How far one language of a project is. */
export type OverviewLocaleProgress = {
  locale: string;
  words: OverviewCounts;
  phrases: OverviewCounts;
  lastActivityAt: string | null;
};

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

/** Stands for "<1%": there is some, but less than one whole percent. */
const UNDER_ONE_PERCENT = 0.5;

/**
 * The three parts of the work in whole percents that add up to 100. What is done rounds down, and
 * the rest goes to what is left. A part that is not empty never reads as 0.
 */
function progressPercents(counts: { approved: number; translated: number; total: number }) {
  const approved = Math.floor(percentOf(counts.approved, counts.total));
  const translated = Math.floor(percentOf(counts.translated, counts.total));
  const shown = (percent: number, count: number) =>
    percent === 0 && count > 0 ? UNDER_ONE_PERCENT : percent;
  return {
    approvedPercent: shown(approved, counts.approved),
    awaitingPercent: shown(translated - approved, counts.translated - counts.approved),
    untranslatedPercent: 100 - translated,
  };
}

/** Null when nothing was counted: no strings, or a provider that reports none. */
export function summarizeOverviewProgress(
  rows: readonly OverviewLocaleProgress[],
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
    ...progressPercents({ approved, translated, total }),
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

/**
 * The first steps still open to this person, or null once translations have been delivered. A
 * workspace that is no longer new gets them only while it has nothing to translate.
 */
export function resolveGetStarted(
  { setup, projectIds }: OverviewSummary,
  liveProjects: OverviewLoadable<readonly { id: string }[]>,
  viewer: OverviewViewer,
  { hasDownloaded = false }: { hasDownloaded?: boolean } = {},
): OverviewGetStarted | null {
  // A connected provider brings its own content, and its translations go back there.
  // Connected projects that could not be read may well do the same.
  if (liveProjects.isError || (liveProjects.data?.length ?? 0) > 0) return null;
  const isBlank = !setup.hasProject || !setup.hasContent;
  if (!isBlank && !setup.isNew) return null;
  const hasDelivery =
    setup.hasDelivery === undefined ? undefined : setup.hasDelivery || hasDownloaded;
  if (!isBlank && hasDelivery) return null;

  const all: { id: GetStartedStepId; done: boolean | undefined; allowed: boolean }[] = [
    { id: "project", done: setup.hasProject, allowed: viewer.canCreateProject },
    { id: "content", done: setup.hasContent, allowed: viewer.canAddContent },
    {
      id: "languageAssets",
      done: setup.hasLanguageAssets,
      allowed: viewer.canImportLanguageAssets,
    },
    { id: "job", done: setup.hasJob, allowed: viewer.canManageJobs },
    { id: "teammates", done: setup.hasTeammates, allowed: viewer.canInviteMembers },
    { id: "delivery", done: hasDelivery, allowed: viewer.canAddContent },
  ];
  const steps = all.flatMap(({ id, done, allowed }) =>
    allowed && done !== undefined ? [{ id, done }] : [],
  );
  const open = steps.filter((step) => !step.done);
  // Not every team has a glossary or memory to bring, so a first job passes that step over.
  const next = (setup.hasJob && open.find((step) => step.id !== "languageAssets")) || open[0];
  if (!next) return null;

  return {
    steps,
    nextStep: next.id,
    isBlank,
    firstProjectId: projectIds[0] ?? null,
    fileCount: setup.fileCount ?? 0,
  };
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
  /** Null when there are none left, or when the person has hidden them. */
  getStarted: OverviewGetStarted | null;
  liveProjects: OverviewLoadable<readonly { id: string }[]>;
  work: OverviewWork | undefined;
  risks: OverviewLoadable<OverviewRiskGroup>;
  assignments: OverviewLoadState & {
    data: OverviewAssignment[];
    isCapped: boolean;
    isOutdated: boolean;
  };
  clear: "clear" | "open" | "loading";
  completedLanguages: number | "loading" | null;
};

export function resolveOverviewMode(input: OverviewModeInput): OverviewMode {
  const { viewer, summary, getStarted, liveProjects, risks, assignments } = input;
  const loading: OverviewMode = { kind: "loading", holdMetrics: viewer.isContributor };

  if (summary.isLoading) return loading;
  if (getStarted?.isBlank) {
    return liveProjects.isLoading ? loading : { kind: "setup" };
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

/** What the overview shows beyond its fixed sections, and which of its five states it is in. */
export type OverviewAdaptiveState = {
  mode: OverviewMode;
  /** The first steps, beside any state but `loading`. */
  getStarted: OverviewGetStarted | null;
  now: number;
  summary: OverviewSummary | undefined;
  personal: OverviewLoadable<OverviewPersonal>;
  progressByProjectId: ReadonlyMap<string, OverviewProgressState>;
  retryAttention: () => void;
  retryAssignments: () => void;
  retryPersonal: () => void;
};
