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
import type { ComponentProps } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, screen, userEvent } from "storybook/test";

import { createTeamDetail, memberDirectoryFixture } from "./teams.fixture";
import { TeamDetailPageView } from "./team-detail-page-view";

const team = createTeamDetail();

const meta = {
  title: "Packages/Workspace/Organizing teams/Team",
  component: TeamDetailPageView,
  parameters: {
    layout: "fullscreen",
  },
  args: {
    renderMembersLink: (props: ComponentProps<"a">) => <a href="#members" {...props} />,
    teamsLink: <a href="#teams" />,
    renderProjectLink: (projectId: string, props: ComponentProps<"a">) => (
      <a href={`#${projectId}`} {...props} />
    ),
    team,
    canManageTeams: true,
    currentUserWorkosId: "user_001",
    memberDirectory: memberDirectoryFixture,
    isLoading: false,
    isAddMemberOpen: false,
    isEditOpen: false,
    isSavingTeam: false,
    isRemovingMember: false,
    isUpdatingMemberRole: false,
    editingMember: null,
    removingMember: null,
    onAddMemberOpenChange: fn(),
    onEditOpenChange: fn(),
    onAddMember: fn(async () => {}),
    onMembersAdded: fn(),
    onUpdateTeam: fn(),
    onUpdateMemberRole: fn(),
    onEditingMemberChange: fn(),
    onRemoveMember: fn(),
    onRemovingMemberChange: fn(),
    onAiDisabledChange: fn(),
  },
} satisfies Meta<typeof TeamDetailPageView>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("heading", { name: "Localization" })).toBeInTheDocument();
    await expect(
      await canvas.findByRole("rowheader", { name: /^mina@example.com/ }),
    ).toBeInTheDocument();
    await expect(await canvas.findByRole("button", { name: "Add member" })).toBeInTheDocument();
  },
};

export const ManagerWithoutAdminAccess: Story = {
  args: {
    canManageTeams: false,
    currentUserWorkosId: "user_001",
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("button", { name: "Add member" })).toBeInTheDocument();
    await expect(canvas.queryByRole("button", { name: "Edit team" })).not.toBeInTheDocument();
  },
};

export const ReadOnlyMember: Story = {
  args: {
    canManageTeams: false,
    currentUserWorkosId: "user_002",
  },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole("button", { name: "Add member" })).not.toBeInTheDocument();
  },
};

export const AddMemberDialogOpen: Story = {
  args: {
    isAddMemberOpen: true,
  },
  play: async () => {
    await expect(
      await screen.findByRole("dialog", { name: "Add team member" }),
    ).toBeInTheDocument();
    await expect(
      await screen.findByRole("checkbox", { name: /sam@example.com/ }),
    ).not.toBeChecked();
  },
};

export const ChangeRoleDialogOpen: Story = {
  args: {
    editingMember: team.members[1],
  },
  play: async () => {
    await expect(await screen.findByRole("dialog", { name: "Change role" })).toBeInTheDocument();
    await expect(
      await screen.findByText("Choose a new team role for otto@example.com."),
    ).toBeInTheDocument();
  },
};

export const RemoveMember: Story = {
  args: { removingMember: team.members[1] },
  play: async ({ args }) => {
    await userEvent.click(await screen.findByRole("button", { name: "Remove member" }));
    await expect(args.onRemoveMember).toHaveBeenCalledWith(team.members[1]!.workosUserId);
  },
};

/** Its people see more once they leave it, and its only manager is missed. */
export const RemoveVendorManager: Story = {
  args: {
    team: { ...team, isVendor: true },
    removingMember: team.members.find((member) => member.role === "manager"),
  },
  play: async () => {
    await expect(await screen.findByText(/^They are this team's only manager/)).toBeInTheDocument();
  },
};

export const Loading: Story = {
  args: {
    team: undefined,
    isLoading: true,
  },
};

export const LoadError: Story = {
  args: {
    team: undefined,
    error: new Error("Team not found."),
  },
};
