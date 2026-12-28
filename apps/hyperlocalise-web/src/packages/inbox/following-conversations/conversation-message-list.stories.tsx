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

import {
  conversationsFixture,
  createStreamedAssistantMessage,
  currentUserFixture,
  messagesFixture,
} from "./conversations.fixture";
import { ConversationMessageList } from "./conversation-message-list";

const meta = {
  title: "Packages/Inbox/Following conversations/Conversation message list",
  component: ConversationMessageList,
  parameters: {
    layout: "padded",
  },
  decorators: [
    (Story) => (
      <div className="h-[32rem] w-full max-w-3xl border border-border bg-background">
        <Story />
      </div>
    ),
  ],
  args: {
    conversationId: conversationsFixture[0].id,
    currentUser: currentUserFixture,
    messages: messagesFixture,
    isLoading: false,
    isStreaming: false,
    streamedAssistant: null,
    creditExhaustedNotice: "Your workspace has used all of its AI credit.",
    onRenderError: fn(),
  },
} satisfies Meta<typeof ConversationMessageList>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas }) => {
    const userMessage = canvas.getByText(
      "Can you localize the hero section for French and German?",
    );
    await expect(userMessage).toBeInTheDocument();
    await expect(userMessage.closest('[data-slot="message-bubble"]')).toBeInTheDocument();
    await expect(
      canvas.getByText(
        "I'll start by extracting the hero strings and creating translation jobs for French and German.",
      ),
    ).toBeInTheDocument();
  },
};

export const Loading: Story = {
  args: {
    messages: [],
    isLoading: true,
  },
};

export const Empty: Story = {
  args: {
    messages: [],
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("No messages yet")).toBeInTheDocument();
  },
};

export const Streaming: Story = {
  args: {
    isStreaming: true,
    streamedAssistant: createStreamedAssistantMessage(),
  },
};

const jobPart = (targetLocales: string[]) => ({
  type: "tool-createTranslationJob" as const,
  toolCallId: "create-job",
  state: "output-available" as const,
  input: { type: "string", targetLocales },
  output: { success: true, jobId: "job_1", status: "enqueued" },
});
const reactPart = {
  type: "tool-react" as const,
  toolCallId: "react",
  state: "output-available" as const,
  input: { emoji: "❤️" },
  output: { shown: true },
};

/** The flags are the languages the agent took on. A thank-you gets a heart and no reply. */
export const Reactions: Story = {
  args: {
    messages: [
      messagesFixture[0],
      {
        ...messagesFixture[1],
        text: "I created translation jobs for French and German. Both use your Website glossary.",
        parts: [
          jobPart(["fr-FR", "de-DE"]),
          {
            type: "text",
            text: "I created translation jobs for French and German. Both use your Website glossary.",
          },
        ],
      },
      { ...messagesFixture[0], id: "msg_thanks", text: "Perfect, thank you!" },
      { ...messagesFixture[1], id: "msg_heart", text: "❤️", parts: [reactPart] },
    ],
  },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByText("Hyperlocalise took on French (France) and German (Germany)"),
    ).toBeInTheDocument();
    await expect(canvas.getByText("Hyperlocalise reacted with a heart")).toBeInTheDocument();
    // Only the first reply has a row.
    await expect(canvas.getAllByText("Hyperlocalise")).toHaveLength(1);
  },
};

/** The server has started on the message. */
export const PickedUp: Story = {
  args: {
    messages: [messagesFixture[0]],
    isStreaming: true,
    streamedAssistant: createStreamedAssistantMessage({
      message: {
        id: "stream-picked-up",
        role: "assistant",
        parts: [{ type: "data-status", data: { message: "Thinking…" } }],
      },
    }),
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Hyperlocalise is on it")).toBeInTheDocument();
    await expect(canvas.getByRole("status")).toHaveTextContent("Thinking…");
  },
};

/** Before the first words of a reply arrive. */
export const Working: Story = {
  args: {
    messages: [messagesFixture[0]],
    isStreaming: true,
    streamedAssistant: createStreamedAssistantMessage({
      message: { id: "stream-working", role: "assistant", parts: [] },
    }),
  },
  play: async ({ canvas }) => {
    const text = await canvas.findByText("Hyperlocalise is working…");
    await expect(text).toBeVisible();
    await expect(text.closest('[data-slot="marker"]')).toHaveAttribute("role", "status");
  },
};

export const CreatingMissingStoryProgress: Story = {
  args: {
    messages: [messagesFixture[0]],
    isStreaming: true,
    streamedAssistant: createStreamedAssistantMessage({
      message: {
        id: "stream-missing-story-progress",
        role: "assistant",
        parts: [
          {
            type: "tool-todoWrite",
            toolCallId: "initial-plan",
            state: "output-available",
            input: {
              todos: [
                {
                  id: "find-story",
                  content: "Find the target component and an existing preview",
                  status: "in-progress",
                },
              ],
            },
            output: {
              success: true,
              todos: [
                {
                  id: "find-story",
                  content: "Find the target component and an existing preview",
                  status: "in-progress",
                },
              ],
            },
          },
          {
            type: "tool-todoWrite",
            toolCallId: "missing-story-plan",
            state: "output-available",
            input: {
              todos: [
                {
                  id: "find-story",
                  content: "Find the target component and an existing preview",
                  status: "completed",
                },
                {
                  id: "prepare-preview",
                  content: "No preview found — create a temporary one with mock data",
                  status: "in-progress",
                },
                {
                  id: "capture",
                  content: "Capture and verify the screenshot",
                  status: "todo",
                },
              ],
            },
            output: {
              success: true,
              todos: [
                {
                  id: "find-story",
                  content: "Find the target component and an existing preview",
                  status: "completed",
                },
                {
                  id: "prepare-preview",
                  content: "No preview found — create a temporary one with mock data",
                  status: "in-progress",
                },
                {
                  id: "capture",
                  content: "Capture and verify the screenshot",
                  status: "todo",
                },
              ],
            },
          },
        ],
      },
    }),
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Progress")).toBeInTheDocument();
    await expect(
      canvas.getByText("No preview found — create a temporary one with mock data"),
    ).toBeInTheDocument();
    await expect(canvas.getAllByRole("status")).toHaveLength(1);
  },
};

export const ScreenshotProgressAndReasoning: Story = {
  args: {
    messages: [messagesFixture[0]],
    isStreaming: true,
    streamedAssistant: createStreamedAssistantMessage({
      message: {
        id: "stream-screenshot-progress",
        role: "assistant",
        parts: [
          {
            type: "reasoning",
            text: "I found a matching preview and am checking the localized state.",
            state: "done",
          },
          {
            type: "tool-captureScreenshot",
            toolCallId: "capture-story",
            state: "input-available",
            input: {
              target: {
                type: "storybook",
                storyId: "app-inbox-message-list--default",
              },
            },
          },
          {
            type: "data-toolProgress",
            id: "capture-story",
            data: {
              toolCallId: "capture-story",
              message: "Loading the preview…",
            },
          },
        ],
      },
    }),
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Loading the preview…")).toBeInTheDocument();
    await expect(
      canvas.getByText("I found a matching preview and am checking the localized state."),
    ).toBeInTheDocument();
  },
};

export const CompactExploreToolsStreaming: Story = {
  args: {
    messages: [messagesFixture[0]],
    isStreaming: true,
    streamedAssistant: createStreamedAssistantMessage({
      message: {
        id: "stream-explore-live",
        role: "assistant",
        parts: [
          {
            type: "tool-grep",
            toolCallId: "grep-save",
            state: "output-available",
            input: { pattern: "Save", path: "apps/web/src" },
            output: { matches: 2 },
          },
          {
            type: "tool-read",
            toolCallId: "read-form",
            state: "input-available",
            input: { path: "apps/web/src/components/settings/account-form.tsx" },
          },
        ],
      },
    }),
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Reading account-form.tsx")).toBeInTheDocument();
    await expect(canvas.queryByText(/^grep$/i)).not.toBeInTheDocument();
  },
};

export const CompactExploreToolsCompleted: Story = {
  args: {
    messages: [messagesFixture[0]],
    isStreaming: false,
    streamedAssistant: createStreamedAssistantMessage({
      message: {
        id: "stream-explore-done",
        role: "assistant",
        parts: [
          {
            type: "tool-grep",
            toolCallId: "grep-save",
            state: "output-available",
            input: { pattern: "Save", path: "apps/web/src" },
            output: { matches: 2 },
          },
          {
            type: "tool-read",
            toolCallId: "read-form",
            state: "output-available",
            input: { path: "apps/web/src/components/settings/account-form.tsx" },
            output: { content: "..." },
          },
          {
            type: "tool-grep",
            toolCallId: "grep-cancel",
            state: "output-available",
            input: { pattern: "Cancel" },
            output: { matches: 1 },
          },
          {
            type: "text",
            text: "I found the Save label in the account settings form.",
            state: "done",
          },
        ],
      },
    }),
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Explored account-form.tsx, 2 searches")).toBeInTheDocument();
    await expect(
      canvas.getByText("I found the Save label in the account settings form."),
    ).toBeInTheDocument();
  },
};
