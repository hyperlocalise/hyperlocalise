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
import { expect, fn, screen, waitFor, within } from "storybook/test";

import {
  issueCommentActionsFixture,
  issueCommentFixture,
  issueFeedFixture,
} from "./answered-query.fixture";
import { IssueCommentThread } from "./issue-comment-thread";

const meta = {
  title: "Packages/Queries/Answering queries/Issue Comment Thread",
  component: IssueCommentThread,
  tags: ["autodocs"],
  args: { issueId: "issue_1", items: issueFeedFixture, actions: issueCommentActionsFixture() },
} satisfies Meta<typeof IssueCommentThread>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Empty: Story = { args: { items: [] } };

export const Loading: Story = { args: { items: [], isLoading: true } };

export const LoadError: Story = { args: { items: [], isError: true } };

export const MoreToLoad: Story = {
  args: { hasMore: true, onLoadMore: fn() },
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Load more comments" }));
    await expect(args.onLoadMore).toHaveBeenCalled();
  },
};

/** The comment says it is gone, and then leaves. */
export const Deleting: Story = {
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(canvas.getAllByRole("button", { name: "Delete" })[0]!);
    const dialog = await screen.findByRole("alertdialog");
    await userEvent.click(within(dialog).getByRole("button", { name: /Delete/ }));
    await waitFor(() =>
      expect(args.actions.onDelete).toHaveBeenCalledWith("comment_1", expect.any(Function)),
    );
  },
};

/** The agent works on the answer, and everyone in the thread sees it. */
export const AgentPickedUp: Story = {
  args: {
    items: [
      {
        kind: "comment_thread",
        root: issueCommentFixture({
          agentReply: { status: "running", errorCode: null, replyCommentId: null },
        }),
        replies: [],
      },
    ],
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Hyperlocalise is on it")).toBeInTheDocument();
  },
};

/** The agent didn't answer, and can be asked once more. */
export const AgentFailed: Story = {
  args: {
    items: [
      {
        kind: "comment_thread",
        root: issueCommentFixture({
          agentReply: { status: "failed", errorCode: null, replyCommentId: null },
        }),
        replies: [],
      },
    ],
  },
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Try again" }));
    await expect(args.actions.onAskAgentAgain).toHaveBeenCalledWith("comment_1");
  },
};
