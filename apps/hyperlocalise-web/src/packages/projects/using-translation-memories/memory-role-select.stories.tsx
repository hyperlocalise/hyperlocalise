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
import { expect, fn, screen, userEvent } from "storybook/test";

import { OptionRow } from "@/components/ui/option-row";

import { MemoryPenaltySelect } from "./memory-penalty-select";
import { MemoryRoleOption } from "./memory-role-option";
import { MemoryRoleSelect } from "./memory-role-select";

const meta = {
  title: "Packages/Projects/Using translation memories/Memory role",
  component: MemoryRoleSelect,
  args: {
    id: "role",
    role: "master",
    autoPromote: true,
    onRoleChange: fn(),
    onAutoPromoteChange: fn(),
  },
} satisfies Meta<typeof MemoryRoleSelect>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ args, canvas }) => {
    await userEvent.click(canvas.getByRole("combobox"));
    await userEvent.click(await screen.findByRole("option", { name: /^Reference/ }));
    await expect(args.onRoleChange).toHaveBeenCalledWith("reference");
  },
};

/** For a dialog, where each memory is a row. */
export const InDialog: Story = {
  render: ({ role, onRoleChange }) => (
    <div className="max-w-xl">
      <OptionRow label="Brand master TM">
        <MemoryRoleOption name="Brand master TM" role={role} onRoleChange={onRoleChange} />
      </OptionRow>
    </div>
  ),
};

/** A penalty set through the API may be one that is not offered. */
export const MatchPenalty: Story = {
  render: () => <MemoryPenaltySelect id="penalty" penalty={7} onPenaltyChange={fn()} />,
};
