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

import { AgentTodoProgress } from "./agent-todo-progress";

const meta = {
  title: "Packages/AI/Chatting with AI/Agent Todo Progress",
  component: AgentTodoProgress,
  tags: ["autodocs"],
  argTypes: { items: { control: false } },
} satisfies Meta<typeof AgentTodoProgress>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Steps that are done, under way and still to come. */
export const Default: Story = {
  args: {
    items: [
      { id: "1", content: "Read the checkout strings", status: "completed" },
      { id: "2", content: "Check them against the glossary", status: "in-progress" },
      { id: "3", content: "Open a pull request", status: "todo" },
    ],
  },
  play: async ({ canvas }) => {
    await expect(canvas.getAllByRole("listitem")).toHaveLength(3);
  },
};

export const LongSteps: Story = {
  tags: ["!autodocs"],
  args: {
    items: [
      {
        id: "1",
        content:
          "Compare every string on the checkout, basket and order confirmation screens with the approved German terms, and list the ones that use the informal form of address",
        status: "in-progress",
      },
      {
        id: "2",
        content: "Donaudampfschifffahrtsgesellschaftskapitänsmütze".repeat(4),
        status: "todo",
      },
    ],
  },
};
