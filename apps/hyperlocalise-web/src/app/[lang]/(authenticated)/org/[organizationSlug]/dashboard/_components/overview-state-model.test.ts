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
import { describe, expect, it } from "vite-plus/test";

import type { ProjectLocaleProgressRow } from "@/lib/projects/locale-progress/project-locale-progress";

import {
  OVERVIEW_FIXTURE_NOW as now,
  overviewJobFixture,
  overviewRiskFixture,
  overviewSummaryFixture,
} from "./overview-state.fixture";
import {
  completedLanguageCount,
  mergeOverviewRisks,
  mergeOverviewWork,
  openWorkFromJobs,
  overviewAssignmentAction,
  resolveOverviewClear,
  resolveOverviewMode,
  resolveOverviewSetup,
  risksFromJobs,
  selectOverviewAssignments,
  summarizeOverviewProgress,
  type OverviewClearInput,
  type OverviewModeInput,
  type OverviewViewer,
} from "./overview-state-model";

const ready = { isLoading: false, isError: false };
const loading = { isLoading: true, isError: false, data: undefined };
const failed = { isLoading: false, isError: true, data: undefined };

const manager: OverviewViewer = {
  isContributor: false,
  canManageJobs: true,
  canCreateProject: true,
  canAddContent: true,
  canInviteMembers: true,
};
const translator: OverviewViewer = {
  isContributor: true,
  canManageJobs: false,
  canCreateProject: false,
  canAddContent: false,
  canInviteMembers: false,
};

const newWorkspace = {
  ...overviewSummaryFixture,
  projectIds: [],
  projectCount: 0,
  setup: { hasProject: false, hasContent: false, hasTeammates: false },
};

function row(locale: string, total: number, translated: number, approved: number) {
  return {
    locale,
    translationProgress: 0,
    approvalProgress: 0,
    words: { total, translated, approved },
    phrases: { total: 0, translated: 0, approved: 0 },
    lastActivityAt: null,
  } satisfies ProjectLocaleProgressRow;
}

function modeInput(overrides: Partial<OverviewModeInput> = {}): OverviewModeInput {
  return {
    viewer: manager,
    summary: { ...ready, data: overviewSummaryFixture },
    liveProjects: { ...ready, data: [] },
    work: mergeOverviewWork(overviewSummaryFixture),
    risks: { ...ready, data: { total: 0, items: [] } },
    assignments: { ...ready, data: [], isCapped: false, isOutdated: false },
    clear: "open",
    completedLanguages: null,
    ...overrides,
  };
}

describe("resolveOverviewMode", () => {
  it("shows the active workspace when nothing needs anyone", () => {
    expect(resolveOverviewMode(modeInput())).toEqual({
      kind: "default",
      work: {
        openJobCount: 6,
        projectCount: 3,
        nextDueAt: overviewSummaryFixture.native.nextDueAt,
      },
      attentionFailed: false,
    });
  });

  it("shows risks to the team, and goes back once they are resolved", () => {
    const risks = { total: 1, items: [overviewRiskFixture()] };
    expect(resolveOverviewMode(modeInput({ risks: { ...ready, data: risks } }))).toEqual({
      kind: "attention",
      risks,
      projectCount: 1,
    });
    expect(resolveOverviewMode(modeInput()).kind).toBe("default");
  });

  it("does not count projects when some risks are not listed", () => {
    const risks = { total: 9, items: [overviewRiskFixture()] };
    expect(resolveOverviewMode(modeInput({ risks: { ...ready, data: risks } }))).toMatchObject({
      projectCount: null,
    });
  });

  it("says so when risks could not be loaded", () => {
    expect(resolveOverviewMode(modeInput({ risks: failed }))).toMatchObject({
      kind: "default",
      attentionFailed: true,
    });
  });

  it("puts a translator's own work first, then the workspace once it is done", () => {
    const risks = { ...ready, data: { total: 1, items: [overviewRiskFixture()] } };
    const job = overviewJobFixture();
    expect(
      resolveOverviewMode(
        modeInput({
          viewer: translator,
          risks,
          assignments: { ...ready, data: [job], isCapped: false, isOutdated: false },
        }),
      ),
    ).toEqual({
      kind: "personal",
      assignments: [job],
      isPartial: false,
      isCapped: false,
      isOutdated: false,
    });
    // The team's risks are not a translator's to resolve.
    expect(resolveOverviewMode(modeInput({ viewer: translator, risks }))).toMatchObject({
      kind: "default",
      attentionFailed: false,
    });
  });

  it("keeps a translator's assignments when one list failed", () => {
    expect(
      resolveOverviewMode(
        modeInput({
          viewer: translator,
          assignments: {
            isLoading: false,
            isError: true,
            data: [],
            isCapped: false,
            isOutdated: false,
          },
        }),
      ),
    ).toEqual({
      kind: "personal",
      assignments: [],
      isPartial: true,
      isCapped: false,
      isOutdated: false,
    });
  });

  it("guides a new workspace, but not when connected projects could not be read", () => {
    const summary = { ...ready, data: newWorkspace };
    expect(resolveOverviewMode(modeInput({ summary })).kind).toBe("setup");
    expect(resolveOverviewMode(modeInput({ summary, liveProjects: loading })).kind).toBe("loading");
    expect(resolveOverviewMode(modeInput({ summary, liveProjects: failed })).kind).toBe("default");
  });

  it("claims completion only with every project reviewed", () => {
    expect(resolveOverviewMode(modeInput({ clear: "clear", completedLanguages: 14 }))).toEqual({
      kind: "caught_up",
      languageCount: 14,
    });
    expect(
      resolveOverviewMode(modeInput({ clear: "clear", completedLanguages: "loading" })).kind,
    ).toBe("loading");
    expect(resolveOverviewMode(modeInput({ clear: "clear", completedLanguages: null })).kind).toBe(
      "default",
    );
    expect(resolveOverviewMode(modeInput({ clear: "open", completedLanguages: 14 })).kind).toBe(
      "default",
    );
  });

  it("falls back to the active workspace when the summary failed", () => {
    expect(resolveOverviewMode(modeInput({ summary: failed, work: undefined }))).toEqual({
      kind: "default",
      work: null,
      attentionFailed: false,
    });
  });
});

describe("resolveOverviewSetup", () => {
  it("lists only the steps the person can take", () => {
    expect(resolveOverviewSetup(newWorkspace, 0, manager)?.map((step) => step.id)).toEqual([
      "project",
      "content",
      "teammates",
    ]);
    expect(
      resolveOverviewSetup(newWorkspace, 0, { ...manager, canInviteMembers: false })?.map(
        (step) => step.id,
      ),
    ).toEqual(["project", "content"]);
    expect(resolveOverviewSetup(newWorkspace, 0, translator)).toBeNull();
  });

  it("marks finished steps and ends once there is content", () => {
    const withProject = {
      ...newWorkspace,
      setup: { hasProject: true, hasContent: false, hasTeammates: false },
    };
    expect(resolveOverviewSetup(withProject, 0, manager)?.[0]).toEqual({
      id: "project",
      done: true,
    });
    expect(resolveOverviewSetup(newWorkspace, 1, manager)).toBeNull();
    expect(resolveOverviewSetup(overviewSummaryFixture, 0, manager)).toBeNull();
  });
});

describe("resolveOverviewClear", () => {
  const clearInput: OverviewClearInput = {
    work: { ...ready, data: { openJobCount: 0, projectCount: 0, nextDueAt: null } },
    risks: { ...ready, data: { total: 0, items: [] } },
    connectedJobs: ready,
    liveProjects: ready,
    openQueries: { ...ready, data: 0 },
    failedAutomations: { ...ready, data: 0 },
    qa: { ...ready, data: { errors: 0, projectsWithErrors: 0, failedScans: 0 } },
    projectIds: ["project_website"],
  };

  it("is clear when every source loaded with nothing open", () => {
    expect(resolveOverviewClear(clearInput)).toBe("clear");
    expect(
      resolveOverviewClear({ ...clearInput, openQueries: null, failedAutomations: null }),
    ).toBe("clear");
  });

  it.each([
    ["risks", { risks: { ...ready, data: { total: 1, items: [] } } }],
    ["open queries", { openQueries: { ...ready, data: 2 } }],
    ["unknown automations", { failedAutomations: { ...ready, data: null } }],
    [
      "failed QA scans",
      { qa: { ...ready, data: { errors: 0, projectsWithErrors: 0, failedScans: 1 } } },
    ],
    ["too many projects to check", { projectIds: null }],
    ["no project", { projectIds: [] }],
    ["a failed list of connected jobs", { connectedJobs: { isLoading: false, isError: true } }],
    ["failed QA reports", { qa: failed }],
    ["failed risks", { risks: failed }],
    ["failed queries", { openQueries: failed }],
    [
      "a failed refresh of data already shown",
      { risks: { isLoading: false, isError: true, data: { total: 0, items: [] } } },
    ],
  ] satisfies [string, Partial<OverviewClearInput>][])("is not clear with %s", (_, overrides) => {
    expect(resolveOverviewClear({ ...clearInput, ...overrides })).toBe("open");
  });

  it("waits for sources still loading", () => {
    expect(resolveOverviewClear({ ...clearInput, qa: loading })).toBe("loading");
  });
});

describe("project progress", () => {
  it("splits reviewed, waiting and untranslated, and never rounds up to complete", () => {
    expect(
      summarizeOverviewProgress([row("de", 1000, 1000, 999), row("fr", 1000, 1000, 1000)]),
    ).toMatchObject({
      approvedPercent: 99,
      awaitingPercent: 1,
      untranslatedPercent: 0,
      awaitingLanguageCount: 1,
      isComplete: false,
    });
  });

  it("is not complete while a string without words is not reviewed", () => {
    const words = { total: 1, translated: 1, approved: 1 };
    const summarize = (approved: number) =>
      summarizeOverviewProgress([
        { ...row("de", 0, 0, 0), words, phrases: { total: 2, translated: approved, approved } },
      ]);
    expect(summarize(1)).toMatchObject({
      isComplete: false,
      approvedPercent: 50,
      untranslatedPercent: 50,
    });
    expect(summarize(2)).toMatchObject({ isComplete: true, approvedPercent: 100 });
  });

  it("has no value when nothing was counted", () => {
    expect(summarizeOverviewProgress([])).toBeNull();
    expect(summarizeOverviewProgress([row("de", 0, 0, 0)])).toBeNull();
  });

  it("is not complete while one language is not counted", () => {
    expect(summarizeOverviewProgress([row("de", 10, 10, 10), row("fr", 0, 0, 0)])?.isComplete).toBe(
      false,
    );
  });

  it("counts each language once, and only when every project is complete", () => {
    const complete = {
      status: "ready" as const,
      progress: summarizeOverviewProgress([row("de", 5, 5, 5), row("fr", 5, 5, 5)])!,
    };
    expect(completedLanguageCount([complete, complete])).toBe(2);
    expect(completedLanguageCount([complete, { status: "loading" }])).toBe("loading");
    expect(completedLanguageCount([complete, { status: "unavailable" }])).toBeNull();
    expect(completedLanguageCount([])).toBeNull();
  });
});

describe("connected work", () => {
  const live = [
    overviewJobFixture({
      id: "ext:crowdin:1:task:1",
      projectId: "ext:crowdin:1",
      status: "queued",
      externalProviderKind: "crowdin",
      externalTitle: "Checkout",
      externalDueDate: "2026-03-10T00:00:00.000Z",
      externalTargetLocales: ["ja"],
      externalAssignedUsers: [],
    }),
    overviewJobFixture({ id: "ext:crowdin:1:task:2", status: "succeeded", dueAt: null }),
  ];

  it("replaces the stored half with the provider's live jobs", () => {
    expect(openWorkFromJobs(live, now)).toEqual({
      openJobCount: 1,
      projectIds: ["ext:crowdin:1"],
      nextDueAt: null,
    });
    expect(mergeOverviewWork(overviewSummaryFixture, openWorkFromJobs(live, now))).toMatchObject({
      openJobCount: 5,
      projectCount: 3,
    });
    const stored = {
      native: { total: 1, items: [overviewRiskFixture({ id: "late", kind: "due_soon" })] },
      connected: { total: 4, items: [overviewRiskFixture({ id: "stale" })] },
    };
    const merged = mergeOverviewRisks(stored, risksFromJobs("acme", live, now));
    expect(merged.total).toBe(2);
    expect(merged.items.map((risk) => risk.id)).toEqual(["ext:crowdin:1:task:1", "late"]);
    expect(mergeOverviewRisks(stored).total).toBe(5);
  });

  it("keeps a failed delivery ahead of everything else", () => {
    const risks = ["due_soon", "job_failed", "overdue", "delivery_failed"] as const;
    const merged = mergeOverviewRisks({
      native: { total: 4, items: risks.map((kind) => overviewRiskFixture({ id: kind, kind })) },
      connected: { total: 0, items: [] },
    });
    expect(merged.items.map((risk) => risk.id)).toEqual([
      "delivery_failed",
      "overdue",
      "job_failed",
    ]);
  });
});

describe("assignments", () => {
  it("leaves out finished and idle work, and puts tasks that cannot start last", () => {
    const jobs = [
      { ...overviewJobFixture({ id: "waiting", status: "queued" }), afterJobId: "job_before" },
      overviewJobFixture({ id: "later", dueAt: "2026-04-01T00:00:00.000Z" }),
      overviewJobFixture({ id: "soon" }),
      overviewJobFixture({ id: "done", status: "succeeded" }),
      overviewJobFixture({ id: "idle", dueAt: null, updatedAt: "2025-12-01T00:00:00.000Z" }),
    ];
    expect(selectOverviewAssignments(jobs, now).map((job) => job.id)).toEqual([
      "soon",
      "later",
      "waiting",
    ]);
  });

  it("opens the task's own strings with the right verb", () => {
    const editor = "/org/acme/projects/project_website/jobs/job_home/strings";
    const job = overviewJobFixture();
    const queued = overviewJobFixture({ status: "queued" });
    expect(overviewAssignmentAction("acme", job, undefined)).toMatchObject({ kind: "continue" });
    expect(overviewAssignmentAction("acme", queued, undefined).kind).toBe("translate");
    expect(overviewAssignmentAction("acme", queued, undefined).href).toContain(editor);
    expect(
      overviewAssignmentAction(
        "acme",
        overviewJobFixture({ kind: "proofread", status: "waiting_for_review" }),
        undefined,
      ).kind,
    ).toBe("review");
    expect(
      overviewAssignmentAction("acme", overviewJobFixture({ status: "failed" }), undefined),
    ).toEqual({ kind: "error", href: "/org/acme/projects/project_website/jobs/job_home" });
    expect(
      overviewAssignmentAction("acme", { ...queued, afterJobId: "job_before" }, undefined),
    ).toEqual({ kind: "view", href: "/org/acme/projects/project_website/jobs/job_home" });
  });
});
