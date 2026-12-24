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
import { expect, waitFor } from "storybook/test";

import { Message, MessageContent } from "./message";
import {
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerProvider,
  MessageScrollerViewport,
} from "./message-scroller";

const meta = {
  title: "UI/Message Scroller",
  component: MessageScroller,
  subcomponents: {
    MessageScrollerProvider,
    MessageScrollerViewport,
    MessageScrollerContent,
    MessageScrollerItem,
    MessageScrollerButton,
  },
  tags: ["autodocs"],
  argTypes: { children: { control: false } },
} satisfies Meta<typeof MessageScroller>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Give it a height. The button appears when the latest message is out of sight. */
export const Default: Story = {
  render: () => (
    <div className="h-80 max-w-lg">
      <MessageScrollerProvider defaultScrollPosition="start">
        <MessageScroller className="rounded-xl border border-border">
          <MessageScrollerViewport>
            <MessageScrollerContent className="p-4">
              {Array.from({ length: 16 }, (_, index) => (
                <MessageScrollerItem key={index} messageId={`message-${index}`}>
                  <Message>
                    <MessageContent>{`Translated batch ${index + 1} of 16.`}</MessageContent>
                  </Message>
                </MessageScrollerItem>
              ))}
            </MessageScrollerContent>
          </MessageScrollerViewport>
          <MessageScrollerButton />
        </MessageScroller>
      </MessageScrollerProvider>
    </div>
  ),
  play: async ({ canvas, canvasElement, userEvent }) => {
    const viewport = canvasElement.querySelector('[data-slot="message-scroller-viewport"]')!;
    const button = await canvas.findByRole("button");
    await waitFor(() => expect(button).toHaveAttribute("data-active", "true"));
    await userEvent.click(button);
    await waitFor(() =>
      expect(viewport.scrollHeight - viewport.clientHeight - viewport.scrollTop).toBeLessThan(2),
    );
    await waitFor(() => expect(button).toHaveAttribute("data-active", "false"));
  },
};
