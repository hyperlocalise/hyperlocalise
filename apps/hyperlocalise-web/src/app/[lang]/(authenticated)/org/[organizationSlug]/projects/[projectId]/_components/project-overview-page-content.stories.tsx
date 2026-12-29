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
import { useState, type ComponentProps } from "react";
import { http, HttpResponse } from "msw";
import { expect, fn, userEvent } from "storybook/test";

import {
  projectOverviewAgentJobsFixture,
  projectOverviewApprovedLocaleProgressFixture,
  projectOverviewBranchesFixture,
  projectOverviewFixture,
  projectOverviewFrenchFilesFixture,
  projectOverviewJobsFixture,
  projectOverviewLocaleProgressFixture,
  projectOverviewManyLocaleProgressFixture,
  projectOverviewSetupFixture,
  projectOverviewSourceChangesFixture,
  projectOverviewTmsFixture,
} from "./project-overview.fixture";
import { busyProject } from "@/packages/projects/tracking-syncs/sources.fixture";

import { languageRowAction } from "./project-overview-languages";
import { LanguageRowDetails } from "./project-overview-sheets";
import { projectSyncsOf } from "./project-overview-focus-model";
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
  args: { jobs: [], sourceChanges: projectOverviewSourceChangesFixture },
  play: async ({ canvas }) => {
    await expect(canvas.getAllByRole("heading", { name: "Source updated" })[0]).toBeInTheDocument();
    await expect(
      canvas.getAllByText(/2 new strings and 3 changed strings in 2 files/)[0],
    ).toBeInTheDocument();
    await expect(canvas.getAllByRole("link", { name: "Open changed strings" })[0]).toHaveAttribute(
      "href",
      "/org/acme/projects/project_website/strings?locale=de-DE&queueFilter=changed_since_sync",
    );
  },
};

export const SourceReview: Story = {
  args: {
    jobs: [],
    sourceReview: { required: true, waitingCount: 12, blocksTranslation: false, canReview: true },
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("12 strings wait for source review")).toBeInTheDocument();
    await expect(canvas.getByRole("link", { name: "Review source text" })).toHaveAttribute(
      "href",
      expect.stringContaining("queueFilter=source_review"),
    );
  },
};

/** Nothing left to translate is approved yet, so the review takes the place of Translate. */
export const SourceReviewBlocksTranslation: Story = {
  args: {
    jobs: [],
    sourceReview: { required: true, waitingCount: 12, blocksTranslation: true, canReview: true },
  },
  play: async ({ canvas }) => {
    await expect(
      canvas.getAllByRole("link", { name: "Review source text" })[0],
    ).toBeInTheDocument();
    await expect(canvas.queryByRole("heading", { name: "Ready to translate" })).toBeNull();
  },
};

export const SourceUpdatedTranslated: Story = {
  args: {
    jobs: [],
    sourceChanges: {
      ...projectOverviewSourceChangesFixture,
      locales: [
        { locale: "fr-FR", untranslatedStrings: 0, untranslatedWords: 0, outdatedStrings: 3 },
      ],
    },
  },
  play: async ({ canvas }) => {
    await expect(canvas.getAllByRole("heading", { name: "Source updated" })[0]).toBeInTheDocument();
    await expect(canvas.queryByRole("button", { name: "Translate changes" })).toBeNull();
  },
};

export const ReadyToTranslate: Story = {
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
    await expect(
      await canvas.findByRole("heading", { name: "Agent is translating" }),
    ).toBeInTheDocument();
    await expect(await canvas.findAllByText("144 of 240 suggestions drafted")).not.toHaveLength(0);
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

/** A repository sync works, so the header says when content last came in. */
export const Synced: Story = {
  args: { jobs: [], syncs: busyProject.sources.filter((source) => source.status === "synced") },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Synced")).toBeInTheDocument();
    await expect(canvas.getAllByText("Project content synced")[0]).toBeInTheDocument();
  },
};

/** A sync stopped: the header and the list both say so, with the last time that it worked. */
export const SyncStopped: Story = {
  args: { syncs: projectSyncsOf(busyProject.sources) },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("heading", { name: "Needs attention" })).toBeInTheDocument();
    await expect(canvas.getAllByText("Couldn't sync Help center articles")[0]).toBeInTheDocument();
    await expect(canvas.getAllByRole("button", { name: "See why" })[0]).toBeInTheDocument();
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

/** An open language lists its files, and each one opens the editor on the strings that need work. */
export const LanguageFiles: Story = {
  parameters: {
    msw: {
      handlers: [
        http.get("*/v1/orgs/:organizationSlug/projects/:projectId/file-progress", () =>
          HttpResponse.json({ files: projectOverviewFrenchFilesFixture }),
        ),
      ],
    },
  },
  args: {
    jobs: [],
    renderLanguageDetails: ({ row, status }, collapse) => (
      <LanguageRowDetails
        organizationSlug="acme"
        projectId="project_website"
        row={row}
        branch={null}
        linkBranch={null}
        mode="edit"
        action={languageRowAction(status, row.locale, "edit")}
        onAction={fn()}
        stringsHref="/org/acme/projects/project_website/strings"
        jobsHref="/org/acme/projects/project_website/jobs"
        statusJob={null}
        onCollapse={collapse}
      />
    ),
  },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getAllByText("French (France)")[0]!);
    const link = await canvas.findByRole("link", { name: "partners.docx" });
    await expect(link).toHaveAttribute(
      "href",
      "/org/acme/projects/project_website/files/content-editor?sourcePath=marketing%2Fpartners.docx&locale=fr-FR&queueFilter=needs_review",
    );
  },
};

export const ManyLanguages: Story = {
  args: { jobs: [], locales: projectOverviewManyLocaleProgressFixture },
  play: async ({ canvas }) => {
    await expect(canvas.getByPlaceholderText("Search languages")).toBeInTheDocument();
  },
};

function WithSelection(props: ComponentProps<typeof ProjectOverviewPageContentView>) {
  const [selection, setSelection] = useState(props.selection);
  return (
    <ProjectOverviewPageContentView
      {...props}
      selection={selection}
      onSelectionChange={setSelection}
    />
  );
}

/** All languages are on one page then, so the first checkbox means every language. */
export const ChoosingLanguages: Story = {
  args: { jobs: [], locales: projectOverviewManyLocaleProgressFixture },
  render: (args) => <WithSelection {...args} />,
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Choose languages" }));
    await userEvent.click(await canvas.findByRole("checkbox", { name: "Select all languages" }));
    await expect(canvas.getByText(/^32 selected/)).toBeInTheDocument();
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
    await expect(canvas.getByText("Couldn't load the language progress")).toBeInTheDocument();
  },
};
