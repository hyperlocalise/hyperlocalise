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

import {
  Message,
  MessageAvatar,
  MessageContent,
  MessageFooter,
  MessageGroup,
  MessageHeader,
} from "./message";

const meta = {
  title: "UI/Message",
  component: Message,
} satisfies Meta<typeof Message>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Overview: Story = {
  render: () => (
    <MessageGroup className="max-w-lg gap-6 p-6">
      <Message>
        <MessageAvatar className="size-8 text-xs">HL</MessageAvatar>
        <MessageContent>
          <MessageHeader>Hyperlocalise</MessageHeader>
          <div className="rounded-2xl bg-muted px-3.5 py-2">
            The French release notes are ready. Should I send them for review?
          </div>
          <MessageFooter>2 minutes ago</MessageFooter>
        </MessageContent>
      </Message>
      <Message align="end">
        <MessageAvatar className="size-8 text-xs">QA</MessageAvatar>
        <MessageContent>
          <div className="rounded-2xl bg-primary-solid px-3.5 py-2 text-primary-foreground">
            Yes, assign them to the Paris team.
          </div>
          <MessageFooter>Just now</MessageFooter>
        </MessageContent>
      </Message>
      <Message>
        <MessageContent>
          <div data-variant="ghost">A reply without a bubble or an avatar.</div>
          <MessageFooter>Just now</MessageFooter>
        </MessageContent>
      </Message>
    </MessageGroup>
  ),
};
