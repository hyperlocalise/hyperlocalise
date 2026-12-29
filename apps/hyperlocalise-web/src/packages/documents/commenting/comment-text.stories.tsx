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

import { Box } from "@/components/ui/layout/box";
import { MentionReaderProvider } from "@/packages/documents/editing-markdown/mention-reader";

import { CommentText } from "./comment-text";

const MINA = "11111111-1111-4111-8111-111111111111";
const JONAS = "22222222-2222-4222-8222-222222222222";

const meta = {
  title: "Packages/Documents/Commenting/Comment text",
  component: CommentText,
  args: { value: "Good, please use the same in the app." },
  decorators: [
    (Story) => (
      <MentionReaderProvider userId={MINA}>
        <Box maxWidth="form" padding="2u">
          <Story />
        </Box>
      </MentionReaderProvider>
    ),
  ],
} satisfies Meta<typeof CommentText>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The reader stands out from other people. Teams, everyone, the agent and queries have an icon. */
export const Mentions: Story = {
  args: {
    value: [
      `You: [@Mina Chen](mention:user:${MINA})`,
      `A person: [@Jonas Weber](mention:user:${JONAS})`,
      "A team: [@German reviewers](mention:team:de)",
      "Everyone: [@Everyone](mention:everyone)",
      "The agent: [@Hyperlocalise](mention:agent:hyperlocalise)",
      "A query: [@WEB-9 Pay button](mention:issue:33333333-3333-4333-8333-333333333333:web)",
      `Two scripts: هل هذا فعل؟ [@Mina Chen](mention:user:${MINA}) شكرا`,
    ].join("\n\n"),
  },
  play: async ({ canvas, canvasElement }) => {
    await canvas.findByText("@Jonas Weber");
    await expect(canvasElement.querySelectorAll("[data-mention-reader]")).toHaveLength(2);
    const [you, person] = canvas.getAllByRole("link");
    await expect(getComputedStyle(you!).backgroundColor).not.toBe(
      getComputedStyle(person!).backgroundColor,
    );
  },
};

export const Default: Story = {};
