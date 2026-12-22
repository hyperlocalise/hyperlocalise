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
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect } from "storybook/test";

import { dashboardOverviewEmptyFixture, dashboardOverviewFixture } from "./dashboard.fixture";
import { DashboardPageView } from "./dashboard-page-view";
import {
  overviewAttentionStateFixture,
  overviewCaughtUpSnapshotFixture,
  overviewCaughtUpStateFixture,
  overviewDefaultStateFixture,
  overviewPersonalStateFixture,
  overviewRiskFixture,
  overviewSetupStateFixture,
} from "./overview-state.fixture";
import type { OverviewMode } from "./overview-state-model";
import { SlackConnectInviteBannerView } from "./slack-connect-invite-banner";

const organizationSlug = "acme";

const meta = {
  title: "App/Dashboard/Page",
  component: DashboardPageView,
  parameters: {
    layout: "fullscreen",
  },
  args: {
    organizationSlug,
    overview: dashboardOverviewFixture,
    adaptive: overviewDefaultStateFixture,
    automationsEnabled: true,
    canManageJobs: true,
    isLoading: false,
    isError: false,
    onNewRequest: () => undefined,
  },
} satisfies Meta<typeof DashboardPageView>;

export default meta;
type Story = StoryObj<typeof meta>;

export const SlackConnectCreate: Story = {
  args: {
    adaptive: overviewSetupStateFixture,
    overview: dashboardOverviewEmptyFixture,
    slackConnectCard: (
      <SlackConnectInviteBannerView
        invited={false}
        onDismiss={() => undefined}
        onRequest={() => undefined}
      />
    ),
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Request Slack channel")).toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: "Request invite" })).toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: "Dismiss" })).toBeInTheDocument();
  },
};

export const SlackConnectInviteReadOnly: Story = {
  args: {
    adaptive: overviewSetupStateFixture,
    overview: dashboardOverviewEmptyFixture,
    slackConnectCard: (
      <SlackConnectInviteBannerView
        invited
        canManage={false}
        onDismiss={() => undefined}
        onRequest={() => undefined}
      />
    ),
  },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByText("We've invited your team to a shared Slack channel"),
    ).toBeInTheDocument();
    await expect(canvas.queryByRole("button", { name: "Request invite" })).not.toBeInTheDocument();
    await expect(canvas.queryByRole("button", { name: "Dismiss" })).not.toBeInTheDocument();
  },
};

export const SlackConnectInvite: Story = {
  args: {
    adaptive: overviewSetupStateFixture,
    overview: dashboardOverviewEmptyFixture,
    slackConnectCard: (
      <SlackConnectInviteBannerView
        invited
        onDismiss={() => undefined}
        onRequest={() => undefined}
      />
    ),
  },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByText("We've invited your team to a shared Slack channel"),
    ).toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: "Request invite" })).toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: "Dismiss" })).toBeInTheDocument();
  },
};

export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("heading", { name: "Overview" })).toBeInTheDocument();
    await expect(
      canvas.getByText("6 open jobs across 2 projects. The next delivery is on Friday."),
    ).toBeInTheDocument();
    await expect(canvas.queryByText("Needs your attention")).not.toBeInTheDocument();
    await expect(canvas.queryByText("Connect your agent")).not.toBeInTheDocument();
    await expect(canvas.getByText("2 marked P1")).toBeInTheDocument();
    await expect(canvas.getByText("Activity")).toBeInTheDocument();
    await expect(canvas.getByText("Projects")).toBeInTheDocument();
    await expect(canvas.getByText("Queries")).toBeInTheDocument();
    await expect(canvas.getByText("View automations")).toBeInTheDocument();
    await expect(canvas.getByText("WEB-1")).toBeInTheDocument();
    await expect(canvas.getByText("Missing CTA on checkout")).toBeInTheDocument();
    await expect(canvas.queryByText("My jobs")).not.toBeInTheDocument();
    await expect(canvas.queryByText("Integrations")).not.toBeInTheDocument();
  },
};

export const AutomationsDisabled: Story = {
  args: {
    automationsEnabled: false,
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Queries")).toBeInTheDocument();
    await expect(canvas.queryByText("View automations")).not.toBeInTheDocument();
    await expect(canvas.queryByText("1 paused")).not.toBeInTheDocument();
  },
};

export const AtRisk: Story = {
  args: { adaptive: overviewAttentionStateFixture },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByText("3 items need your attention across 2 projects."),
    ).toBeInTheDocument();
    await expect(canvas.getByRole("link", { name: /^Assign: Checkout/ })).toBeInTheDocument();
    await expect(canvas.getByText("2 days overdue")).toBeInTheDocument();
  },
};

export const AssignedWork: Story = {
  args: { adaptive: overviewPersonalStateFixture, automationsEnabled: false },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("link", { name: "Continue: Home page" })).toBeInTheDocument();
    await expect(canvas.getByText(/124 words left/)).toBeInTheDocument();
    await expect(canvas.getByText("Waiting on others")).toBeInTheDocument();
  },
};

export const AssignedWorkPartial: Story = {
  args: {
    automationsEnabled: false,
    adaptive: {
      ...overviewPersonalStateFixture,
      mode: { ...overviewPersonalStateFixture.mode, isPartial: true } as OverviewMode,
      workloadByJobId: new Map(),
    },
  },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByText("Some of your assignments could not be loaded."),
    ).toBeInTheDocument();
    await expect(canvas.queryByText(/words left/)).not.toBeInTheDocument();
  },
};

export const NewWorkspace: Story = {
  args: {
    adaptive: overviewSetupStateFixture,
    overview: dashboardOverviewEmptyFixture,
    slackConnectCard: (
      <SlackConnectInviteBannerView
        invited={false}
        onDismiss={() => undefined}
        onRequest={() => undefined}
      />
    ),
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("0 of 3 complete")).toBeInTheDocument();
    await expect(canvas.getByRole("heading", { name: "Connect your agent" })).toBeInTheDocument();
    await expect(canvas.queryByRole("button", { name: "New request" })).not.toBeInTheDocument();
  },
};

export const AllCaughtUp: Story = {
  args: {
    adaptive: overviewCaughtUpStateFixture,
    overview: overviewCaughtUpSnapshotFixture,
  },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByText("You’re all caught up. All 14 languages have been reviewed."),
    ).toBeInTheDocument();
    await expect(canvas.queryByText("View queries")).not.toBeInTheDocument();
  },
};

/** Long names, as in German or Finnish, wrap instead of pushing the button away. */
export const AtRiskLongLabels: Story = {
  args: {
    adaptive: {
      ...overviewAttentionStateFixture,
      mode: {
        kind: "attention",
        projectCount: 1,
        risks: {
          total: 1,
          items: [
            overviewRiskFixture({
              title: {
                kind: "text",
                text: "Datenschutzgrundverordnungskonforme Einwilligungserklärungen für die Zahlungsabwicklung",
              },
              projectName: "Kundenbindungsprogrammverwaltungsoberfläche",
              targetLocales: ["de-DE", "fr-FR", "ja-JP", "ko-KR", "pt-BR"],
              owners: ["Maximiliane von Hohenstein-Altenburg", "Bartholomäus Wetterstein"],
            }),
          ],
        },
      },
    },
  },
};

export const AttentionLoadError: Story = {
  args: {
    adaptive: {
      ...overviewDefaultStateFixture,
      mode: { kind: "default", work: null, attentionFailed: true },
    },
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  },
};

export const Loading: Story = {
  args: {
    adaptive: {
      ...overviewDefaultStateFixture,
      mode: { kind: "loading", holdMetrics: false },
      progressByProjectId: new Map(),
    },
    overview: dashboardOverviewEmptyFixture,
    isLoading: true,
  },
};

export const Empty: Story = {
  args: {
    overview: dashboardOverviewEmptyFixture,
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("No recent activity yet.")).toBeInTheDocument();
    await expect(
      canvas.getByText("No projects yet. Create a project to get started."),
    ).toBeInTheDocument();
    await expect(canvas.getByText("No open queries.")).toBeInTheDocument();
    await expect(canvas.getByText("No automation runs yet.")).toBeInTheDocument();
  },
};

export const LoadError: Story = {
  args: {
    overview: dashboardOverviewEmptyFixture,
    isError: true,
  },
  play: async ({ canvas }) => {
    await expect(
      canvas.getAllByText("Workspace overview could not be loaded.").length,
    ).toBeGreaterThan(0);
  },
};
