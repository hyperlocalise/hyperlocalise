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

import { AssigneeAvatar } from "./issue-assignee-options";
import { IssueAssigneePicker } from "./issue-assignee-picker";
import { assignableMembersFixture } from "./listed-issues.fixture";

const meta = {
  title: "Packages/Queries/Tracking queries/Issue Assignee Picker",
  component: IssueAssigneePicker,
  tags: ["autodocs"],
  args: { value: null, members: assignableMembersFixture, onChange: fn() },
  render: function Render({ value: initial, onChange, ...args }) {
    const [value, setValue] = useState(initial);
    return (
      <IssueAssigneePicker
        {...args}
        value={value}
        onChange={(next) => {
          onChange(next);
          setValue(next);
        }}
      />
    );
  },
} satisfies Meta<typeof IssueAssigneePicker>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(canvas.getByRole("button", { name: /unassigned/i }));
    await userEvent.click(await screen.findByRole("option", { name: /Otto Klein/ }));
    await expect(args.onChange).toHaveBeenCalledWith("user_otto");
    await expect(canvas.getByRole("button", { name: /Otto Klein/ })).toBeInTheDocument();
  },
};

/** Only the person's picture, for a row of a table. */
export const PictureOnly: Story = { args: { size: "sm", value: "user_mina" } };

/** A task can go to a vendor's team as well. */
export const WithTeams: Story = {
  args: {
    teams: [{ id: "team_lingua", name: "Lingua Partners" }],
    selectedTeamId: "team_lingua",
    onSelectTeam: fn(),
  },
};

/** Initials on a colour of their own stand in for a missing picture. */
export const Picture: Story = {
  render: () => <AssigneeAvatar label="Mina Chen" seed="user_mina" />,
};
