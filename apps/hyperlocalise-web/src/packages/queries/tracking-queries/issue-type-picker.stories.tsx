"use client";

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
import { expect, fn, screen } from "storybook/test";

import { Row } from "@/components/ui/layout/row";

import { issueTypeValues } from "./issue-labels";
import { IssueTypeDot, IssueTypePicker } from "./issue-type-picker";

const meta = {
  title: "Packages/Queries/Tracking queries/Issue Type Picker",
  component: IssueTypePicker,
  tags: ["autodocs"],
  args: { value: "context_request", onValueChange: fn(), "aria-label": "Type" },
  render: function Render({ value: initial, onValueChange, ...args }) {
    const [value, setValue] = useState(initial);
    return (
      <IssueTypePicker
        {...args}
        value={value}
        onValueChange={(next) => {
          onValueChange(next);
          setValue(next);
        }}
      />
    );
  },
} satisfies Meta<typeof IssueTypePicker>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(canvas.getByRole("combobox", { name: "Type" }));
    await userEvent.click(await screen.findByRole("option", { name: "QA failure" }));
    await expect(args.onValueChange).toHaveBeenCalledWith("qa_failure");
  },
};

/** Without the badge, for a list of fields. */
export const Plain: Story = { args: { appearance: "plain", variant: "ghost" } };

/** The colour of each type. */
export const Dots: Story = {
  render: () => (
    <Row spacing="1u">
      {issueTypeValues.map((type) => (
        <IssueTypeDot key={type} type={type} />
      ))}
    </Row>
  ),
};
