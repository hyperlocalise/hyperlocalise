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

import { Input } from "@/components/ui/input";
import { Text } from "@/components/ui/typography";
import { ViewOnlyFields } from "@/components/ui/view-only-fields";

import { FlagLine } from "./flag-line";

const meta = {
  title: "Packages/Hyperlab/Running experiments/FlagLine",
  component: FlagLine,
  tags: ["autodocs"],
  args: {
    flagKey: "japan-checkout-cta",
    name: <Text size="small">japan-checkout-cta</Text>,
    value: <Input aria-label="japan-checkout-cta" font="mono" defaultValue="true" />,
    enabled: true,
    onEnabledChange: fn(),
    onRemove: fn(),
  },
} satisfies Meta<typeof FlagLine>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Remove" }));
    await expect(args.onRemove).toHaveBeenCalled();
  },
};

export const NotSaved: Story = { args: { enabled: false, enabledUnsaved: true } };

export const LongName: Story = {
  args: {
    name: (
      <Text size="small" breakBehavior="anywhere">
        japan-checkout-call-to-action-with-a-longer-headline-and-free-delivery
      </Text>
    ),
  },
};

export const ViewOnly: Story = {
  render: (args) => (
    <ViewOnlyFields>
      <FlagLine {...args} />
    </ViewOnlyFields>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole("button")).not.toBeInTheDocument();
  },
};
