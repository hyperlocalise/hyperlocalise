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

import { EmptyScene } from "@/components/ui/empty-scene";

import { ConversationEmptyState } from "./conversation-empty-state";

const meta = {
  title: "Packages/AI/Chatting with AI/Conversation Empty State",
  component: ConversationEmptyState,
  tags: ["autodocs"],
  argTypes: {
    icon: { control: false },
    children: { control: false },
    title: { control: "text" },
    description: { control: "text" },
  },
} satisfies Meta<typeof ConversationEmptyState>;

export default meta;
type Story = StoryObj<typeof meta>;

/** It has its own words, for a conversation without messages. */
export const Default: Story = {};

/** Say what people can ask here. */
export const WithPicture: Story = {
  args: {
    icon: <EmptyScene scene="hello" />,
    title: "Ask about your translations",
    description: "For example, which strings changed this week.",
  },
};
