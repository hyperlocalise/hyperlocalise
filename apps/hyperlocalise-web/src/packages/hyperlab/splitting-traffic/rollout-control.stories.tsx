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
import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn } from "storybook/test";

import { ViewOnlyFields } from "@/components/ui/view-only-fields";

import { HyperlabRolloutControl } from "./rollout-control";

const meta = {
  title: "Packages/Hyperlab/Splitting traffic/RolloutControl",
  component: HyperlabRolloutControl,
  tags: ["autodocs"],
  args: { id: "rollout", value: 2500, onChange: fn() },
  render: function Rollout(args) {
    const [value, setValue] = useState(args.value);
    return (
      <HyperlabRolloutControl
        {...args}
        value={value}
        onChange={(next) => {
          setValue(next);
          args.onChange(next);
        }}
      />
    );
  },
} satisfies Meta<typeof HyperlabRolloutControl>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The number and the slider change the same share. */
export const Default: Story = {
  play: async ({ args, canvas, userEvent }) => {
    const input = canvas.getByRole("spinbutton");
    await userEvent.clear(input);
    await userEvent.type(input, "40");
    await expect(args.onChange).toHaveBeenLastCalledWith(4000);
    await expect(canvas.getByRole("slider")).toHaveValue("4000");
  },
};

/** For people who may only look at it. */
export const ViewOnly: Story = {
  decorators: [
    (Story) => (
      <ViewOnlyFields>
        <Story />
      </ViewOnlyFields>
    ),
  ],
};
