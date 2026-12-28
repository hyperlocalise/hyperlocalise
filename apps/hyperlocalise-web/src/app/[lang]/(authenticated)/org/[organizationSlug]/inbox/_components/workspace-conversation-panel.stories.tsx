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
import { expect, fn } from "storybook/test";

import { FailureNotice } from "@/components/ui/failure-notice";

import {
  conversationsFixture,
  createStreamedAssistantMessage,
  currentUserFixture,
  linkedJobsFixture,
  longTranscriptFixture,
  messagesFixture,
} from "@/packages/inbox/following-conversations/conversations.fixture";
import { WorkspaceConversationPanel } from "./workspace-conversation-panel";

const meta = {
  title: "App/Inbox/ConversationPanel",
  component: WorkspaceConversationPanel,
  parameters: {
    layout: "fullscreen",
  },
  decorators: [
    (Story) => (
      <div className="flex h-[40rem] min-h-0 flex-col overflow-hidden bg-background">
        <Story />
      </div>
    ),
  ],
  args: {
    organizationSlug: "acme",
    currentUser: currentUserFixture,
    conversation: conversationsFixture[0],
    messages: messagesFixture,
    messagesIsLoading: false,
    jobs: linkedJobsFixture,
    jobsIsLoading: false,
    isSending: false,
    isStreaming: false,
    streamedAssistant: null,
    onSendMessage: fn(),
  },
} satisfies Meta<typeof WorkspaceConversationPanel>;

export default meta;
type Story = StoryObj<typeof meta>;

export const ChatConversation: Story = {
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("heading", { name: "Translate homepage hero copy" }),
    ).toBeInTheDocument();
    await expect(canvas.getByPlaceholderText("Ask Hyperlocalise…")).toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: "Send reply" })).toBeInTheDocument();
  },
};

export const NoSelection: Story = {
  args: {
    conversation: undefined,
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Select a conversation to view details")).toBeInTheDocument();
  },
};

export const NewRequest: Story = {
  args: {
    conversation: undefined,
    isComposingNew: true,
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("heading", { name: "New Request" })).toBeInTheDocument();
    await expect(canvas.getByText("Welcome to Hyperlocalise")).toBeInTheDocument();
    await expect(canvas.getByPlaceholderText("Ask Hyperlocalise…")).toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: "Send reply" })).toBeInTheDocument();
  },
};

export const LoadingMessages: Story = {
  args: {
    messages: [],
    messagesIsLoading: true,
    jobsIsLoading: true,
  },
};

export const LoadingConversation: Story = {
  args: {
    conversation: undefined,
    messages: [],
    messagesIsLoading: true,
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByLabelText("Loading conversation")).toBeInTheDocument();
  },
};

export const EmptyMessages: Story = {
  args: {
    messages: [],
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("No messages yet")).toBeInTheDocument();
  },
};

export const EmailConversation: Story = {
  args: {
    conversation: conversationsFixture[1],
    messages: [],
    jobs: [],
  },
  play: async ({ canvas }) => {
    await expect(canvas.queryByPlaceholderText("Ask Hyperlocalise…")).not.toBeInTheDocument();
  },
};

export const Streaming: Story = {
  args: {
    isStreaming: true,
    streamedAssistant: createStreamedAssistantMessage(),
  },
};

export const LongTranscript: Story = {
  args: {
    messages: longTranscriptFixture,
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText(longTranscriptFixture[0]!.text)).toBeInTheDocument();
  },
};

/** The message stays in the box, and the reason sits above it. */
export const MessageNotSent: Story = {
  args: {
    draft: "Please keep the product name in English.",
    failure: <FailureNotice title="Couldn't send your message. Try again." onDismiss={fn()} />,
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("alert")).toHaveTextContent("Couldn't send your message.");
  },
};
