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
import { ChatCircleIcon } from "@phosphor-icons/react";
import { expect, fn, within } from "storybook/test";

import { resolveProjectIcon } from "@/packages/projects/choosing-project-icons/project-icon";
import { ProjectIconTile } from "@/packages/projects/choosing-project-icons/project-icon-tile";

import { expectToLoadInPlace, LoadsInPlace } from "@/lib/primitives/loads-in-place/loads-in-place";
import { OverviewPage } from "./overview-page";
import {
  overviewAssignmentsFixture,
  overviewAttentionStateFixture,
  overviewFailedJobsStateFixture,
  overviewCaughtUpSnapshotFixture,
  overviewCaughtUpStateFixture,
  overviewDefaultStateFixture,
  overviewEmptyFixture,
  overviewFixture,
  overviewJobNamesFixture,
  overviewLinksFixture,
  overviewPersonalStateFixture,
  overviewRiskFixture,
  overviewGettingStartedSnapshotFixture,
  overviewGettingStartedStateFixture,
  overviewSetupStateFixture,
} from "./viewing-overview.fixture";
import type { OverviewMode } from "./overview-mode";
import { SlackInviteCard } from "../connecting-slack/slack-invite-card";

const meta = {
  title: "Packages/Workspace/Viewing overview/OverviewPage",
  component: OverviewPage,
  tags: ["autodocs"],
  parameters: {
    layout: "fullscreen",
  },
  args: {
    links: overviewLinksFixture,
    jobNames: overviewJobNamesFixture,
    renderProjectAvatar: (project) => (
      <ProjectIconTile icon={resolveProjectIcon(project.icon, project.id)} />
    ),
    renderLink: ({ href, className, children, onClick, ariaLabel }) => (
      <a href={href} className={className} onClick={onClick} aria-label={ariaLabel}>
        {children}
      </a>
    ),
    // The page shows its figures on this picture, so the stories do too.
    metricsBackground: (
      <img
        src="/images/mesh/mesh-gradient-1784864145512.jpg"
        alt=""
        className="absolute inset-0 size-full object-cover"
      />
    ),
    overview: overviewFixture,
    adaptive: overviewDefaultStateFixture,
    automationsEnabled: true,
    canManageJobs: true,
    isLoading: false,
    isError: false,
    onNewRequest: () => undefined,
  },
} satisfies Meta<typeof OverviewPage>;

export default meta;
type Story = StoryObj<typeof meta>;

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
    // The late job, and in the table the project that it belongs to.
    await expect(canvas.getAllByText(/^Overdue, /).length).toBeGreaterThan(1);
  },
};

/** A dismissed failure stays in its place with Undo. */
export const FailedJobs: Story = {
  args: {
    adaptive: overviewFailedJobsStateFixture,
    failureDismissal: { onSetDismissed: async () => undefined, onReload: async () => undefined },
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: /^Dismiss: en-US.json/ }));
    await expect(canvas.getByText("Dismissed")).toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: /^Undo: en-US.json/ })).toBeInTheDocument();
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
      mode: {
        ...overviewPersonalStateFixture.mode,
        assignments: overviewAssignmentsFixture.map((job) => ({ ...job, workload: undefined })),
        isPartial: true,
      } as OverviewMode,
    },
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Couldn't load some of your assignments.")).toBeInTheDocument();
    await expect(canvas.queryByText(/words left/)).not.toBeInTheDocument();
  },
};

export const NewWorkspace: Story = {
  args: {
    adaptive: overviewSetupStateFixture,
    overview: overviewEmptyFixture,
    slackConnectCard: (
      <SlackInviteCard
        logo={<ChatCircleIcon className="size-4" />}
        invited={false}
        onDismiss={() => undefined}
        onRequest={() => undefined}
      />
    ),
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("0 of 6 done")).toBeInTheDocument();
    await expect(canvas.getByRole("heading", { name: "Connect your agent" })).toBeInTheDocument();
    await expect(canvas.queryByRole("button", { name: "New request" })).not.toBeInTheDocument();
  },
};

/** After the first upload the steps go on, above the usual page. */
export const GettingStarted: Story = {
  args: {
    adaptive: overviewGettingStartedStateFixture,
    overview: overviewGettingStartedSnapshotFixture,
    onHideGetStarted: fn(),
  },
  play: async ({ args, canvas, userEvent }) => {
    await expect(canvas.getByText("2 of 6 done")).toBeInTheDocument();
    await expect(canvas.getByText("3 files")).toBeInTheDocument();
    await expect(canvas.getByRole("link", { name: /^New job/ })).toHaveAttribute(
      "href",
      "/org/acme/projects/project_website/jobs?create=1",
    );
    await userEvent.click(canvas.getByRole("button", { name: "Hide" }));
    await expect(args.onHideGetStarted).toHaveBeenCalled();
  },
};

/** A team without a glossary or memory of its own goes on after its first job. */
export const GettingStartedAfterFirstJob: Story = {
  args: {
    ...GettingStarted.args,
    adaptive: {
      ...overviewGettingStartedStateFixture,
      getStarted: {
        ...overviewGettingStartedStateFixture.getStarted!,
        steps: overviewGettingStartedStateFixture.getStarted!.steps.map((step) =>
          step.id === "job" ? { ...step, done: true } : step,
        ),
        nextStep: "teammates",
      },
    },
  },
};

/** Import asks which of the two to bring. */
export const GettingStartedImport: Story = {
  args: GettingStarted.args,
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: /^Import/ }));
    const menu = within(document.body);
    await expect(await menu.findByRole("menuitem", { name: "Translation memory" })).toHaveAttribute(
      "href",
      "/org/acme/translation-memories?create=1",
    );
    await expect(menu.getByRole("menuitem", { name: "Glossary" })).toHaveAttribute(
      "href",
      "/org/acme/glossaries?create=1",
    );
  },
};

export const AllCaughtUp: Story = {
  args: {
    adaptive: overviewCaughtUpStateFixture,
    overview: overviewCaughtUpSnapshotFixture,
  },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByText("You’re all caught up. All 14 languages are approved."),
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
    overview: overviewEmptyFixture,
    isLoading: true,
  },
};

export const Empty: Story = {
  args: {
    overview: overviewEmptyFixture,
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
    overview: overviewEmptyFixture,
    isError: true,
  },
  play: async ({ canvas }) => {
    await expect(
      canvas.getAllByText("Couldn't load the workspace overview.").length,
    ).toBeGreaterThan(0);
  },
};

/** What shows while the page loads stays where it is once the data is there. */
export const LoadsWithoutJumps: Story = {
  render: (args) => (
    <LoadsInPlace>
      {(isLoading) => <OverviewPage {...args} {...(isLoading ? Loading.args : null)} />}
    </LoadsInPlace>
  ),
  play: async ({ canvasElement }) => {
    await expectToLoadInPlace(canvasElement, {
      selectors: ["h1", "section", "main > section", "main > section:nth-of-type(2)"],
      loadedText: "Missing CTA on checkout",
      isSecondVisit: true,
    });
  },
};
