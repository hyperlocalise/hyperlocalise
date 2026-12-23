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
  title: "Packages/Chatting with AI/Conversation Empty State",
  component: ConversationEmptyState,
} satisfies Meta<typeof ConversationEmptyState>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const WithPicture: Story = {
  args: {
    icon: <EmptyScene scene="hello" />,
    title: "Ask about your translations",
    description: "For example, which strings changed this week.",
  },
};
