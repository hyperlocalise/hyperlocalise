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
import { expect } from "storybook/test";

import { Comment, CommentList, CommentThread } from "@/components/ui/comment";

import { CommentText } from "./comment-text";
import { LongThread } from "./long-thread";

const NAMES = ["Linh Tran", "Jonas Weber", "Mina Chen"];

type Said = { id: number; text: string };

function Example({ count }: { count: number }) {
  const comments = Array.from({ length: count }, (_, id): Said => ({ id, text: `Answer ${id}` }));
  const authorOf = ({ id }: Said) => ({ kind: "person", name: NAMES[id % NAMES.length] }) as const;
  return (
    <CommentList>
      <CommentThread>
        <LongThread comments={comments} authorOf={authorOf}>
          {(comment) => (
            <Comment key={comment.id} author={authorOf(comment)}>
              <CommentText value={comment.text} />
            </Comment>
          )}
        </LongThread>
      </CommentThread>
    </CommentList>
  );
}

const meta = {
  title: "Packages/Documents/Commenting/Long thread",
  component: Example,
  args: { count: 9 },
} satisfies Meta<typeof Example>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The middle shows on a click. */
export const Default: Story = {
  play: async ({ canvas, userEvent }) => {
    await expect(canvas.queryByText("Answer 4")).toBeNull();
    await userEvent.click(canvas.getByRole("button", { name: "Show 5 more replies" }));
    await expect(canvas.getByText("Answer 4")).toBeVisible();
  },
};

/** Six comments still show in full. */
export const Short: Story = { args: { count: 6 } };
