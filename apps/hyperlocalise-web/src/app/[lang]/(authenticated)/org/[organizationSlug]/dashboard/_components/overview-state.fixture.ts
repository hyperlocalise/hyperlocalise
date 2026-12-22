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
import type { OverviewRisk, OverviewSummary } from "@/lib/workspace/overview-snapshot-model";

import type { JobRow } from "../../jobs/_components/jobs-page-view";
import { dashboardOverviewFixture } from "./dashboard.fixture";
import {
  OVERVIEW_ATTENTION_LIMIT,
  type OverviewProgress,
  type OverviewProgressState,
} from "./overview-state-model";
import type { OverviewAdaptiveState } from "./use-overview-adaptive-state";

export const OVERVIEW_FIXTURE_NOW = Date.parse("2026-03-18T10:00:00");

/** Local times, so "today" is the same day in every time zone. */
const at = (local: string) => new Date(local).toISOString();

export const overviewSummaryFixture: OverviewSummary = {
  native: {
    openJobCount: 4,
    projectIds: ["project_website", "project_mobile"],
    nextDueAt: at("2026-03-20T17:00:00"),
  },
  connected: { openJobCount: 2, projectIds: ["project_docs"], nextDueAt: null },
  projectIds: ["project_website", "project_mobile", "project_docs"],
  projectCount: 3,
  setup: { hasProject: true, hasContent: true, hasTeammates: true },
  failedAutomations: 0,
  resolvedIssues: 3,
};

function progress(overrides: Partial<OverviewProgress>): OverviewProgressState {
  return {
    status: "ready",
    progress: {
      approvedPercent: 75,
      awaitingPercent: 17,
      untranslatedPercent: 8,
      locales: ["de-DE", "fr-FR", "ja-JP"],
      awaitingLanguageCount: 3,
      lastActivityAt: at("2026-03-18T09:48:00"),
      isComplete: false,
      ...overrides,
    },
  };
}

const reviewed = progress({
  approvedPercent: 100,
  awaitingPercent: 0,
  untranslatedPercent: 0,
  awaitingLanguageCount: 0,
  isComplete: true,
});

const [first, second, third] = dashboardOverviewFixture.projects.map((project) => project.id);

export const overviewDefaultStateFixture: OverviewAdaptiveState = {
  mode: {
    kind: "default",
    work: { openJobCount: 6, projectCount: 2, nextDueAt: at("2026-03-20T17:00:00") },
    attentionFailed: false,
  },
  now: OVERVIEW_FIXTURE_NOW,
  summary: overviewSummaryFixture,
  personal: { data: undefined, isLoading: false, isError: false },
  workloadByJobId: new Map(),
  progressByProjectId: new Map([
    [first!, progress({})],
    [second!, reviewed],
    [third!, { status: "unavailable" }],
  ]),
  retryAttention: () => undefined,
  retryAssignments: () => undefined,
  retryPersonal: () => undefined,
};

export function overviewRiskFixture(overrides: Partial<OverviewRisk> = {}): OverviewRisk {
  return {
    id: "job_checkout",
    source: "job",
    kind: "overdue",
    title: { kind: "text", text: "Checkout" },
    projectId: "project_website",
    projectName: "Website localization",
    jobKind: "translation",
    status: "queued",
    targetLocales: ["ja-JP"],
    owners: [],
    assignedToAgent: false,
    dueAt: at("2026-03-16T09:00:00"),
    href: "/org/acme/projects/project_website/jobs/job_checkout",
    ...overrides,
  };
}

const risks: OverviewRisk[] = [
  overviewRiskFixture({
    id: "run_docs",
    source: "content_sync",
    kind: "delivery_failed",
    title: null,
    projectId: "project_docs",
    projectName: "Help center",
    jobKind: null,
    status: "failed",
    targetLocales: ["ja-JP", "ko-KR"],
    dueAt: null,
    href: "/org/acme/projects/project_docs/settings",
  }),
  overviewRiskFixture(),
  overviewRiskFixture({
    id: "job_terms",
    kind: "due_soon",
    title: { kind: "text", text: "Terminology review" },
    jobKind: "review",
    status: "waiting_for_review",
    targetLocales: ["de-DE", "fr-FR", "ja-JP"],
    owners: ["Sofia Ruiz"],
    dueAt: at("2026-03-18T17:00:00"),
    href: "/org/acme/projects/project_website/jobs/job_terms",
  }),
];

export const overviewAttentionStateFixture: OverviewAdaptiveState = {
  ...overviewDefaultStateFixture,
  mode: {
    kind: "attention",
    risks: { total: OVERVIEW_ATTENTION_LIMIT, items: risks },
    projectCount: 2,
  },
  summary: { ...overviewSummaryFixture, failedAutomations: 1 },
};

export function overviewJobFixture(overrides: Partial<JobRow> = {}): JobRow {
  return {
    id: "job_home",
    projectId: "project_website",
    createdByUserId: null,
    ownerUserId: "user_1",
    assigneeType: "user",
    kind: "translation",
    type: "file",
    status: "running",
    createdAt: at("2026-03-16T09:00:00"),
    updatedAt: at("2026-03-18T08:00:00"),
    completedAt: null,
    workflowRunId: null,
    lastError: null,
    inputPayload: {
      sourceFileId: "file_home",
      sourceLocale: "en",
      targetLocales: ["de-DE"],
      metadata: { title: "Home page", workflowTaskStep: "translate" },
    },
    outcomeKind: null,
    outcomePayload: null,
    reviewCriteria: null,
    reviewTargetLocale: null,
    syncConnectorKind: null,
    syncDirection: null,
    assetType: null,
    assetOperation: null,
    externalProviderKind: null,
    externalJobId: null,
    externalTaskId: null,
    externalStatus: null,
    externalTitle: null,
    externalDueDate: null,
    dueAt: at("2026-03-18T16:00:00"),
    externalTargetLocales: null,
    externalAssignedUsers: null,
    externalSyncState: null,
    projectName: "Website localization",
    ...overrides,
  };
}

export const overviewAssignmentsFixture: JobRow[] = [
  overviewJobFixture(),
  overviewJobFixture({
    id: "job_onboarding",
    projectId: "project_mobile",
    projectName: "Mobile app strings",
    status: "queued",
    dueAt: at("2026-03-19T12:00:00"),
    inputPayload: {
      sourceFileId: "file_onboarding",
      targetLocales: ["de-DE"],
      metadata: { title: "Onboarding", workflowTaskStep: "translate" },
    },
  }),
  overviewJobFixture({
    id: "job_help",
    kind: "proofread",
    status: "waiting_for_review",
    dueAt: null,
    inputPayload: {
      sourceFileId: "file_help",
      targetLocales: ["de-DE"],
      metadata: { title: "Help articles" },
    },
  }),
];

export const overviewPersonalStateFixture: OverviewAdaptiveState = {
  ...overviewDefaultStateFixture,
  mode: {
    kind: "personal",
    assignments: overviewAssignmentsFixture,
    isPartial: false,
    isCapped: false,
    isOutdated: false,
  },
  personal: {
    isLoading: false,
    isError: false,
    data: {
      jobsCompleted: { count: 6, series: [0, 1, 1, 2, 0, 1, 1] },
      wordsTranslated: { count: 1842, series: [120, 300, 280, 420, 0, 402, 320] },
      waitingCount: 1,
      waiting: [{ ...dashboardOverviewFixture.board[0]!, askedName: "Sofia Ruiz" }],
    },
  },
  workloadByJobId: new Map([
    [
      "job_home",
      {
        jobId: "job_home",
        sourceLocale: "en",
        untranslatedWords: 124,
        untranslatedStrings: 20,
        awaitingReviewWords: 60,
        awaitingReviewStrings: 9,
      },
    ],
    [
      "job_onboarding",
      {
        jobId: "job_onboarding",
        sourceLocale: "en",
        untranslatedWords: 42,
        untranslatedStrings: 7,
        awaitingReviewWords: 0,
        awaitingReviewStrings: 0,
      },
    ],
    [
      "job_help",
      {
        jobId: "job_help",
        sourceLocale: "en",
        untranslatedWords: 0,
        untranslatedStrings: 0,
        awaitingReviewWords: null,
        awaitingReviewStrings: 18,
      },
    ],
  ]),
};

export const overviewSetupStateFixture: OverviewAdaptiveState = {
  ...overviewDefaultStateFixture,
  mode: {
    kind: "setup",
    steps: [
      { id: "project", done: false },
      { id: "content", done: false },
      { id: "teammates", done: false },
    ],
    firstProjectId: null,
  },
  summary: {
    ...overviewSummaryFixture,
    native: { openJobCount: 0, projectIds: [], nextDueAt: null },
    connected: { openJobCount: 0, projectIds: [], nextDueAt: null },
    projectIds: [],
    projectCount: 0,
    setup: { hasProject: false, hasContent: false, hasTeammates: false },
    resolvedIssues: 0,
  },
  progressByProjectId: new Map(),
};

export const overviewCaughtUpStateFixture: OverviewAdaptiveState = {
  ...overviewDefaultStateFixture,
  mode: { kind: "caught_up", languageCount: 14 },
  progressByProjectId: new Map([
    [first!, reviewed],
    [second!, reviewed],
    [third!, reviewed],
  ]),
};

export const overviewCaughtUpSnapshotFixture = {
  ...dashboardOverviewFixture,
  metrics: {
    ...dashboardOverviewFixture.metrics,
    automations: { total: 3, paused: 0 },
    issues: { open: 0, p1: 0 },
  },
  activity: dashboardOverviewFixture.activity.map((item) => ({
    ...item,
    status: "succeeded",
    attention: false,
  })),
  projects: dashboardOverviewFixture.projects.map((project) => ({
    ...project,
    openCount: 0,
    failedCount: 0,
  })),
  board: [],
  automations: dashboardOverviewFixture.automations.map((run) => ({
    ...run,
    status: "succeeded",
  })),
};
