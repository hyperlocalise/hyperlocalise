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

import { ModelProviders } from "./model-providers";

const meta = {
  title: "Packages/AI/Setting default models/ModelProviders",
  component: ModelProviders,
  tags: ["autodocs"],
  parameters: { pageText: { disable: true } },
  args: {
    providers: [
      {
        id: "openai",
        name: "OpenAI",
        connection: { keyHint: "••••8F2A", checkedAt: "2026-12-19T00:00:00Z" },
      },
      { id: "anthropic", name: "Anthropic" },
      { id: "deepl", name: "DeepL" },
    ],
    onOpen: fn(),
  },
} satisfies Meta<typeof ModelProviders>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Connect Anthropic" }));
    await expect(args.onOpen).toHaveBeenCalledWith("anthropic");
  },
};

/** For people who may see the providers but not change their keys. */
export const ReadOnly: Story = { args: { onOpen: undefined } };
