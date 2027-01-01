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
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, screen } from "storybook/test";

import { assignableMembersFixture } from "@/packages/queries/tracking-queries/listed-issues.fixture";

import { answeredIssueFixture } from "./answered-query.fixture";
import { IssueStatusPanel } from "./issue-status-panel";

const meta = {
  title: "Packages/Queries/Answering queries/Issue Status Panel",
  component: IssueStatusPanel,
  tags: ["autodocs"],
  args: {
    issue: answeredIssueFixture,
    files: { items: [], isLoading: false, isError: false, onRetry: fn() },
    contentEditorHref: "/editor",
    statusSince: "2026-06-07T11:30:00.000Z",
    priority: "P1",
    projectLocales: ["de-DE", "fr-FR"],
    agentReply: null,
    members: assignableMembersFixture,
    membersLoading: false,
    canEdit: true,
    disabled: false,
    onChange: fn(),
    onPriorityChange: fn(),
  },
  decorators: [
    (Story) => (
      <div className="w-72">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof IssueStatusPanel>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The reader has the query, and it is not answered yet. */
export const NeedsYou: Story = { args: { needsYou: true } };

export const Default: Story = {
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(canvas.getByRole("button", { name: /Open/ }));
    await userEvent.click(await screen.findByRole("option", { name: /Resolved/ }));
    await expect(args.onChange).toHaveBeenCalledWith({ status: "resolved" });
  },
};

export const ReadOnly: Story = { args: { canEdit: false } };

export const AgentWorking: Story = {
  args: {
    agentReply: {
      askedInCommentId: "comment_1",
      status: "running",
      errorCode: null,
      replyCommentId: null,
    },
  },
};

/** A query about a string that names no language is about the string in every language. */
export const AllLanguages: Story = {
  args: { issue: { ...answeredIssueFixture, targetLocale: null } },
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(canvas.getByRole("button", { name: /All languages/ }));
    await expect(await screen.findByRole("option", { name: /All languages/ })).toBeInTheDocument();
    await userEvent.click(await screen.findByRole("option", { name: /French/ }));
    await expect(args.onChange).toHaveBeenCalledWith({ targetLocale: "fr-FR" });
  },
};
