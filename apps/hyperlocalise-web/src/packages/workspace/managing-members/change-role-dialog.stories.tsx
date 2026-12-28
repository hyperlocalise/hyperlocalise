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

import { ChangeRoleDialog } from "./change-role-dialog";
import type { WorkspaceRole } from "./members";
import { WorkspaceRoleSelect } from "./workspace-role-select";

const meta = {
  title: "Packages/Workspace/Managing members/Change role",
  component: ChangeRoleDialog<WorkspaceRole>,
  args: {
    person: { name: "Mina Chen", userId: "user_001", avatarUrl: null },
    email: "mina@example.com",
    role: "translator",
    title: "Change role",
    description: "Choose what Mina Chen can do in the workspace.",
    roleLabel: "Role",
    roleHelp: () => null,
    roleSelect: (props) => (
      <WorkspaceRoleSelect {...props} label="Role" roles={["reviewer", "translator", "member"]} />
    ),
    submitLabel: "Update role",
    isSaving: false,
    onOpenChange: fn(),
    onSubmit: fn(),
  },
} satisfies Meta<typeof ChangeRoleDialog<WorkspaceRole>>;

export default meta;
type Story = StoryObj<typeof ChangeRoleDialog<WorkspaceRole>>;

export const Default: Story = {
  play: async ({ args, userEvent }) => {
    await userEvent.click(await screen.findByRole("combobox", { name: "Role" }));
    await userEvent.click(await screen.findByRole("option", { name: /^Reviewer/ }));
    await userEvent.click(screen.getByRole("button", { name: /Update role/ }));
    await expect(args.onSubmit).toHaveBeenCalledWith("reviewer");
  },
};
