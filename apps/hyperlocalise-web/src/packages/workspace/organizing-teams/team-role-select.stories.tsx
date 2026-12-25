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

import { TeamRoleSelect } from "./team-role-select";

const meta = {
  title: "Packages/Workspace/Organizing teams/Team role",
  component: TeamRoleSelect,
  args: {
    label: "Role",
    value: "member",
    isVendorTeam: false,
    onValueChange: fn(),
  },
} satisfies Meta<typeof TeamRoleSelect>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("combobox"));
    await userEvent.click(await screen.findByRole("option", { name: /^Manager/ }));
    await expect(args.onValueChange).toHaveBeenCalledWith("manager");
  },
};

/** On a vendor team, the role decides only who hands out the team's tasks. */
export const VendorTeam: Story = { args: { isVendorTeam: true } };
