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
import type { ProjectIcon } from "@/packages/projects/choosing-project-icons/project-icon";

export const OVERVIEW_LOOKBACK_DAYS = 7;

export type OverviewMetricSeries = {
  count: number;
  series: number[];
};

export type OverviewJobKind =
  | "translation"
  | "research"
  | "review"
  | "proofread"
  | "sync"
  | "asset_management";

export type OverviewResolvedTitle =
  | { kind: "text"; text: string }
  | { kind: "review"; criteria: string }
  | { kind: "sync"; direction: string | null; connectorKind: string }
  | { kind: "id"; id: string };

export type OverviewActivityItem = {
  id: string;
  kind: "job" | "automation";
  title: OverviewResolvedTitle;
  projectName: string | null;
  jobKind: OverviewJobKind | null;
  jobType: string | null;
  status: string;
  href: string | null;
  updatedAt: string;
  attention: boolean;
};

export type OverviewProjectItem = {
  id: string;
  name: string;
  description?: string | null;
  icon?: ProjectIcon | null;
  logoUrl?: string | null;
  source: "native" | "external_tms";
  providerKind: string | null;
  domain: string | null;
  sourceLocale: string | null;
  targetLocales: readonly string[];
  latestJobTitle: OverviewResolvedTitle | null;
  latestJobAt: string | null;
  openCount: number;
  failedCount: number;
  /** The soonest due date still ahead among the project's open jobs. */
  nextDueAt?: string | null;
  /** When the whole project is due, also once that has passed. */
  dueAt?: string | null;
  /** The latest content sync or release failed. */
  deliveryFailed?: boolean;
  href: string;
};

export type OverviewBoardItem = {
  id: string;
  identifier: string;
  title: string;
  projectName: string;
  locale: string | null;
  priority: string | null;
  updatedAt: string;
  href: string;
};

export type OverviewAutomationItem = {
  id: string;
  automationId: string;
  name: string;
  triggerSource: string;
  status: string;
  updatedAt: string;
  href: string;
};

/** Open jobs of one kind of project: native, or connected through a provider. */
export type OverviewOpenWork = {
  openJobCount: number;
  projectIds: string[];
  nextDueAt: string | null;
};

/** Which first steps the workspace has done. An older service leaves out the optional ones. */
export type OverviewSetup = {
  hasProject: boolean;
  hasContent: boolean;
  hasTeammates: boolean;
  /** Source files, counted up to a limit. */
  fileCount?: number;
  /** A glossary or an imported translation memory. */
  hasLanguageAssets?: boolean;
  hasJob?: boolean;
  /** Translations have left the workspace: a release, a download or a sync. */
  hasDelivery?: boolean;
  /** Older workspaces found their way without the first steps. */
  isNew?: boolean;
};

export type OverviewSummary = {
  native: OverviewOpenWork;
  connected: OverviewOpenWork;
  /** Capped by the service; `projectCount` is every project. */
  projectIds: string[];
  projectCount: number;
  setup: OverviewSetup;
  /** Automations whose latest run failed; null when the reader may not see automations. */
  failedAutomations: number | null;
  resolvedIssues: number;
};

export type OverviewRiskKind = "delivery_failed" | "job_failed" | "overdue" | "due_soon";

export type OverviewRisk = {
  id: string;
  source: "job" | "content_sync" | "release";
  kind: OverviewRiskKind;
  title: OverviewResolvedTitle | null;
  projectId: string | null;
  projectName: string | null;
  jobKind: string | null;
  status: string;
  targetLocales: string[];
  owners: string[];
  assignedToAgent: boolean;
  dueAt: string | null;
  href: string | null;
  /** The reader may dismiss this failure. Left out for a provider's jobs and by an older go-svc. */
  canDismiss?: boolean;
};

export type OverviewRiskGroup = { total: number; items: OverviewRisk[] };

export type OverviewRisks = { native: OverviewRiskGroup; connected: OverviewRiskGroup };

export type OverviewWaitingItem = OverviewBoardItem & { askedName: string | null };

export type OverviewPersonal = {
  jobsCompleted: OverviewMetricSeries;
  /** Null when the workspace does not record words. */
  wordsTranslated: OverviewMetricSeries | null;
  waitingCount: number;
  waiting: OverviewWaitingItem[];
};

export type OverviewWorkload = {
  jobId: string;
  sourceLocale: string;
  untranslatedWords: number | null;
  untranslatedStrings: number;
  awaitingReviewWords: number | null;
  awaitingReviewStrings: number;
};

export type WorkspaceOverviewSnapshot = {
  metrics: {
    jobs: OverviewMetricSeries;
    translations: OverviewMetricSeries;
    automations: { total: number; paused: number } | null;
    issues: { open: number; p1: number };
  };
  activity: OverviewActivityItem[];
  projects: OverviewProjectItem[];
  board: OverviewBoardItem[];
  automations: OverviewAutomationItem[];
};

export function utcDayKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function dailySeriesDays(now = new Date(), days = OVERVIEW_LOOKBACK_DAYS): Date[] {
  const startUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const dates: Date[] = [];

  for (let offset = days - 1; offset >= 0; offset -= 1) {
    dates.push(new Date(startUtc - offset * 86_400_000));
  }

  return dates;
}

export function isOverviewJobKind(value: string): value is OverviewJobKind {
  return (
    value === "translation" ||
    value === "research" ||
    value === "review" ||
    value === "proofread" ||
    value === "sync" ||
    value === "asset_management"
  );
}
