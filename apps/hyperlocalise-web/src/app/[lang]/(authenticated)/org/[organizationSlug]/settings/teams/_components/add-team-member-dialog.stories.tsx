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

import { memberDirectoryFixture } from "./teams.fixture";
import { AddTeamMemberDialog } from "./add-team-member-dialog";

const meta = {
  title: "App/Teams/AddMemberDialog",
  component: AddTeamMemberDialog,
  parameters: {
    layout: "centered",
  },
  args: {
    open: true,
    assignableMembers: memberDirectoryFixture,
    isSaving: false,
    onOpenChange: fn(),
    onSubmit: fn(),
  },
} satisfies Meta<typeof AddTeamMemberDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async () => {
    await expect(
      await screen.findByRole("dialog", { name: "Add team member" }),
    ).toBeInTheDocument();
    await expect(await screen.findByRole("combobox", { name: "Member" })).toHaveTextContent(
      "sam@example.com",
    );
  },
};

export const NoAssignableMembers: Story = {
  args: {
    assignableMembers: [],
  },
  play: async () => {
    await expect(
      await screen.findByText("Everyone in this workspace is already on the team."),
    ).toBeInTheDocument();
  },
};

export const Saving: Story = {
  args: {
    isSaving: true,
  },
};
