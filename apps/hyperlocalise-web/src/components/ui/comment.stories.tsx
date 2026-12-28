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
import { CheckIcon, DotsThreeIcon } from "@phosphor-icons/react";
import { useState, type ReactNode } from "react";
import { expect, fn } from "storybook/test";

import { Button } from "./button";
import {
  Comment,
  CommentEvent,
  CommentList,
  CommentReply,
  CommentReplyButton,
  CommentThread,
  MoreReplies,
  type CommentAuthor,
} from "./comment";
import { Box } from "./layout/box";
import { Text } from "./typography";

const NOW = Date.parse("2026-12-08T12:00:00Z");
const LINH: CommentAuthor = { kind: "person", name: "Linh Tran", userId: "linh" };
const JONAS: CommentAuthor = { kind: "person", name: "Jonas Weber", userId: "jonas" };
const AGENT: CommentAuthor = { kind: "agent", name: "Hyperlocalise" };

const Words = ({ children }: { children: ReactNode }) => (
  <Text size="small" lineHeight="loose" tone="content" breakBehavior="anywhere">
    {children}
  </Text>
);

const rootActions = (
  <>
    <Button variant="quiet" size="compact">
      <CheckIcon />
      Resolve
    </Button>
    <Button variant="quiet" size="icon-compact" aria-label="More actions">
      <DotsThreeIcon weight="bold" className="size-4" />
    </Button>
  </>
);

/**
 * Comments and replies, wherever people talk about their work. There are no boxes: a line joins the
 * pictures of one thread, and every comment starts at the same edge.
 */
const meta = {
  title: "UI/Comment",
  component: Comment,
  subcomponents: {
    CommentList,
    CommentEvent,
    CommentThread,
    MoreReplies,
    CommentReply,
    CommentReplyButton,
  },
  tags: ["autodocs"],
  decorators: [
    (Story) => (
      <Box maxWidth="form">
        <Story />
      </Box>
    ),
  ],
} satisfies Meta<typeof Comment>;

export default meta;
type Story = StoryObj;

/** Resolve stands on the first comment, because it ends the whole thread. */
export const Default: Story = {
  render: () => (
    <CommentList>
      <CommentThread>
        <Comment author={LINH} at="2026-12-08T10:00:00Z" now={NOW} actions={rootActions}>
          <Words>Too long for the button. Can it fit in 20 characters?</Words>
        </Comment>
        <Comment author={AGENT} at="2026-12-08T11:48:00Z" now={NOW}>
          <Words>“Jetzt kaufen” has 12.</Words>
        </Comment>
        <CommentReply author={JONAS}>
          <CommentReplyButton onClick={fn()}>Reply…</CommentReplyButton>
        </CommentReply>
      </CommentThread>
      <CommentThread>
        <Comment author={JONAS} at="2026-12-07T09:00:00Z" now={NOW} actions={rootActions}>
          <Words>Formal or informal here?</Words>
        </Comment>
        <CommentReply author={JONAS}>
          <CommentReplyButton onClick={fn()}>Reply…</CommentReplyButton>
        </CommentReply>
      </CommentThread>
    </CommentList>
  ),
};

/** Among comments, events are small, so the talk stands out. */
export const WithEvents: Story = {
  render: () => (
    <CommentList separator="space">
      <CommentEvent author={{ name: "Linh Tran" }} at="2026-12-07T09:00:00Z" now={NOW}>
        Linh Tran created the query
      </CommentEvent>
      <CommentEvent author={{ name: "Jonas Weber" }} at="2026-12-07T10:00:00Z" now={NOW}>
        Jonas Weber changed the type to Context request
      </CommentEvent>
      <CommentThread>
        <Comment author={LINH} at="2026-12-08T10:00:00Z" edited now={NOW}>
          <Words>Where does this text show?</Words>
        </Comment>
        <Comment author={AGENT} at="2026-12-08T10:02:00Z" now={NOW}>
          <Words>On the last step of checkout.</Words>
        </Comment>
      </CommentThread>
      <CommentEvent author={{ name: "Jonas Weber" }} at="2026-12-08T11:00:00Z" now={NOW}>
        Jonas Weber set the priority to High
      </CommentEvent>
    </CommentList>
  ),
};

/** A comment that mentions the person who reads has a pale blue ground. */
export const MentionsReader: Story = {
  render: () => (
    <CommentList>
      <CommentThread>
        <Comment author={LINH} at="2026-12-08T10:00:00Z" now={NOW} mentionsReader>
          <Words>Jonas, is this a verb?</Words>
        </Comment>
        <Comment author={JONAS} at="2026-12-08T11:00:00Z" now={NOW}>
          <Words>Yes.</Words>
        </Comment>
      </CommentThread>
    </CommentList>
  ),
};

function ResolvedExample() {
  const [open, setOpen] = useState(false);
  return (
    <CommentList>
      <CommentThread
        resolved={{
          excerpt: "Is “checkout” a verb or the page?",
          resolvedBy: "Linh Tran",
          replyCount: 1,
          open,
          onOpenChange: setOpen,
        }}
      >
        <Comment author={JONAS} at="2026-12-07T09:00:00Z" now={NOW}>
          <Words>Is “checkout” a verb or the page?</Words>
        </Comment>
        <Comment author={LINH} at="2026-12-07T10:00:00Z" now={NOW}>
          <Words>The page.</Words>
        </Comment>
      </CommentThread>
    </CommentList>
  );
}

/** A resolved thread is one row, and opens on a click. */
export const Resolved: Story = {
  render: () => <ResolvedExample />,
  play: async ({ canvas, userEvent }) => {
    const row = canvas.getByRole("button", { name: /Resolved by Linh Tran/ });
    await expect(row).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(row);
    await expect(await canvas.findByText("The page.")).toBeVisible();
    await expect(row).toHaveAttribute("aria-expanded", "true");
  },
};

/** The middle of a long thread waits behind a button, so the first question and the last answer show. */
export const LongThread: Story = {
  render: () => (
    <CommentList>
      <CommentThread>
        <Comment
          author={{ kind: "person", name: "Maximiliane Oberhauser-Schwarzenbacher-Lindqvist" }}
          at="2026-12-05T09:00:00Z"
          now={NOW}
          actions={rootActions}
        >
          <Words>
            Donaudampfschifffahrtsgesellschaftskapitänskajüte breaks the layout, see
            https://example.com/screens/checkout/step-3?variant=long
          </Words>
        </Comment>
        <MoreReplies count={8} authors={[JONAS, LINH, AGENT, JONAS]} onShow={fn()} />
        <Comment author={{ kind: "person", name: null }} at="2026-12-08T11:55:00Z" now={NOW}>
          <Words>OK</Words>
        </Comment>
      </CommentThread>
    </CommentList>
  ),
};
