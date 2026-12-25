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
import { fn } from "storybook/test";

import { issueColumnsFixture } from "./answered-query.fixture";
import { IssueCustomColumnField } from "./issue-custom-column-field";

const meta = {
  title: "Packages/Queries/Answering queries/Issue Custom Column Field",
  component: IssueCustomColumnField,
  tags: ["autodocs"],
  args: {
    column: issueColumnsFixture.tone,
    value: "formal",
    draft: "formal",
    emptyValue: "Not set",
    variant: "sidebar",
    onDraftChange: fn(),
    onCommit: fn(),
    onChange: fn(),
  },
  render: function Render({ draft: initial, onDraftChange, ...args }) {
    const [draft, setDraft] = useState(initial);
    return (
      <IssueCustomColumnField
        {...args}
        draft={draft}
        onDraftChange={(next) => {
          onDraftChange(next);
          setDraft(next);
        }}
      />
    );
  },
} satisfies Meta<typeof IssueCustomColumnField>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Choice: Story = {};

export const Words: Story = {
  args: { column: issueColumnsFixture.screen, value: "Home", draft: "Home" },
};

export const LongText: Story = {
  args: {
    column: issueColumnsFixture.background,
    value: "The page is new.",
    draft: "The page is new.",
    variant: "main",
  },
};

export const ReadOnly: Story = { args: { readOnly: true } };
