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

import { AiSwitch } from "./ai-switch";

const meta = {
  title: "Packages/AI/Switching AI/AI switch",
  component: AiSwitch,
  args: {
    scope: "workspace",
    aiDisabled: false,
    canChange: true,
    isSaving: false,
    onChange: fn(),
  },
} satisfies Meta<typeof AiSwitch>;

export default meta;
type Story = StoryObj<typeof meta>;

export const WorkspaceOn: Story = {};

export const WorkspaceOff: Story = { args: { aiDisabled: true } };

export const TeamOffForWorkspace: Story = { args: { scope: "team", offAbove: "workspace" } };

export const ProjectOffForTeam: Story = { args: { scope: "project", offAbove: "team" } };

export const ReadOnly: Story = { args: { scope: "project", canChange: false } };

export const ConfirmSwitchingOn: Story = {
  args: { scope: "project", aiDisabled: true },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("switch", { name: "Use AI" }));
    await expect(await screen.findByRole("alertdialog")).toBeInTheDocument();
    await expect(args.onChange).not.toHaveBeenCalled();
  },
};
