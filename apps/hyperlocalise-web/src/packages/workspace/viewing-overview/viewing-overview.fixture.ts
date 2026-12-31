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
import type { OverviewRisk, OverviewSummary, WorkspaceOverviewSnapshot } from "./overview";
import type { OverviewJobNames, OverviewLinks } from "./overview-links";
import {
  OVERVIEW_ATTENTION_LIMIT,
  type OverviewAdaptiveState,
  type OverviewAssignment,
  type OverviewProgress,
  type OverviewProgressState,
} from "./overview-mode";

export const overviewLinksFixture: OverviewLinks = {
  jobs: "/org/acme/jobs",
  myJobs: "/org/acme/my-jobs",
  projects: "/org/acme/projects",
  queries: "/org/acme/issues",
  automations: "/org/acme/automations",
  createProject: "/org/acme/projects?create=1",
  inviteTeammates: "/org/acme/settings/members",
  files: (projectId) => `/org/acme/projects/${projectId}/files`,
  sync: (projectId) => `/org/acme/projects/${projectId}/sync`,
  newJob: (projectId) => `/org/acme/projects/${projectId}/jobs?create=1`,
  importMemory: "/org/acme/translation-memories?create=1",
  importGlossary: "/org/acme/glossaries?create=1",
};

export const overviewJobNamesFixture: OverviewJobNames = {
  title: (title) => {
    switch (title.kind) {
      case "text":
        return title.text;
      case "review":
        return `Review: ${title.criteria}`;
      case "sync":
        return `${title.direction ?? "Sync"} ${title.connectorKind}`;
      case "id":
        return title.id;
    }
  },
  kind: (jobKind, jobType) => [jobKind, jobType].filter(Boolean).join(" · ") || null,
};

export const overviewFixture: WorkspaceOverviewSnapshot = {
  metrics: {
    jobs: {
      count: 48,
      series: [4, 6, 5, 8, 7, 9, 9],
    },
    translations: {
      count: 312,
      series: [20, 35, 40, 48, 52, 55, 62],
    },
    automations: {
      total: 6,
      paused: 1,
    },
    issues: {
      open: 9,
      p1: 2,
    },
  },
  activity: [
    {
      id: "job_failed_sync",
      kind: "job",
      title: {
        kind: "sync",
        direction: "push",
        connectorKind: "github",
      },
      projectName: "Help center",
      jobKind: "sync",
      jobType: null,
      status: "failed",
      href: "/org/acme/projects/project_docs/jobs/job_failed_sync",
      updatedAt: "2026-03-17T18:00:00.000Z",
      attention: true,
    },
    {
      id: "job_review_fr",
      kind: "job",
      title: {
        kind: "review",
        criteria: "terminology consistency",
      },
      projectName: "Website localization",
      jobKind: "review",
      jobType: null,
      status: "waiting_for_review",
      href: "/org/acme/projects/project_website/jobs/job_review_fr",
      updatedAt: "2026-03-18T12:15:00.000Z",
      attention: false,
    },
    {
      id: "job_translate_home",
      kind: "job",
      title: {
        kind: "text",
        text: "marketing/home.json",
      },
      projectName: "Website localization",
      jobKind: "translation",
      jobType: "file",
      status: "running",
      href: "/org/acme/projects/project_website/jobs/job_translate_home",
      updatedAt: "2026-03-18T10:30:00.000Z",
      attention: false,
    },
    {
      id: "run_001",
      kind: "automation",
      title: {
        kind: "text",
        text: "Validate localisation on push",
      },
      projectName: null,
      jobKind: null,
      jobType: null,
      status: "succeeded",
      href: "/org/acme/automations/automation_1",
      updatedAt: "2026-06-07T12:00:00.000Z",
      attention: false,
    },
  ],
  projects: [
    {
      id: "project_website",
      name: "Website localization",
      description: "Marketing site and product copy",
      icon: {
        type: "emoji",
        emoji: "🌐",
        color: "mint",
      },
      logoUrl: null,
      source: "native",
      providerKind: null,
      domain: null,
      sourceLocale: "en-US",
      targetLocales: ["fr-FR", "de-DE", "ja-JP"],
      latestJobTitle: {
        kind: "review",
        criteria: "terminology consistency",
      },
      latestJobAt: "2026-03-18T12:15:00.000Z",
      openCount: 2,
      failedCount: 0,
      nextDueAt: "2026-03-20T17:00:00.000Z",
      href: "/org/acme/projects/project_website",
    },
    {
      id: "project_mobile",
      name: "Mobile app strings",
      description: "",
      logoUrl: null,
      source: "native",
      providerKind: null,
      domain: null,
      sourceLocale: "en-US",
      targetLocales: ["ja-JP", "ko-KR"],
      latestJobTitle: {
        kind: "review",
        criteria: "terminology consistency",
      },
      latestJobAt: "2026-03-18T12:15:00.000Z",
      openCount: 0,
      failedCount: 0,
      href: "/org/acme/projects/project_mobile",
    },
    {
      id: "project_docs",
      name: "Help center",
      description: "Marketing site and product copy",
      logoUrl: null,
      source: "native",
      providerKind: "lokalise",
      domain: null,
      sourceLocale: "en-US",
      targetLocales: ["fr-FR", "de-DE", "ja-JP"],
      latestJobTitle: {
        kind: "review",
        criteria: "terminology consistency",
      },
      latestJobAt: "2026-03-18T12:15:00.000Z",
      openCount: 1,
      failedCount: 1,
      nextDueAt: "2026-03-16T09:00:00.000Z",
      href: "/org/acme/projects/project_docs",
    },
  ],
  board: [
    {
      id: "issue_1",
      identifier: "WEB-1",
      title: "Missing CTA on checkout",
      projectName: "Website localization",
      locale: "fr-FR",
      priority: "P1",
      updatedAt: "2026-03-18T11:45:00.000Z",
      href: "/org/acme/issues/WEB-1",
    },
    {
      id: "issue_2",
      identifier: "WEB-2",
      title: "Date format uses US month-first",
      projectName: "Website localization",
      locale: "ja-JP",
      priority: "P2",
      updatedAt: "2026-03-18T09:00:00.000Z",
      href: "/org/acme/issues/WEB-2",
    },
    {
      id: "issue_3",
      identifier: "MOB-4",
      title: "Truncated string in onboarding",
      projectName: "Mobile app strings",
      locale: "ko-KR",
      priority: "P1",
      updatedAt: "2026-03-17T16:20:00.000Z",
      href: "/org/acme/issues/MOB-4",
    },
  ],
  automations: [
    {
      id: "run_001",
      automationId: "automation_1",
      name: "Validate localisation on push",
      triggerSource: "github",
      status: "succeeded",
      updatedAt: "2026-06-07T12:00:00.000Z",
      href: "/org/acme/automations/automation_1",
    },
    {
      id: "run_002",
      automationId: "automation_2",
      name: "Weekly translation sync",
      triggerSource: "scheduled",
      status: "failed",
      updatedAt: "2026-06-06T09:04:00.000Z",
      href: "/org/acme/automations/automation_2",
    },
    {
      id: "run_003",
      automationId: "automation_1",
      name: "Validate localisation on push",
      triggerSource: "manual",
      status: "running",
      updatedAt: "2026-06-05T14:00:00.000Z",
      href: "/org/acme/automations/automation_1",
    },
  ],
};

export const overviewEmptyFixture: WorkspaceOverviewSnapshot = {
  metrics: {
    jobs: { count: 0, series: [0, 0, 0, 0, 0, 0, 0] },
    translations: { count: 0, series: [0, 0, 0, 0, 0, 0, 0] },
    automations: { total: 0, paused: 0 },
    issues: { open: 0, p1: 0 },
  },
  activity: [],
  projects: [],
  board: [],
  automations: [],
};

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
  setup: {
    hasProject: true,
    hasContent: true,
    hasTeammates: true,
    fileCount: 24,
    hasLanguageAssets: true,
    hasJob: true,
    hasDelivery: true,
    isNew: false,
  },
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

const [first, second, third] = overviewFixture.projects.map((project) => project.id);

export const overviewDefaultStateFixture: OverviewAdaptiveState = {
  mode: {
    kind: "default",
    work: { openJobCount: 6, projectCount: 2, nextDueAt: at("2026-03-20T17:00:00") },
    attentionFailed: false,
  },
  getStarted: null,
  now: OVERVIEW_FIXTURE_NOW,
  summary: overviewSummaryFixture,
  personal: { data: undefined, isLoading: false, isError: false },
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

/** Failed agent jobs that the reader may dismiss. */
export const overviewFailedJobsStateFixture: OverviewAdaptiveState = {
  ...overviewAttentionStateFixture,
  mode: {
    kind: "attention",
    risks: {
      total: 2,
      items: ["en-US.json", "help-center.json"].map((name) =>
        overviewRiskFixture({
          id: `job_${name}`,
          kind: "job_failed",
          title: { kind: "text", text: name },
          status: "failed",
          targetLocales: ["es-ES", "ja-JP"],
          assignedToAgent: true,
          dueAt: null,
          canDismiss: true,
        }),
      ),
    },
    projectCount: 1,
  },
};

export const overviewAssignmentsFixture: OverviewAssignment[] = [
  {
    id: "job_home",
    title: "Home page",
    projectId: "project_website",
    projectName: "Website localization",
    targetLocales: ["de-DE"],
    dueAt: at("2026-03-18T16:00:00"),
    action: { kind: "continue", href: "/org/acme/projects/project_website/jobs/job_home/strings" },
    workload: {
      jobId: "job_home",
      sourceLocale: "en",
      untranslatedWords: 124,
      untranslatedStrings: 20,
      awaitingReviewWords: 60,
      awaitingReviewStrings: 9,
    },
  },
  {
    id: "job_onboarding",
    title: "Onboarding",
    projectId: "project_mobile",
    projectName: "Mobile app strings",
    targetLocales: ["de-DE"],
    dueAt: at("2026-03-19T12:00:00"),
    action: {
      kind: "translate",
      href: "/org/acme/projects/project_mobile/jobs/job_onboarding/strings",
    },
    workload: {
      jobId: "job_onboarding",
      sourceLocale: "en",
      untranslatedWords: 42,
      untranslatedStrings: 7,
      awaitingReviewWords: 0,
      awaitingReviewStrings: 0,
    },
  },
  {
    id: "job_help",
    title: "Help articles",
    projectId: "project_website",
    projectName: "Website localization",
    targetLocales: ["de-DE"],
    dueAt: null,
    action: { kind: "review", href: "/org/acme/projects/project_website/jobs/job_help/strings" },
    workload: {
      jobId: "job_help",
      sourceLocale: "en",
      untranslatedWords: 0,
      untranslatedStrings: 0,
      awaitingReviewWords: null,
      awaitingReviewStrings: 18,
    },
  },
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
      waiting: [{ ...overviewFixture.board[0]!, askedName: "Sofia Ruiz" }],
    },
  },
};

export const overviewSetupStateFixture: OverviewAdaptiveState = {
  ...overviewDefaultStateFixture,
  mode: { kind: "setup" },
  getStarted: {
    steps: [
      { id: "project", done: false },
      { id: "content", done: false },
      { id: "languageAssets", done: false },
      { id: "job", done: false },
      { id: "teammates", done: false },
      { id: "delivery", done: false },
    ],
    nextStep: "project",
    isBlank: true,
    firstProjectId: null,
    fileCount: 0,
  },
  summary: {
    ...overviewSummaryFixture,
    native: { openJobCount: 0, projectIds: [], nextDueAt: null },
    connected: { openJobCount: 0, projectIds: [], nextDueAt: null },
    projectIds: [],
    projectCount: 0,
    setup: {
      hasProject: false,
      hasContent: false,
      hasTeammates: false,
      fileCount: 0,
      hasLanguageAssets: false,
      hasJob: false,
      hasDelivery: false,
      isNew: true,
    },
    resolvedIssues: 0,
  },
  progressByProjectId: new Map(),
};

/** A new workspace with its first content: nothing translated yet. */
export const overviewGettingStartedStateFixture: OverviewAdaptiveState = {
  ...overviewSetupStateFixture,
  mode: {
    kind: "default",
    work: { openJobCount: 0, projectCount: 1, nextDueAt: null },
    attentionFailed: false,
  },
  getStarted: {
    steps: [
      { id: "project", done: true },
      { id: "content", done: true },
      { id: "languageAssets", done: false },
      { id: "job", done: false },
      { id: "teammates", done: false },
      { id: "delivery", done: false },
    ],
    nextStep: "languageAssets",
    isBlank: false,
    firstProjectId: "project_website",
    fileCount: 3,
  },
};

/** What a workspace has right after its first upload. */
export const overviewGettingStartedSnapshotFixture: WorkspaceOverviewSnapshot = {
  ...overviewEmptyFixture,
  projects: overviewFixture.projects.slice(0, 1).map((project) => ({
    ...project,
    latestJobTitle: null,
    latestJobAt: null,
    openCount: 0,
    failedCount: 0,
    nextDueAt: null,
    dueAt: null,
    deliveryFailed: false,
  })),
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
  ...overviewFixture,
  metrics: {
    ...overviewFixture.metrics,
    automations: { total: 3, paused: 0 },
    issues: { open: 0, p1: 0 },
  },
  activity: overviewFixture.activity.map((item) => ({
    ...item,
    status: "succeeded",
    attention: false,
  })),
  projects: overviewFixture.projects.map((project) => ({
    ...project,
    openCount: 0,
    failedCount: 0,
  })),
  board: [],
  automations: overviewFixture.automations.map((run) => ({
    ...run,
    status: "succeeded",
  })),
};
