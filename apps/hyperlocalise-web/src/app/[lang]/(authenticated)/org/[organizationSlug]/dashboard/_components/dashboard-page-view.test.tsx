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

import type { ComponentProps, ReactNode } from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { IntlProvider } from "react-intl";
import { describe, expect, it, vi } from "vite-plus/test";

import { TooltipProvider } from "@/components/ui/tooltip";
import { dailySeriesDays } from "@/packages/workspace/viewing-overview/overview";
import type { OverviewMode } from "@/packages/workspace/viewing-overview/overview-mode";

import {
  overviewAttentionStateFixture,
  overviewCaughtUpSnapshotFixture,
  overviewCaughtUpStateFixture,
  overviewDefaultStateFixture,
  overviewEmptyFixture,
  overviewFailedJobsStateFixture,
  overviewFixture,
  overviewPersonalStateFixture,
  overviewSetupStateFixture,
} from "@/packages/workspace/viewing-overview/viewing-overview.fixture";

import { DashboardPageView } from "./dashboard-page-view";

vi.mock("next/image", () => ({
  default: ({ alt }: { alt?: string }) => <img alt={alt ?? ""} />,
}));

vi.mock("next/link", () => ({
  default: ({ children, ...props }: { children: ReactNode; href: string }) => (
    <a {...props}>{children}</a>
  ),
}));

function renderDashboard(props: Partial<ComponentProps<typeof DashboardPageView>> = {}) {
  return render(
    <IntlProvider locale="en" messages={{}}>
      <TooltipProvider>
        <DashboardPageView
          organizationSlug="acme"
          overview={overviewFixture}
          adaptive={overviewDefaultStateFixture}
          automationsEnabled
          onNewRequest={() => undefined}
          {...props}
        />
      </TooltipProvider>
    </IntlProvider>,
  );
}

function formatBarLabel(day: Date, count: number) {
  const date = new Intl.DateTimeFormat("en", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  }).format(day);
  return `${date}: ${count}`;
}

describe("DashboardPageView sparkline", () => {
  it("labels each bar with its date and count", () => {
    renderDashboard();

    const jobsChart = screen.getByRole("slider", { name: /Jobs by day:/ });
    expect(jobsChart).toHaveAccessibleName("Jobs by day: 4, 6, 5, 8, 7, 9, 9");

    const jobsCounts = overviewFixture.metrics.jobs.series;
    const labels = dailySeriesDays().map((day, index) =>
      formatBarLabel(day, jobsCounts[index] ?? 0),
    );
    fireEvent.keyDown(jobsChart, { key: "Home" });
    for (const label of labels) {
      expect(jobsChart).toHaveAttribute("aria-valuetext", label);
      fireEvent.keyDown(jobsChart, { key: "ArrowRight" });
    }
  });
});

describe("DashboardPageView section status", () => {
  it("makes the failed activity row one link with its status", () => {
    renderDashboard();

    const failedItem = overviewFixture.activity[0]!;
    const links = screen
      .getAllByRole("link")
      .filter((link) => link.getAttribute("href") === failedItem.href);

    expect(links).toHaveLength(1);
    expect(links[0]).toHaveAccessibleName(/Help center.*Failed/);
    expect(within(links[0]!).getByRole("time")).toHaveAttribute("datetime", failedItem.updatedAt);
  });

  it("shows project icons and descriptions alongside recent timestamps", () => {
    renderDashboard();

    const project = overviewFixture.projects[0]!;
    const automation = overviewFixture.automations[0]!;
    const projectLink = screen
      .getAllByRole("link")
      .find((link) => link.getAttribute("href") === project.href)!;
    const automationLink = screen
      .getAllByRole("link")
      .find(
        (link) => link.getAttribute("href") === automation.href && within(link).queryByRole("time"),
      )!;

    expect(within(projectLink).getByText("🌐")).toBeInTheDocument();
    expect(within(projectLink).getByText("Marketing site and product copy")).toBeInTheDocument();
    expect(within(projectLink).queryByText("Native")).not.toBeInTheDocument();
    expect(screen.getByText("No description yet")).toBeInTheDocument();
    expect(within(projectLink).getByRole("time")).toHaveAttribute("datetime", project.latestJobAt);
    expect(within(automationLink).getByRole("time")).toHaveAttribute(
      "datetime",
      automation.updatedAt,
    );
  });

  it("keeps loaded sections visible while another section is still loading", () => {
    render(
      <IntlProvider locale="en" messages={{}}>
        <TooltipProvider>
          <DashboardPageView
            organizationSlug="acme"
            overview={overviewFixture}
            adaptive={overviewDefaultStateFixture}
            automationsEnabled
            sectionStatus={{
              metrics: { isLoading: true },
              activity: { isError: true },
              projects: { isLoading: false, isError: false },
              board: { isLoading: false, isError: false },
              automations: { isLoading: false, isError: false },
            }}
            onNewRequest={() => undefined}
          />
        </TooltipProvider>
      </IntlProvider>,
    );

    expect(screen.getByLabelText("Loading workspace overview")).toBeInTheDocument();
    expect(screen.getByText("Couldn't load the workspace overview.")).toBeInTheDocument();
    expect(screen.getByText(overviewFixture.projects[0]!.name)).toBeInTheDocument();
    expect(screen.getByText(overviewFixture.board[0]!.title)).toBeInTheDocument();
    expect(screen.getAllByText(overviewFixture.automations[0]!.name).length).toBeGreaterThan(0);
  });

  it("shows a metrics error instead of zero-filled counts", () => {
    render(
      <IntlProvider locale="en" messages={{}}>
        <TooltipProvider>
          <DashboardPageView
            organizationSlug="acme"
            overview={{
              ...overviewFixture,
              metrics: {
                jobs: { count: 0, series: [0, 0, 0, 0, 0, 0, 0] },
                translations: { count: 0, series: [0, 0, 0, 0, 0, 0, 0] },
                automations: null,
                issues: { open: 0, p1: 0 },
              },
            }}
            adaptive={overviewDefaultStateFixture}
            automationsEnabled
            sectionStatus={{
              metrics: { isLoading: false, isError: true },
              activity: { isLoading: false, isError: false },
              projects: { isLoading: false, isError: false },
              board: { isLoading: false, isError: false },
              automations: { isLoading: false, isError: false },
            }}
            onNewRequest={() => undefined}
          />
        </TooltipProvider>
      </IntlProvider>,
    );

    expect(screen.getByText("Couldn't load the workspace overview.")).toBeInTheDocument();
    expect(screen.queryByRole("slider", { name: /Jobs by day:/ })).not.toBeInTheDocument();
    expect(screen.getByText(overviewFixture.projects[0]!.name)).toBeInTheDocument();
  });
});

describe("DashboardPageView states", () => {
  it("summarises an active workspace and leaves the attention section out", () => {
    renderDashboard();

    expect(
      screen.getByText("6 open jobs across 2 projects. The next delivery is on Friday."),
    ).toBeInTheDocument();
    expect(screen.getByText("75% reviewed")).toBeInTheDocument();
    expect(screen.getByText("8% untranslated")).toBeInTheDocument();
    expect(screen.queryByText("Needs your attention")).not.toBeInTheDocument();
    expect(screen.queryByText("Connect your agent")).not.toBeInTheDocument();
    expect(screen.queryByText("Developer resources")).not.toBeInTheDocument();
  });

  it("lists risks with who has them and one named action each", () => {
    renderDashboard({ adaptive: overviewAttentionStateFixture, canManageJobs: true });

    expect(screen.getByText("3 items need your attention across 2 projects.")).toBeInTheDocument();
    const section = within(screen.getByRole("region", { name: "Needs your attention" }));
    expect(section.getByText("Sync blocked")).toBeInTheDocument();
    expect(section.getByText(/^Overdue, /)).toBeInTheDocument();
    expect(section.getByText(/No assignee/)).toBeInTheDocument();
    expect(section.getByText(/Sofia Ruiz/)).toBeInTheDocument();
    expect(section.getByRole("link", { name: /^Assign: Checkout/ })).toHaveAttribute(
      "href",
      "/org/acme/projects/project_website/jobs/job_checkout",
    );
    expect(section.getByRole("link", { name: /^Review: Terminology review/ })).toBeInTheDocument();
    expect(section.getByRole("link", { name: /^View error: Content sync/ })).toBeInTheDocument();
    expect(screen.getByText("1 failed run")).toBeInTheDocument();
  });

  it("does not offer to assign work to someone who cannot", () => {
    renderDashboard({ adaptive: overviewAttentionStateFixture });

    expect(screen.queryByRole("link", { name: /^Assign:/ })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /^View: Checkout/ })).toBeInTheDocument();
  });

  it("dismisses a failure and keeps Undo when the section would be empty", async () => {
    const dashboard = (props: Partial<ComponentProps<typeof DashboardPageView>>) => (
      <IntlProvider locale="en" messages={{}}>
        <TooltipProvider>
          <DashboardPageView
            organizationSlug="acme"
            overview={overviewFixture}
            adaptive={overviewFailedJobsStateFixture}
            onNewRequest={() => undefined}
            {...props}
          />
        </TooltipProvider>
      </IntlProvider>
    );
    const failureDismissal = {
      onSetDismissed: vi.fn(async () => undefined),
      onReload: vi.fn(async () => undefined),
    };
    const { rerender } = render(dashboard({ failureDismissal }));
    const dismiss = screen.getByRole("button", { name: /^Dismiss: en-US.json/ });
    dismiss.focus();
    fireEvent.click(dismiss);

    const undo = await screen.findByRole("button", { name: /^Undo: en-US.json/ });
    expect(failureDismissal.onSetDismissed).toHaveBeenCalledWith(
      expect.objectContaining({ id: "job_en-US.json" }),
      true,
    );
    expect(screen.queryByRole("link", { name: /^View error: en-US.json/ })).not.toBeInTheDocument();
    await waitFor(() => expect(undo).toBeEnabled());

    rerender(dashboard({ failureDismissal, adaptive: overviewDefaultStateFixture }));
    expect(screen.getByRole("region", { name: "Needs your attention" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /^Undo: en-US.json/ }));
    await waitFor(() =>
      expect(failureDismissal.onSetDismissed).toHaveBeenLastCalledWith(
        expect.objectContaining({ id: "job_en-US.json" }),
        false,
      ),
    );
    await waitFor(() =>
      expect(screen.queryByRole("region", { name: "Needs your attention" })).toBeNull(),
    );
  });

  it("shows a dismissed failure as failed again when a retry failed", async () => {
    const failureDismissal = {
      onSetDismissed: async () => undefined,
      onReload: async () => undefined,
    };
    const dashboard = (adaptive: typeof overviewFailedJobsStateFixture) => (
      <IntlProvider locale="en" messages={{}}>
        <TooltipProvider>
          <DashboardPageView
            organizationSlug="acme"
            overview={overviewFixture}
            adaptive={adaptive}
            failureDismissal={failureDismissal}
            onNewRequest={() => undefined}
          />
        </TooltipProvider>
      </IntlProvider>
    );
    const { rerender } = render(dashboard(overviewFailedJobsStateFixture));
    fireEvent.click(screen.getByRole("button", { name: /^Dismiss: en-US.json/ }));
    await screen.findByRole("button", { name: /^Undo: en-US.json/ });

    rerender(dashboard(overviewDefaultStateFixture));
    expect(screen.getByRole("button", { name: /^Undo: en-US.json/ })).toBeInTheDocument();
    rerender(dashboard(overviewFailedJobsStateFixture));
    // The announcement for screen readers has the same text, outside the section.
    const section = within(screen.getByRole("region", { name: "Needs your attention" }));
    expect(section.queryByText("Dismissed")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Dismiss: en-US.json/ })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /^View error: en-US.json/ })).toBeInTheDocument();
  });

  it("says on the row why a failure was not dismissed", async () => {
    renderDashboard({
      adaptive: overviewFailedJobsStateFixture,
      failureDismissal: {
        onSetDismissed: () => Promise.reject(new Error("This job changed in the meantime.")),
        onReload: async () => undefined,
      },
    });
    fireEvent.click(screen.getByRole("button", { name: /^Dismiss: help-center.json/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent("This job changed in the meantime.");
    expect(screen.getByRole("button", { name: /^Dismiss: help-center.json/ })).toBeInTheDocument();
  });

  it("offers no Dismiss on work that is only late", () => {
    renderDashboard({
      adaptive: overviewAttentionStateFixture,
      failureDismissal: { onSetDismissed: async () => undefined, onReload: async () => undefined },
    });
    expect(screen.queryByRole("button", { name: /^Dismiss:/ })).not.toBeInTheDocument();
  });

  it("offers to load risks again after a failure", () => {
    const retryAttention = vi.fn();
    renderDashboard({
      adaptive: {
        ...overviewDefaultStateFixture,
        mode: { kind: "default", work: null, attentionFailed: true },
        retryAttention,
      },
    });

    expect(screen.getByRole("alert")).toHaveTextContent("Couldn't load late and failed work");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(retryAttention).toHaveBeenCalledOnce();
    expect(screen.getByText(overviewFixture.projects[0]!.name)).toBeInTheDocument();
  });

  it("puts a translator's assignments first, with what is left in each", () => {
    renderDashboard({ adaptive: overviewPersonalStateFixture, automationsEnabled: false });

    expect(
      screen.getByText("You have 3 assignments in German (Germany). 1 is due today."),
    ).toBeInTheDocument();
    expect(screen.getByText(/124 words left/)).toBeInTheDocument();
    expect(screen.getByText(/42 words to translate/)).toBeInTheDocument();
    expect(screen.getByText(/18 strings to review/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Continue: Home page" })).toHaveAttribute(
      "href",
      expect.stringContaining("/jobs/job_home/strings"),
    );
    expect(screen.getByRole("link", { name: "Translate: Onboarding" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Review: Help articles" })).toBeInTheDocument();
    expect(screen.getByText(/Asked Sofia Ruiz/)).toBeInTheDocument();
    expect(screen.queryByText("Activity")).not.toBeInTheDocument();
  });

  it("gives no assignment total while part of the list is missing", () => {
    renderDashboard({
      adaptive: {
        ...overviewPersonalStateFixture,
        mode: {
          kind: "personal",
          assignments: [],
          isPartial: true,
          isCapped: false,
          isOutdated: false,
        },
        personal: { data: undefined, isLoading: false, isError: true },
      },
    });

    expect(screen.queryByText(/You have/)).not.toBeInTheDocument();
    expect(screen.getByText("Couldn't load your assignments.")).toBeInTheDocument();
    expect(screen.queryByText("Nothing is waiting for a reply.")).not.toBeInTheDocument();
  });

  it("keeps the assignments and offers a retry when they could not be updated", () => {
    const retryAssignments = vi.fn();
    renderDashboard({
      adaptive: {
        ...overviewPersonalStateFixture,
        mode: { ...overviewPersonalStateFixture.mode, isOutdated: true } as OverviewMode,
        retryAssignments,
      },
    });

    expect(screen.getByText(/this list may be out of date/)).toBeInTheDocument();
    expect(screen.queryByText(/You have/)).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Continue: Home page" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(retryAssignments).toHaveBeenCalledOnce();
  });

  it("gives no assignment total when the list was cut off", () => {
    renderDashboard({
      adaptive: {
        ...overviewPersonalStateFixture,
        mode: { ...overviewPersonalStateFixture.mode, isCapped: true } as OverviewMode,
      },
    });

    expect(screen.queryByText(/You have/)).not.toBeInTheDocument();
    expect(screen.getByText(/some may be missing here/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Continue: Home page" })).toBeInTheDocument();
  });

  it("guides a new workspace without charts or a request button", () => {
    renderDashboard({
      adaptive: overviewSetupStateFixture,
      overview: overviewEmptyFixture,
    });

    expect(screen.getByText("0 of 6 done")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Create project: Create your first project" }),
    ).toHaveAttribute("href", "/org/acme/projects?create=1");
    expect(screen.getByText("No workflows yet")).toBeInTheDocument();
    expect(screen.getByText("No questions yet")).toBeInTheDocument();
    expect(screen.getByText("Connect your agent")).toBeInTheDocument();
    expect(screen.queryByRole("slider", { name: /by day/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "New request" })).not.toBeInTheDocument();
  });

  it("confirms completion and hides the empty queues", () => {
    renderDashboard({
      adaptive: overviewCaughtUpStateFixture,
      overview: overviewCaughtUpSnapshotFixture,
    });

    expect(
      screen.getByText("You’re all caught up. All 14 languages have been reviewed."),
    ).toBeInTheDocument();
    expect(screen.getByText("All runs succeeded")).toBeInTheDocument();
    expect(screen.getByText("3 resolved this week")).toBeInTheDocument();
    expect(screen.getAllByText("Reviewed")).toHaveLength(3);
    expect(screen.queryByText("View queries")).not.toBeInTheDocument();
    expect(screen.getByText("Activity")).toBeInTheDocument();
  });

  it("leaves Queries and Automations out when they are not available", () => {
    renderDashboard({ automationsEnabled: false, queriesEnabled: false });

    expect(screen.queryByText("Open queries")).not.toBeInTheDocument();
    expect(screen.queryByText("View queries")).not.toBeInTheDocument();
    expect(screen.queryByText("View automations")).not.toBeInTheDocument();
  });
});

describe("DashboardPageView greeting", () => {
  const greeting = (container: HTMLElement) =>
    container.querySelector("[data-slot=overview-greeting] [lang]");

  it("greets in the language of the assigned work", () => {
    const { container } = renderDashboard({ adaptive: overviewPersonalStateFixture });

    expect(greeting(container)).toHaveAttribute("lang", "de-DE");
    expect(greeting(container)).toHaveTextContent("Guten Morgen");
  });

  it("greets in a workspace language when everything is done", () => {
    const { container } = renderDashboard({ adaptive: overviewCaughtUpStateFixture });

    expect(greeting(container)).toBeInTheDocument();
  });

  it("stays away from late work and new workspaces", () => {
    for (const adaptive of [overviewAttentionStateFixture, overviewSetupStateFixture]) {
      const { container, unmount } = renderDashboard({ adaptive });
      expect(greeting(container)).toBeNull();
      unmount();
    }
  });
});
