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
import { useState } from "react";
import { expect, fn, screen } from "storybook/test";

import { emptyAssignmentDraft } from "@/lib/projects/job-templates/job-template-assignment-draft";

import { StepAssignmentFields } from "./step-assignment-fields";

const meta = {
  title: "Packages/Jobs/Setting up job templates/Who does a step",
  component: StepAssignmentFields,
  parameters: { layout: "padded" },
  args: {
    value: emptyAssignmentDraft("direct"),
    options: {
      choices: {
        people: [
          { id: "user_ana", name: "Ana Ruiz", email: "ana@example.com" },
          { id: "user_layla", name: "ليلى حداد", email: "layla@example.com" },
        ],
        teams: [{ id: "team_de", name: "German reviewers" }],
      },
      loading: false,
      failed: false,
    },
    modes: ["at_apply", "direct", "claim", "auto", "unassigned"],
    onChange: fn(),
  },
  render: function Render(args) {
    const [value, setValue] = useState(args.value);
    return (
      <StepAssignmentFields
        {...args}
        value={value}
        onChange={(next) => {
          setValue(next);
          args.onChange(next);
        }}
      />
    );
  },
} satisfies Meta<typeof StepAssignmentFields>;

export default meta;
type Story = StoryObj<typeof meta>;

export const OnePerson: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole("button", { name: /^Person:/ }));
    await userEvent.click(await screen.findByRole("option", { name: /Ana Ruiz/ }));
    await expect(args.onChange).toHaveBeenCalledWith(
      expect.objectContaining({ mode: "direct", workosUserId: "user_ana" }),
    );
  },
};

export const NobodyChosen: Story = {
  args: { value: emptyAssignmentDraft("claim"), error: "audience_required" },
};
