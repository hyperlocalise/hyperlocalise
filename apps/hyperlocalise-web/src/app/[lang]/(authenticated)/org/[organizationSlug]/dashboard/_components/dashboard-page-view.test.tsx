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
import { render, screen, within } from "@testing-library/react";
import { IntlProvider } from "react-intl";
import { describe, expect, it, vi } from "vite-plus/test";

import { TooltipProvider } from "@/components/ui/tooltip";
import { dailySeriesDays } from "@/lib/workspace/overview-snapshot-model";

import { dashboardOverviewFixture } from "./dashboard.fixture";
import { DashboardPageView } from "./dashboard-page-view";

vi.mock("next/image", () => ({
  default: ({ alt }: { alt?: string }) => <img alt={alt ?? ""} />,
}));

vi.mock("next/link", () => ({
  default: ({ children, href }: { children: ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}));

function renderDashboard() {
  return render(
    <IntlProvider locale="en" messages={{}}>
      <TooltipProvider>
        <DashboardPageView
          organizationSlug="acme"
          overview={dashboardOverviewFixture}
          automationsEnabled
          onNewRequest={() => undefined}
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

    const jobsChart = screen.getByRole("group", { name: /Jobs by day:/ });
    expect(jobsChart).toHaveAccessibleName("Jobs by day: 4, 6, 5, 8, 7, 9, 9");

    const jobsCounts = dashboardOverviewFixture.metrics.jobs.series;
    const bars = within(jobsChart).getAllByRole("button");
    expect(bars.map((bar) => bar.getAttribute("aria-label"))).toEqual(
      dailySeriesDays().map((day, index) => formatBarLabel(day, jobsCounts[index] ?? 0)),
    );
    expect(bars[0]?.getAttribute("data-slot")).toBe("tooltip-trigger");
  });
});

describe("DashboardPageView section status", () => {
  it("makes the failed activity row one link with its status", () => {
    renderDashboard();

    const failedItem = dashboardOverviewFixture.activity[0]!;
    const links = screen
      .getAllByRole("link")
      .filter((link) => link.getAttribute("href") === failedItem.href);

    expect(links).toHaveLength(1);
    expect(links[0]).toHaveAccessibleName(/Help center.*Failed/);
    expect(within(links[0]!).getByRole("time")).toHaveAttribute("datetime", failedItem.updatedAt);
  });

  it("shows project icons and descriptions alongside recent timestamps", () => {
    renderDashboard();

    const project = dashboardOverviewFixture.projects[0]!;
    const automation = dashboardOverviewFixture.automations[0]!;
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
            overview={dashboardOverviewFixture}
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
    expect(screen.getByText("Workspace overview could not be loaded.")).toBeInTheDocument();
    expect(screen.getByText(dashboardOverviewFixture.projects[0]!.name)).toBeInTheDocument();
    expect(screen.getByText(dashboardOverviewFixture.board[0]!.title)).toBeInTheDocument();
    expect(
      screen.getAllByText(dashboardOverviewFixture.automations[0]!.name).length,
    ).toBeGreaterThan(0);
  });

  it("shows a metrics error instead of zero-filled counts", () => {
    render(
      <IntlProvider locale="en" messages={{}}>
        <TooltipProvider>
          <DashboardPageView
            organizationSlug="acme"
            overview={{
              ...dashboardOverviewFixture,
              metrics: {
                jobs: { count: 0, series: [0, 0, 0, 0, 0, 0, 0] },
                translations: { count: 0, series: [0, 0, 0, 0, 0, 0, 0] },
                automations: null,
                issues: { open: 0, p1: 0 },
              },
            }}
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

    expect(screen.getByText("Workspace overview could not be loaded.")).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: /Jobs by day:/ })).not.toBeInTheDocument();
    expect(screen.getByText(dashboardOverviewFixture.projects[0]!.name)).toBeInTheDocument();
  });
});
