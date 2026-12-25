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

import { DomainPrompts } from "./domain-prompts";
import { storyAnswers } from "./researching-domains.fixture";

const meta = {
  title: "Packages/Domains/Researching domains/Domain prompts",
  component: DomainPrompts,
  tags: ["autodocs"],
  args: {
    prompt: "What is the best localisation platform for a product team?",
    answers: storyAnswers,
    onRun: fn(),
  },
} satisfies Meta<typeof DomainPrompts>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Run prompt" }));
    await expect(args.onRun).toHaveBeenCalledWith(args.prompt);
  },
};

export const NoAnswers: Story = { args: { answers: [] } };
