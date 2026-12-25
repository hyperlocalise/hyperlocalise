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

import { IssueAssigneeMenu } from "./issue-assignee-menu";
import { assignableMembersFixture } from "./listed-issues.fixture";

const meta = {
  title: "Packages/Queries/Tracking queries/Issue Assignee Menu",
  component: IssueAssigneeMenu,
  tags: ["autodocs"],
  args: { value: null, members: assignableMembersFixture, onChange: fn() },
  render: function Render({ value: initial, onChange, ...args }) {
    const [value, setValue] = useState(initial);
    return (
      <IssueAssigneeMenu
        {...args}
        value={value}
        onChange={(next) => {
          onChange(next);
          setValue(next);
        }}
      />
    );
  },
} satisfies Meta<typeof IssueAssigneeMenu>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(canvas.getByRole("button"));
    await userEvent.click(await screen.findByRole("option", { name: /Otto Klein/ }));
    await expect(args.onChange).toHaveBeenCalledWith("user_otto");
  },
};

/** The agent finds context, and a vendor's team can take a job. */
export const WithAgentAndTeams: Story = {
  args: {
    onAskAgent: fn(),
    teams: [{ id: "team_lingua", name: "Lingua Partners" }],
    selectedTeamId: "team_lingua",
    onSelectTeam: fn(),
  },
};
