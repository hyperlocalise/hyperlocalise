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

import {
  projectOverviewAgentJobsFixture,
  projectOverviewApprovedLocaleProgressFixture,
  projectOverviewBranchesFixture,
  projectOverviewFixture,
  projectOverviewJobsFixture,
  projectOverviewLocaleProgressFixture,
  projectOverviewManyLocaleProgressFixture,
  projectOverviewSetupFixture,
  projectOverviewTmsFixture,
} from "./project-overview.fixture";
import { ProjectOverviewPageContentView } from "./project-overview-page-content";

const meta = {
  title: "App/Project/Overview/Page",
  component: ProjectOverviewPageContentView,
  parameters: {
    layout: "fullscreen",
  },
  args: {
    organizationSlug: "acme",
    projectId: "project_website",
    project: projectOverviewFixture,
    isProjectLoading: false,
    isProjectError: false,
    jobs: projectOverviewJobsFixture,
    isJobsLoading: false,
    isJobsError: false,
    locales: projectOverviewLocaleProgressFixture,
    isLocaleProgressLoading: false,
    isLocaleProgressError: false,
    branches: projectOverviewBranchesFixture,
  },
} satisfies Meta<typeof ProjectOverviewPageContentView>;

export default meta;
type Story = StoryObj<typeof meta>;

export const NeedsAttention: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("heading", { name: "Website localization" })).toBeInTheDocument();
    await expect(canvas.getByRole("heading", { name: "Needs attention" })).toBeInTheDocument();
    await expect(canvas.getByRole("heading", { name: "Languages" })).toBeInTheDocument();
    await expect(canvas.getAllByText("French (France)").length).toBeGreaterThan(0);
    await expect(canvas.getByRole("heading", { name: "Recent activity" })).toBeInTheDocument();
  },
};

export const SourceUpdated: Story = {
  args: { jobs: [] },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("heading", { name: "Ready to translate" })).toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: "Translate changes" })).toBeInTheDocument();
  },
};

export const AgentRunning: Story = {
  args: {
    jobs: projectOverviewAgentJobsFixture,
    agentProgress: { translated: 144, total: 240, byLocale: new Map() },
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("heading", { name: "Agent is translating" })).toBeInTheDocument();
    await expect(canvas.getByText("144 of 240 proposals drafted")).toBeInTheDocument();
  },
};

export const AllCaughtUp: Story = {
  args: { jobs: [], locales: projectOverviewApprovedLocaleProgressFixture },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("heading", { name: "All caught up" })).toBeInTheDocument();
  },
};

export const NewProject: Story = {
  args: { project: projectOverviewSetupFixture, jobs: [], locales: [] },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("heading", { name: "Add your source files" }),
    ).toBeInTheDocument();
    await expect(canvas.getByRole("heading", { name: "Project setup" })).toBeInTheDocument();
  },
};

export const ConnectedTms: Story = {
  args: { project: projectOverviewTmsFixture, jobs: [] },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("heading", { name: "Connected to Crowdin" })).toBeInTheDocument();
    await expect(canvas.getByRole("heading", { name: "Recent jobs" })).toBeInTheDocument();
  },
};

export const TmsDisconnected: Story = {
  args: { project: projectOverviewTmsFixture, jobs: [], needsTmsReconnect: true },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("button", { name: "Reconnect Crowdin" })).toBeInTheDocument();
  },
};

export const ReadOnlyViewer: Story = {
  args: { canEdit: false },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("heading", { name: "Project status" })).toBeInTheDocument();
    await expect(canvas.queryByRole("button", { name: "Create job" })).toBeNull();
  },
};

export const ManyLanguages: Story = {
  args: { jobs: [], locales: projectOverviewManyLocaleProgressFixture },
  play: async ({ canvas }) => {
    await expect(canvas.getByPlaceholderText("Search languages")).toBeInTheDocument();
  },
};

export const Loading: Story = {
  args: {
    project: null,
    isProjectLoading: true,
    isJobsLoading: true,
    isLocaleProgressLoading: true,
  },
};

export const LanguageProgressUnavailable: Story = {
  args: { isLocaleProgressError: true, locales: [] },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Couldn’t load language progress")).toBeInTheDocument();
  },
};
