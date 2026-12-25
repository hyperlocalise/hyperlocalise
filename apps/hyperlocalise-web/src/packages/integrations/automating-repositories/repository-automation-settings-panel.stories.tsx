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
import { expect, fn, screen, userEvent, waitFor, within } from "storybook/test";

import { DEFAULT_GITHUB_REPOSITORY_AUTOMATION_SETTINGS } from "@/lib/agents/github/github-repository-automation-settings";

import {
  RepositoryAutomationRefused,
  RepositoryAutomationSettingsPanel,
} from "./repository-automation-settings-panel";

const automation = {
  settings: {
    workflows: {
      pushSource: { enabled: true, projectId: "project-website" },
      pullTranslations: { enabled: false },
      validation: { enabled: true, blockOnFailure: true },
    },
    trigger: {
      mode: "scheduled" as const,
      cadence: "weekly" as const,
      hourUtc: 2,
      dayOfWeek: 1,
      timezone: "UTC",
    },
    statusCheck: { enabled: true, mode: "blocking" as const },
  },
  configVersion: 3,
  nextRunAt: "2026-12-28T02:00:00.000Z",
};

const meta = {
  title: "Packages/Integrations/Automating repositories/Repository automation settings",
  component: RepositoryAutomationSettingsPanel,
  args: {
    repositoryFullName: "acme/website",
    repositoryEnabled: true,
    repositoryArchived: false,
    automation,
    loadError: null,
    onRetry: fn(),
    projects: [
      { id: "project-website", name: "Website" },
      { id: "project-help", name: "Help center" },
    ],
    isLoadingProjects: false,
    renderFullPageLink: (link) => <a href="#automation" {...link} />,
    onSave: fn(async () => automation),
    onReset: fn(async () => automation),
  },
  parameters: { layout: "padded" },
} satisfies Meta<typeof RepositoryAutomationSettingsPanel>;

export default meta;
type Story = StoryObj<typeof meta>;

export const NothingOn: Story = {
  args: {
    automation: {
      settings: DEFAULT_GITHUB_REPOSITORY_AUTOMATION_SETTINGS,
      configVersion: 0,
      nextRunAt: null,
    },
  },
};

export const EveryWeek: Story = {
  play: async ({ args, canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Save settings" }));
    await expect(args.onSave).toHaveBeenCalled();
  },
};

/** Nothing is sent until the form is right. */
export const ProjectMissing: Story = {
  play: async ({ args, canvas }) => {
    await userEvent.click(canvas.getByRole("switch", { name: /^Pull translations/ }));
    await userEvent.click(canvas.getByRole("button", { name: "Save settings" }));
    await expect(args.onSave).not.toHaveBeenCalled();
  },
};

export const SaveRefused: Story = {
  args: {
    onSave: fn(async () => {
      throw new RepositoryAutomationRefused(
        "github_repository_archived",
        "This repository is archived.",
      );
    }),
  },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Save settings" }));
    await waitFor(() =>
      expect(canvas.getAllByText("This repository is archived.").length).toBeGreaterThan(1),
    );
  },
};

export const Reset: Story = {
  play: async ({ args, canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Reset settings" }));
    const question = within(await screen.findByRole("alertdialog"));
    await userEvent.click(question.getByRole("button", { name: "Reset settings" }));
    await expect(args.onReset).toHaveBeenCalled();
  },
};

export const RepositoryOff: Story = { args: { repositoryEnabled: false } };

export const RepositoryArchived: Story = { args: { repositoryArchived: true } };

export const Loading: Story = { args: { automation: null } };

export const LoadFailed: Story = {
  args: { automation: null, loadError: new Error("Couldn't load the settings") },
  play: async ({ args, canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Try again" }));
    await expect(args.onRetry).toHaveBeenCalled();
  },
};
