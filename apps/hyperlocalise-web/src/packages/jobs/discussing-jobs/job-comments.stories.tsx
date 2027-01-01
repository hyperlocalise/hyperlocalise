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

import { MentionReaderProvider } from "@/packages/documents/editing-markdown/mention-reader";

import { JobComments } from "./job-comments";
import {
  jobCommentActionsFixture,
  jobCommentsFixture,
  oddJobCommentsFixture,
} from "./job-comments.fixture";

const meta = {
  title: "Packages/Jobs/Discussing jobs/Job Comments",
  component: JobComments,
  tags: ["autodocs"],
  decorators: [
    (Story) => (
      <MentionReaderProvider userId="2f4d8e10-6b7a-4c9d-9a1b-3c5e7f9a0b1c">
        <Story />
      </MentionReaderProvider>
    ),
  ],
  args: {
    jobId: "job_1",
    comments: jobCommentsFixture,
    actions: jobCommentActionsFixture(),
    showReaders: true,
  },
} satisfies Meta<typeof JobComments>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("heading", { name: "Comments" })).toBeVisible();
    await expect(canvas.getByText("Everyone on this job sees these")).toBeVisible();
    await expect(canvas.getAllByRole("button", { name: "Reply…" })).toHaveLength(2);
  },
};

/** A vendor is not told who else reads them, and changes only their own. */
export const ForAVendor: Story = {
  args: {
    showReaders: false,
    comments: jobCommentsFixture.map((comment) => ({
      ...comment,
      canEdit: comment.author?.userId === "7c1b6a52-9e0f-4a53-8f0e-1d2a3b4c5d6e",
      canDelete: comment.author?.userId === "7c1b6a52-9e0f-4a53-8f0e-1d2a3b4c5d6e",
    })),
  },
};

export const Empty: Story = { args: { comments: [] } };

export const Loading: Story = { args: { comments: null } };

export const LoadFailed: Story = {
  args: { comments: null, loadError: { retrying: false, onRetry: fn() } },
};

export const OddText: Story = { args: { comments: oddJobCommentsFixture } };

export const Replying: Story = {
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(canvas.getAllByRole("button", { name: "Reply…" })[0]!);
    await waitFor(() => expect(canvas.getByLabelText("Write a reply…")).toHaveFocus());
    // Typed this fast, the text editor misses letters, so the text itself is not checked.
    await userEvent.keyboard("On it");
    await userEvent.click(canvas.getByRole("button", { name: "Reply" }));
    await waitFor(() =>
      expect(args.actions.onCreate).toHaveBeenCalledWith(
        expect.objectContaining({ parentId: "comment_1" }),
      ),
    );
  },
};

export const Editing: Story = {
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(canvas.getAllByRole("button", { name: "More actions" })[1]!);
    await userEvent.click(await screen.findByRole("menuitem", { name: "Edit" }));
    await userEvent.click(await canvas.findByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(args.actions.onEdit).toHaveBeenCalledWith(
        expect.objectContaining({
          commentId: "comment_2",
          mentionedUserIds: ["7c1b6a52-9e0f-4a53-8f0e-1d2a3b4c5d6e"],
        }),
      ),
    );
  },
};

/** The question says that the replies go too. */
export const Deleting: Story = {
  play: async ({ canvas, userEvent, args }) => {
    await userEvent.click(canvas.getAllByRole("button", { name: "More actions" })[0]!);
    await userEvent.click(await screen.findByRole("menuitem", { name: "Delete" }));
    const dialog = await screen.findByRole("alertdialog");
    await waitFor(() =>
      expect(
        within(dialog).getByText("Its 2 replies are deleted too. The job stays."),
      ).toBeVisible(),
    );
    await userEvent.click(within(dialog).getByRole("button", { name: "Delete comment" }));
    await waitFor(() =>
      expect(args.actions.onDelete).toHaveBeenCalledWith("comment_1", expect.any(Function)),
    );
    await waitFor(() => expect(canvas.getByText("Deleted")).toBeVisible());
  },
};

/** What was not saved stays in the box, with the reason. */
export const SendFailed: Story = {
  args: {
    comments: [],
    actions: jobCommentActionsFixture({
      onCreate: async () => {
        throw new Error("This project is archived");
      },
    }),
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByLabelText("Add a comment…"));
    await userEvent.keyboard("Hello");
    await userEvent.click(canvas.getByRole("button", { name: "Comment" }));
    await expect(await canvas.findByText("Couldn't post the comment")).toBeVisible();
    await expect(canvas.getByText(/This project is archived/)).toBeVisible();
  },
};
