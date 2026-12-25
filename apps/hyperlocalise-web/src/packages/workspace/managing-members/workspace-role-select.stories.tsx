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

import { WorkspaceRoleSelect } from "./workspace-role-select";

const meta = {
  title: "Packages/Workspace/Managing members/Workspace role",
  component: WorkspaceRoleSelect,
  args: {
    label: "Role",
    value: "admin",
    roles: ["reviewer", "translator", "member"],
    onValueChange: fn(),
  },
} satisfies Meta<typeof WorkspaceRoleSelect>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The role someone has stays in the list, also when the viewer can't give it. */
export const Default: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("combobox"));
    await expect(await screen.findAllByRole("option")).toHaveLength(4);
    await userEvent.click(screen.getByRole("option", { name: /^Reviewer/ }));
    await expect(args.onValueChange).toHaveBeenCalledWith("reviewer");
  },
};
