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
import { expect, fn, waitFor } from "storybook/test";

import { Text } from "@/components/ui/typography";

import { Button } from "@/components/ui/button";

import { ConversationPanel, NewRequestPanel } from "./conversation-panel";
import { conversationsFixture, linkedJobsFixture } from "./conversations.fixture";

const meta = {
  title: "Packages/Inbox/Following conversations/Conversation panel",
  component: ConversationPanel,
  parameters: { layout: "fullscreen" },
  decorators: [
    (Story) => (
      <div className="flex h-[32rem] min-h-0 flex-col overflow-hidden bg-background">
        <Story />
      </div>
    ),
  ],
  args: {
    children: <Text size="small">The messages</Text>,
    composer: <Text size="small">The message box</Text>,
    conversation: conversationsFixture[0],
    isLoading: false,
    jobs: linkedJobsFixture,
    jobsIsLoading: false,
  },
} satisfies Meta<typeof ConversationPanel>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("heading", { name: "Translate homepage hero copy" }),
    ).toBeInTheDocument();
    await expect(canvas.getByText("The messages")).toBeInTheDocument();
  },
};

export const Loading: Story = { args: { conversation: undefined, isLoading: true } };

export const NotFound: Story = { args: { conversation: undefined, conversationNotFound: true } };

export const LoadFailed: Story = {
  args: { conversation: undefined, onRetryConversationLoad: fn() },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button"));
    await expect(args.onRetryConversationLoad).toHaveBeenCalled();
  },
};

const onDraftChange = fn();

/** A suggestion goes into the message box, which gets the cursor. */
export const NewRequest: Story = {
  render: () => (
    <NewRequestPanel
      onDraftChange={onDraftChange}
      renderIntro={(suggest) => (
        <Button onClick={() => suggest("Find context for ")}>Find context</Button>
      )}
      composer={<textarea aria-label="Message" />}
    />
  ),
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Find context" }));
    await expect(onDraftChange).toHaveBeenCalledWith("Find context for ");
    await waitFor(() => expect(canvas.getByRole("textbox")).toHaveFocus());
  },
};
