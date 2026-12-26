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
import { expect, fn } from "storybook/test";

import { PretranslationSettings } from "./pretranslation-settings";

const meta = {
  title: "Packages/Projects/Setting editor behavior/Pre-translation",
  component: PretranslationSettings,
  args: {
    policy: {
      memoryThreshold: 85,
      confirmExactMatches: true,
      lockExactMatches: false,
      aiFill: true,
      strictTerminology: false,
      memoryExamples: false,
    },
    isLoading: false,
    isError: false,
    canManage: true,
    onChange: fn(async () => {}),
  },
} satisfies Meta<typeof PretranslationSettings>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getAllByRole("switch")[0]!);
    // Nothing is locked without being confirmed.
    await expect(args.onChange).toHaveBeenCalledWith({
      confirmExactMatches: false,
      lockExactMatches: false,
    });
    await expect(await canvas.findByText("Saved")).toBeInTheDocument();
  },
};

export const ReadOnly: Story = { args: { canManage: false } };

export const Loading: Story = { args: { policy: undefined, isLoading: true } };
