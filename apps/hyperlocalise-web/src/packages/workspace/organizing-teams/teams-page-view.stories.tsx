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
import { expect, fn, screen } from "storybook/test";

import { teamsFixture } from "./teams.fixture";
import { TeamsPageView } from "./teams-page-view";

const meta = {
  title: "Packages/Workspace/Organizing teams/Teams",
  component: TeamsPageView,
  parameters: {
    layout: "fullscreen",
  },
  args: {
    renderMembersLink: (props) => <a href="#members" {...props} />,
    renderTeamLink: (teamId, props) => <a href={`#${teamId}`} {...props} />,
    teams: teamsFixture,
    canManageTeams: true,
    isLoading: false,
    isCreateOpen: false,
    isCreating: false,
    editingTeam: null,
    isUpdatingTeam: false,
    deletingTeam: null,
    isDeletingTeam: false,
    onCreateOpenChange: fn(),
    onCreateTeam: fn(),
    onEditingTeamChange: fn(),
    onUpdateTeam: fn(),
    onDeletingTeamChange: fn(),
    onDeleteTeam: fn(),
  },
} satisfies Meta<typeof TeamsPageView>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("heading", { name: "Teams" })).toBeInTheDocument();
    await expect(canvas.getByText("Localization")).toBeInTheDocument();
    await expect(canvas.getByText("Marketing")).toBeInTheDocument();
  },
};

export const Loading: Story = {
  args: {
    teams: [],
    isLoading: true,
  },
};

export const Empty: Story = {
  args: {
    teams: [],
    isLoading: false,
  },
};

export const ReadOnly: Story = {
  args: {
    canManageTeams: false,
  },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole("button", { name: "Create team" })).not.toBeInTheDocument();
  },
};

export const CreateDialogOpen: Story = {
  args: {
    isCreateOpen: true,
  },
  play: async () => {
    await expect(await screen.findByRole("dialog", { name: "Create team" })).toBeInTheDocument();
  },
};

export const EditDialogOpen: Story = {
  args: {
    editingTeam: teamsFixture[0],
  },
  play: async () => {
    await expect(await screen.findByRole("dialog", { name: "Edit team" })).toBeInTheDocument();
  },
};

export const DeleteDialogOpen: Story = {
  args: {
    deletingTeam: teamsFixture[0],
  },
  play: async () => {
    await expect(
      await screen.findByRole("alertdialog", { name: `Delete ${teamsFixture[0]!.name}?` }),
    ).toBeInTheDocument();
  },
};

export const LoadError: Story = {
  args: {
    teams: [],
    error: new Error("The teams API returned a 500."),
  },
};
