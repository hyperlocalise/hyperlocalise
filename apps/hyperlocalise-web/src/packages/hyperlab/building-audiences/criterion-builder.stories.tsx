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

import { HyperlabCriterionBuilder } from "./criterion-builder";

const meta = {
  title: "Packages/Hyperlab/Building audiences/CriterionBuilder",
  component: HyperlabCriterionBuilder,
  tags: ["autodocs"],
  args: {
    group: {
      type: "and",
      rules: [
        { type: "attribute", name: "country", match: "exact", value: "JP" },
        { type: "attribute", name: "plan", match: "in", value: ["pro", "team"] },
      ],
      nested: [],
    },
    onChange: fn(),
  },
  render: function Builder(args) {
    const [group, setGroup] = useState(args.group);
    return (
      <HyperlabCriterionBuilder
        {...args}
        group={group}
        onChange={(next) => {
          setGroup(next);
          args.onChange(next);
        }}
      />
    );
  },
} satisfies Meta<typeof HyperlabCriterionBuilder>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Add rule" }));
    await expect(canvas.getAllByRole("button", { name: "Remove" })).toHaveLength(3);
  },
};

/** Everyone is in an audience without rules. */
export const NoRules: Story = { args: { group: { type: "and", rules: [], nested: [] } } };

/** After the first try to save. */
export const Problems: Story = {
  args: {
    showProblems: true,
    group: {
      type: "and",
      rules: [
        { type: "attribute", name: "", match: "exact", value: "JP" },
        { type: "attribute", name: "visits", match: "gt", value: "many" },
      ],
      nested: [],
    },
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
