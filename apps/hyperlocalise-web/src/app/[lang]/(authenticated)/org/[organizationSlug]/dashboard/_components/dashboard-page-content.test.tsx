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
// @vitest-environment happy-dom

import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, waitFor } from "@testing-library/react";
import { IntlProvider } from "react-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import type { WorkspaceOverviewSnapshot } from "@/packages/workspace/viewing-overview/overview";

import { DashboardPageContent } from "./dashboard-page-content";
import { overviewJobFixture } from "./overview-jobs.fixture";
import type { OverviewSectionStatuses } from "@/packages/workspace/viewing-overview/overview-page";
import {
  overviewFixture,
  overviewRiskFixture,
  overviewSummaryFixture,
} from "@/packages/workspace/viewing-overview/viewing-overview.fixture";
import type {
  OverviewAdaptiveState,
  OverviewViewer,
} from "@/packages/workspace/viewing-overview/overview-mode";

const apiMocks = vi.hoisted(() => ({
  metrics: vi.fn(),
  activity: vi.fn(),
  projects: vi.fn(),
  board: vi.fn(),
  automations: vi.fn(),
  liveProjects: vi.fn(),
  summary: vi.fn(),
  risks: vi.fn(),
  personal: vi.fn(),
  workload: vi.fn(),
  localeProgress: vi.fn(),
  jobs: vi.fn(),
  tmsJobs: vi.fn(),
  provider: vi.fn(),
  qaReports: vi.fn(),
  account: vi.fn(),
}));

let latestViewProps: {
  overview: WorkspaceOverviewSnapshot;
  automationsEnabled?: boolean;
  sectionStatus?: OverviewSectionStatuses;
  adaptive: OverviewAdaptiveState;
  onHideGetStarted?: () => void;
} | null = null;

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("next/link", () => ({
  default: ({ children, href }: { children: ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}));

vi.mock("@/components/app-shell/store/app-shell-store-context", () => ({
  useAppShellStore: () => ({ chatDock: { openNewTab: vi.fn() } }),
  useExternalTmsEnabled: () => true,
}));

vi.mock("@/components/user-preferences/user-preferences-provider", () => ({
  useOptionalUserPreferences: () => apiMocks.account(),
}));

vi.mock("@/components/qa/workspace-qa-attention-card", () => ({
  WorkspaceQaAttentionCard: () => null,
}));

vi.mock("./slack-connect-invite-banner", () => ({
  SlackConnectInviteBanner: () => null,
}));

vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({
    client: {
      overview: {
        metrics: apiMocks.metrics,
        activity: apiMocks.activity,
        projects: apiMocks.projects,
        board: apiMocks.board,
        automations: apiMocks.automations,
        summary: apiMocks.summary,
        risks: apiMocks.risks,
        personal: apiMocks.personal,
        workload: apiMocks.workload,
      },
      project: { localeProgress: apiMocks.localeProgress },
      job: { list: apiMocks.jobs },
    },
    loading: false,
  }),
}));

vi.mock("../../_hooks/use-tms-live-projects", () => ({
  useTmsLiveProjects: () => apiMocks.liveProjects(),
}));

vi.mock("../../_hooks/use-active-tms-provider", () => ({
  useActiveTmsProvider: () => apiMocks.provider(),
}));

vi.mock("@/lib/qa/use-workspace-qa-reports", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/qa/use-workspace-qa-reports")>()),
  useWorkspaceQaReports: () => apiMocks.qaReports(),
}));

vi.mock("../../jobs/_components/workspace-jobs-query", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../jobs/_components/workspace-jobs-query")>()),
  fetchTmsWorkspaceJobs: (_api: unknown, _slug: string, _message: string, mine = false) =>
    apiMocks.tmsJobs(mine),
}));

vi.mock("./dashboard-page-view", () => ({
  DashboardPageView: (props: {
    overview: WorkspaceOverviewSnapshot;
    automationsEnabled?: boolean;
    sectionStatus?: OverviewSectionStatuses;
    adaptive: OverviewAdaptiveState;
  }) => {
    latestViewProps = props;
    return <div data-testid="dashboard-view" />;
  },
}));

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const manager: OverviewViewer = {
  isContributor: false,
  canManageJobs: true,
  canCreateProject: true,
  canAddContent: true,
  canInviteMembers: true,
  canImportLanguageAssets: true,
};
const noRisks = {
  native: { total: 0, items: [] },
  connected: { total: 0, items: [] },
};
const noWork = { openJobCount: 0, projectIds: [], nextDueAt: null };

function renderDashboard(
  automationsEnabled = true,
  {
    viewer = manager,
    queriesEnabled = true,
  }: { viewer?: OverviewViewer; queriesEnabled?: boolean } = {},
) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  return {
    queryClient,
    ...render(
      <QueryClientProvider client={queryClient}>
        <IntlProvider locale="en" messages={{}}>
          <DashboardPageContent
            organizationSlug="acme"
            userId="user_1"
            automationsEnabled={automationsEnabled}
            queriesEnabled={queriesEnabled}
            viewer={viewer}
          />
        </IntlProvider>
      </QueryClientProvider>,
    ),
  };
}

describe("DashboardPageContent", () => {
  beforeEach(() => {
    latestViewProps = null;
    apiMocks.account.mockReset();
    apiMocks.account.mockReturnValue(null);
    apiMocks.metrics.mockReset();
    apiMocks.activity.mockReset();
    apiMocks.projects.mockReset();
    apiMocks.board.mockReset();
    apiMocks.automations.mockReset();
    apiMocks.liveProjects.mockReset();
    apiMocks.liveProjects.mockReturnValue({
      data: [],
      isLoading: false,
      isError: false,
      isFetching: false,
    });
    for (const mock of [
      apiMocks.summary,
      apiMocks.risks,
      apiMocks.personal,
      apiMocks.workload,
      apiMocks.localeProgress,
      apiMocks.jobs,
      apiMocks.tmsJobs,
    ]) {
      mock.mockReset();
    }
    // Progress of connected projects comes from this app's own API.
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ locales: [] })),
    );
    apiMocks.summary.mockResolvedValue({ summary: overviewSummaryFixture });
    apiMocks.risks.mockResolvedValue({ risks: noRisks });
    apiMocks.personal.mockRejectedValue(new Error("not asked for"));
    apiMocks.workload.mockResolvedValue({ workload: [] });
    apiMocks.localeProgress.mockResolvedValue({ locales: [] });
    apiMocks.jobs.mockResolvedValue({ jobs: [] });
    apiMocks.tmsJobs.mockResolvedValue([]);
    apiMocks.provider.mockReturnValue({ data: null, isLoading: false, isError: false });
    apiMocks.qaReports.mockReturnValue({
      data: { reports: [] },
      isLoading: false,
      isError: false,
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("loads overview sections from dedicated go-svc endpoints", async () => {
    apiMocks.metrics.mockResolvedValue({ metrics: overviewFixture.metrics });
    apiMocks.activity.mockResolvedValue({ activity: overviewFixture.activity });
    apiMocks.projects.mockResolvedValue({ projects: overviewFixture.projects });
    apiMocks.board.mockResolvedValue({ board: overviewFixture.board });
    apiMocks.automations.mockResolvedValue({ automations: overviewFixture.automations });

    renderDashboard();

    await waitFor(() => {
      expect(latestViewProps?.overview.metrics.jobs.count).toBe(48);
      expect(latestViewProps?.overview.activity).toHaveLength(4);
      expect(latestViewProps?.overview.projects).toHaveLength(3);
      expect(latestViewProps?.overview.board).toHaveLength(3);
      expect(latestViewProps?.overview.automations).toHaveLength(3);
    });

    expect(apiMocks.metrics).toHaveBeenCalledWith("acme");
    expect(apiMocks.activity).toHaveBeenCalledWith("acme");
    expect(apiMocks.projects).toHaveBeenCalledWith("acme", {});
    expect(apiMocks.board).toHaveBeenCalledWith("acme");
    expect(apiMocks.automations).toHaveBeenCalledWith("acme");
  });

  it("loads stored extras for the live preview project ids", async () => {
    apiMocks.metrics.mockResolvedValue({ metrics: overviewFixture.metrics });
    apiMocks.activity.mockResolvedValue({ activity: [] });
    apiMocks.projects.mockResolvedValue({ projects: overviewFixture.projects });
    apiMocks.board.mockResolvedValue({ board: [] });
    apiMocks.automations.mockResolvedValue({ automations: [] });
    apiMocks.liveProjects.mockReturnValue({
      data: [
        { id: "ext:crowdin:oldest", name: "Oldest" },
        { id: "ext:crowdin:older", name: "Older" },
        { id: "ext:crowdin:newer", name: "Newer" },
        { id: "ext:crowdin:newest", name: "Newest" },
      ],
      isLoading: false,
      isError: false,
      isFetching: false,
    });

    renderDashboard();

    await waitFor(() => {
      expect(apiMocks.projects).toHaveBeenCalledWith("acme", {
        query: { id: ["ext:crowdin:oldest", "ext:crowdin:older", "ext:crowdin:newer"] },
      });
    });
  });

  it("lets activity render while metrics is still loading", async () => {
    const metrics = deferred<{ metrics: WorkspaceOverviewSnapshot["metrics"] }>();
    apiMocks.metrics.mockReturnValue(metrics.promise);
    apiMocks.activity.mockResolvedValue({ activity: overviewFixture.activity });
    apiMocks.projects.mockResolvedValue({ projects: [] });
    apiMocks.board.mockResolvedValue({ board: [] });
    apiMocks.automations.mockResolvedValue({ automations: [] });

    renderDashboard();

    await waitFor(() => {
      expect(latestViewProps?.sectionStatus?.metrics?.isLoading).toBe(true);
      expect(latestViewProps?.sectionStatus?.activity?.isLoading).toBe(false);
      expect(latestViewProps?.overview.activity[0]?.id).toBe("job_failed_sync");
    });
  });

  it("keeps stored projects when live TMS fails", async () => {
    apiMocks.metrics.mockResolvedValue({ metrics: overviewFixture.metrics });
    apiMocks.activity.mockResolvedValue({ activity: [] });
    apiMocks.projects.mockResolvedValue({ projects: overviewFixture.projects });
    apiMocks.board.mockResolvedValue({ board: [] });
    apiMocks.automations.mockResolvedValue({ automations: [] });
    apiMocks.liveProjects.mockReturnValue({
      data: undefined,
      isLoading: false,
      isError: true,
      isFetching: false,
    });

    renderDashboard();

    await waitFor(() => {
      expect(latestViewProps?.overview.projects.map((project) => project.id)).toEqual(
        overviewFixture.projects.map((project) => project.id),
      );
      expect(latestViewProps?.sectionStatus?.projects?.isError).toBe(false);
    });
  });

  it("marks metrics as failed instead of leaving zero counts as success", async () => {
    apiMocks.metrics.mockRejectedValue(new Error("metrics unavailable"));
    apiMocks.activity.mockResolvedValue({ activity: overviewFixture.activity });
    apiMocks.projects.mockResolvedValue({ projects: [] });
    apiMocks.board.mockResolvedValue({ board: [] });
    apiMocks.automations.mockResolvedValue({ automations: [] });

    renderDashboard();

    await waitFor(() => {
      expect(latestViewProps?.sectionStatus?.metrics?.isError).toBe(true);
      expect(latestViewProps?.sectionStatus?.activity?.isError).toBe(false);
      expect(latestViewProps?.overview.metrics.jobs.count).toBe(0);
    });
  });

  it("keeps cached metrics visible when a refresh fails", async () => {
    apiMocks.metrics
      .mockResolvedValueOnce({ metrics: overviewFixture.metrics })
      .mockRejectedValueOnce(new Error("metrics refresh failed"));
    apiMocks.activity.mockResolvedValue({ activity: [] });
    apiMocks.projects.mockResolvedValue({ projects: [] });
    apiMocks.board.mockResolvedValue({ board: [] });
    apiMocks.automations.mockResolvedValue({ automations: [] });

    const { queryClient } = renderDashboard();

    await waitFor(() => {
      expect(latestViewProps?.overview.metrics.jobs.count).toBe(48);
      expect(latestViewProps?.sectionStatus?.metrics?.isError).toBe(false);
    });

    await queryClient.refetchQueries({ queryKey: ["workspace-overview", "acme", "metrics"] });

    await waitFor(() => {
      expect(latestViewProps?.overview.metrics.jobs.count).toBe(48);
      expect(latestViewProps?.sectionStatus?.metrics?.isError).toBe(false);
    });
  });

  it("does not fetch automations when the feature is off", async () => {
    apiMocks.metrics.mockResolvedValue({ metrics: overviewFixture.metrics });
    apiMocks.activity.mockResolvedValue({ activity: [] });
    apiMocks.projects.mockResolvedValue({ projects: [] });
    apiMocks.board.mockResolvedValue({ board: [] });

    renderDashboard(false);

    await waitFor(() => {
      expect(latestViewProps?.automationsEnabled).toBe(false);
      expect(latestViewProps?.overview.automations).toEqual([]);
    });

    expect(apiMocks.automations).not.toHaveBeenCalled();
  });

  describe("states", () => {
    const reviewedProject = {
      locales: [
        {
          locale: "de-DE",
          translationProgress: 100,
          approvalProgress: 100,
          words: { total: 10, translated: 10, approved: 10 },
          phrases: { total: 2, translated: 2, approved: 2 },
          lastActivityAt: null,
        },
      ],
    };
    const doneSummary = { ...overviewSummaryFixture, native: noWork, connected: noWork };
    const translator: OverviewViewer = {
      isContributor: true,
      canManageJobs: false,
      canCreateProject: false,
      canAddContent: false,
      canInviteMembers: false,
      canImportLanguageAssets: false,
    };

    beforeEach(() => {
      apiMocks.metrics.mockResolvedValue({
        metrics: { ...overviewFixture.metrics, issues: { open: 0, p1: 0 } },
      });
      apiMocks.activity.mockResolvedValue({ activity: [] });
      apiMocks.projects.mockResolvedValue({ projects: overviewFixture.projects });
      apiMocks.board.mockResolvedValue({ board: [] });
      apiMocks.automations.mockResolvedValue({ automations: [] });
    });

    it("confirms completion after the last work is done", async () => {
      apiMocks.localeProgress.mockResolvedValue(reviewedProject);
      const { queryClient } = renderDashboard();
      await waitFor(() => expect(latestViewProps?.adaptive.mode.kind).toBe("default"));

      apiMocks.summary.mockResolvedValue({ summary: doneSummary });
      await queryClient.refetchQueries({ queryKey: ["workspace-overview", "acme", "summary"] });
      await waitFor(() =>
        expect(latestViewProps?.adaptive.mode).toEqual({ kind: "caught_up", languageCount: 1 }),
      );
    });

    it("does not confirm completion while one project's progress is missing", async () => {
      apiMocks.summary.mockResolvedValue({ summary: doneSummary });
      apiMocks.localeProgress.mockImplementation(async (_slug: string, id: string) => {
        if (id === "project_docs") throw new Error("progress unavailable");
        return reviewedProject;
      });
      renderDashboard();

      await waitFor(() => {
        expect(latestViewProps?.adaptive.mode.kind).toBe("default");
        expect(latestViewProps?.adaptive.progressByProjectId.get("project_docs")).toEqual({
          status: "unavailable",
        });
      });
      expect(latestViewProps?.adaptive.progressByProjectId.get("project_website")?.status).toBe(
        "ready",
      );
    });

    it("shows a manager unresolved risks", async () => {
      apiMocks.risks.mockResolvedValue({
        risks: { ...noRisks, native: { total: 1, items: [overviewRiskFixture()] } },
      });
      renderDashboard();

      await waitFor(() => expect(latestViewProps?.adaptive.mode.kind).toBe("attention"));
      expect(apiMocks.jobs).not.toHaveBeenCalled();
      expect(apiMocks.personal).not.toHaveBeenCalled();
      expect(apiMocks.tmsJobs).not.toHaveBeenCalled();
    });

    it("reads late connected jobs live from the provider", async () => {
      apiMocks.provider.mockReturnValue({
        data: { providerKind: "crowdin" },
        isLoading: false,
        isError: false,
      });
      apiMocks.tmsJobs.mockResolvedValue([
        overviewJobFixture({ id: "ext_1", externalDueDate: "2020-01-01T00:00:00.000Z" }),
      ]);
      renderDashboard();

      await waitFor(() =>
        expect(latestViewProps?.adaptive.mode).toMatchObject({
          kind: "attention",
          risks: { total: 1, items: [{ id: "ext_1", kind: "overdue" }] },
        }),
      );
    });

    it("loads a translator's assignments with what is left in them", async () => {
      apiMocks.jobs.mockResolvedValue({ jobs: [overviewJobFixture()] });
      renderDashboard(false, { viewer: translator });

      await waitFor(() => {
        expect(latestViewProps?.adaptive.mode).toMatchObject({ kind: "personal" });
        expect(apiMocks.workload).toHaveBeenCalledWith("acme", ["job_home"]);
      });
      const assigned = { limit: 100, relationship: "assigned" };
      expect(apiMocks.jobs).toHaveBeenCalledWith("acme", { ...assigned, open: true });
      expect(apiMocks.jobs).toHaveBeenCalledWith("acme", { ...assigned, status: "failed" });
      expect(apiMocks.tmsJobs).toHaveBeenCalledWith(true);
    });

    it("keeps the assignments shown and says so when a refresh fails", async () => {
      apiMocks.jobs.mockResolvedValue({ jobs: [overviewJobFixture()] });
      const { queryClient } = renderDashboard(false, { viewer: translator });
      await waitFor(() =>
        expect(latestViewProps?.adaptive.mode).toMatchObject({
          kind: "personal",
          isOutdated: false,
        }),
      );

      apiMocks.jobs.mockRejectedValue(new Error("unavailable"));
      await queryClient.refetchQueries({ queryKey: ["jobs", "acme", "native"] });
      await waitFor(() =>
        expect(latestViewProps?.adaptive.mode).toMatchObject({
          kind: "personal",
          assignments: [{ id: "job_home" }],
          isPartial: false,
          isOutdated: true,
        }),
      );

      apiMocks.jobs.mockResolvedValue({ jobs: [overviewJobFixture()] });
      latestViewProps!.adaptive.retryAssignments();
      await waitFor(() =>
        expect(latestViewProps?.adaptive.mode).toMatchObject({ isOutdated: false }),
      );
    });

    it("says when there are more assignments than one list holds", async () => {
      apiMocks.jobs.mockImplementation(async (_slug: string, query: { open?: boolean }) => ({
        jobs: query.open
          ? Array.from({ length: 100 }, (_, index) => overviewJobFixture({ id: `job_${index}` }))
          : [overviewJobFixture({ id: "job_failed", status: "failed" })],
      }));
      renderDashboard(false, { viewer: translator });

      await waitFor(() =>
        expect(latestViewProps?.adaptive.mode).toMatchObject({
          kind: "personal",
          isPartial: false,
          isCapped: true,
        }),
      );
    });

    it("finds work that became late while the page was open", async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      try {
        renderDashboard();
        await waitFor(() => expect(latestViewProps?.adaptive.mode.kind).toBe("default"));
        const openedAt = latestViewProps!.adaptive.now;

        apiMocks.risks.mockResolvedValue({
          risks: { ...noRisks, native: { total: 1, items: [overviewRiskFixture()] } },
        });
        await act(() => vi.advanceTimersByTimeAsync(60_000));
        expect(latestViewProps!.adaptive.now).toBeGreaterThanOrEqual(openedAt + 59_000);
        await act(() => vi.advanceTimersByTimeAsync(61_000));
        await waitFor(() => expect(latestViewProps?.adaptive.mode.kind).toBe("attention"));
      } finally {
        vi.useRealTimers();
      }
    });

    it("shows the first steps until they are hidden, and keeps that on the account", async () => {
      const update = vi.fn().mockResolvedValue(undefined);
      const account = (overrides: object) => ({
        isLoading: false,
        isError: false,
        joinedAt: null,
        preferences: { editorTipsSeen: ["news:1"] },
        update,
        ...overrides,
      });
      apiMocks.summary.mockResolvedValue({
        summary: {
          ...doneSummary,
          setup: { ...doneSummary.setup, hasTeammates: false, hasDelivery: false, isNew: true },
        },
      });

      apiMocks.account.mockReturnValue(account({ isLoading: true }));
      const loading = renderDashboard();
      await waitFor(() => expect(latestViewProps?.adaptive.summary).toBeDefined());
      expect(latestViewProps?.adaptive.mode.kind).toBe("loading");
      loading.unmount();

      apiMocks.account.mockReturnValue(account({}));
      renderDashboard();
      await waitFor(() => expect(latestViewProps?.adaptive.getStarted?.nextStep).toBe("teammates"));
      act(() => latestViewProps?.onHideGetStarted?.());
      expect(latestViewProps?.adaptive.getStarted).toBeNull();
      expect(update).toHaveBeenCalledWith({
        editorTipsSeen: ["news:1", expect.stringMatching(/^getstarted:hidden:/)],
      });
    });

    it("does not ask for queries without access to them", async () => {
      renderDashboard(false, { queriesEnabled: false });

      await waitFor(() => expect(latestViewProps?.adaptive.mode.kind).toBe("default"));
      expect(apiMocks.board).not.toHaveBeenCalled();
    });
  });
});
