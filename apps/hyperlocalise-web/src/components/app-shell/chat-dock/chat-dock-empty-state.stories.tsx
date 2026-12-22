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
import { ChatDockEmptyState } from "./chat-dock-empty-state";

const meta = {
  title: "App shell/Chat dock/Empty state",
  component: ChatDockEmptyState,
  args: { onSelectSuggestion: () => {} },
  decorators: [
    (Story) => (
      <div className="flex h-80 w-full max-w-[30rem] flex-col border border-border">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof ChatDockEmptyState>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Demo: Story = {};
export const WorstCase: Story = {
  args: {
    pageContext: {
      kind: "content-editor-segment",
      segmentId: "checkout",
      key: "checkout.confirmation",
      sourceText: "checkout.delivery.shippingAddress.👩🏽‍💻.confirmationMessage",
    },
  },
};
