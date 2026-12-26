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

import {
  overviewAssignmentsFixture,
  overviewRiskFixture,
  overviewSummaryFixture,
} from "./viewing-overview.fixture";
import {
  completedLanguageCount,
  mergeOverviewRisks,
  mergeOverviewWork,
  resolveOverviewClear,
  resolveOverviewMode,
  resolveGetStarted,
  summarizeOverviewProgress,
  type OverviewClearInput,
  type OverviewLocaleProgress,
  type OverviewModeInput,
  type OverviewViewer,
} from "./overview-mode";
import type { OverviewSummary } from "./overview";

const ready = { isLoading: false, isError: false };
const loading = { isLoading: true, isError: false, data: undefined };
const failed = { isLoading: false, isError: true, data: undefined };

const manager: OverviewViewer = {
  isContributor: false,
  canManageJobs: true,
  canCreateProject: true,
  canAddContent: true,
  canInviteMembers: true,
  canImportLanguageAssets: true,
};
const translator: OverviewViewer = {
  isContributor: true,
  canManageJobs: false,
  canCreateProject: false,
  canAddContent: false,
  canInviteMembers: false,
  canImportLanguageAssets: false,
};

const newWorkspace = {
  ...overviewSummaryFixture,
  projectIds: [],
  projectCount: 0,
  setup: {
    hasProject: false,
    hasContent: false,
    hasTeammates: false,
    hasLanguageAssets: false,
    hasJob: false,
    hasDelivery: false,
    isNew: true,
  },
};

const noLiveProjects = { isLoading: false, isError: false, data: [] };

function row(locale: string, total: number, translated: number, approved: number) {
  return {
    locale,
    words: { total, translated, approved },
    phrases: { total: 0, translated: 0, approved: 0 },
    lastActivityAt: null,
  } satisfies OverviewLocaleProgress;
}

function modeInput(overrides: Partial<OverviewModeInput> = {}): OverviewModeInput {
  return {
    viewer: manager,
    summary: { ...ready, data: overviewSummaryFixture },
    getStarted: null,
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
    const job = overviewAssignmentsFixture[0]!;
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

  it("guides a new workspace, and shows the usual page beside the later steps", () => {
    const summary = { ...ready, data: newWorkspace };
    const getStarted = resolveGetStarted(newWorkspace, noLiveProjects, manager);
    expect(resolveOverviewMode(modeInput({ summary, getStarted })).kind).toBe("setup");
    expect(
      resolveOverviewMode(modeInput({ summary, getStarted, liveProjects: loading })).kind,
    ).toBe("loading");
    // Hidden, or not theirs to do.
    expect(resolveOverviewMode(modeInput({ summary })).kind).toBe("default");
    expect(
      resolveOverviewMode(modeInput({ summary, getStarted: { ...getStarted!, isBlank: false } }))
        .kind,
    ).toBe("default");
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

describe("resolveGetStarted", () => {
  const withSetup = (setup: Partial<OverviewSummary["setup"]>) => ({
    ...newWorkspace,
    projectIds: ["project_website"],
    setup: { ...newWorkspace.setup, hasProject: true, hasContent: true, ...setup },
  });
  const resolve = (summary: OverviewSummary) => resolveGetStarted(summary, noLiveProjects, manager);

  it("lists only the steps the person can take", () => {
    const steps = (viewer: OverviewViewer) =>
      resolveGetStarted(newWorkspace, noLiveProjects, viewer)?.steps.map((step) => step.id);
    expect(steps(manager)).toEqual([
      "project",
      "content",
      "languageAssets",
      "job",
      "teammates",
      "delivery",
    ]);
    expect(steps({ ...manager, canInviteMembers: false, canManageJobs: false })).toEqual([
      "project",
      "content",
      "languageAssets",
      "delivery",
    ]);
    expect(steps(translator)).toBeUndefined();
  });

  it("goes on past the first content, up to the first delivery", () => {
    expect(resolve(withSetup({}))).toMatchObject({
      nextStep: "languageAssets",
      isBlank: false,
      firstProjectId: "project_website",
    });
    expect(resolve(withSetup({ hasLanguageAssets: true }))?.nextStep).toBe("job");
    expect(resolve(withSetup({ hasDelivery: true }))).toBeNull();
    expect(
      resolveGetStarted(withSetup({}), noLiveProjects, manager, { hasDownloaded: true }),
    ).toBeNull();
  });

  it("passes over the glossary and memory after a first job", () => {
    expect(resolve(withSetup({ hasJob: true }))?.nextStep).toBe("teammates");
    expect(resolve(withSetup({ hasJob: true, hasTeammates: true }))?.nextStep).toBe("delivery");
    expect(
      resolveGetStarted(withSetup({ hasJob: true, hasTeammates: true }), noLiveProjects, {
        ...manager,
        canAddContent: false,
      })?.nextStep,
    ).toBe("languageAssets");
  });

  it("leaves older workspaces alone once they have content", () => {
    expect(resolve(withSetup({ isNew: false }))).toBeNull();
    expect(resolve(withSetup({ isNew: false, hasContent: false }))?.nextStep).toBe("content");
  });

  it("leaves out what an older service does not say", () => {
    const older = {
      ...newWorkspace,
      setup: { hasProject: true, hasContent: false, hasTeammates: false },
    };
    expect(resolve(older)?.steps).toEqual([
      { id: "project", done: true },
      { id: "content", done: false },
      { id: "teammates", done: false },
    ]);
    expect(resolve({ ...older, setup: { ...older.setup, hasContent: true } })).toBeNull();
  });

  it("stays away from connected projects, also when they could not be read", () => {
    const live = { ...ready, data: [{ id: "live" }] };
    expect(resolveGetStarted(newWorkspace, live, manager)).toBeNull();
    expect(resolveGetStarted(newWorkspace, failed, manager)).toBeNull();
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

  it("splits the work into percents that add up to 100", () => {
    const split = (translated: number, approved: number) => {
      const progress = summarizeOverviewProgress([row("de", 1000, translated, approved)])!;
      return [progress.approvedPercent, progress.awaitingPercent, progress.untranslatedPercent];
    };
    expect(split(910, 615)).toEqual([61, 30, 9]);
    expect(split(996, 0)).toEqual([0, 99, 1]);
    // Half a percent stands for "<1%".
    expect(split(4, 0)).toEqual([0, 0.5, 100]);
    expect(split(619, 612)).toEqual([61, 0.5, 39]);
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

describe("mergeOverviewRisks", () => {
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
