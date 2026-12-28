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

import { IncludedModels } from "./included-models";

const meta = {
  title: "Packages/AI/Setting default models/IncludedModels",
  component: IncludedModels,
  tags: ["autodocs"],
  args: {
    models: [
      { task: "tts", model: "openai/gpt-tts" },
      { task: "transcribe", model: "openai/gpt-transcribe" },
      { task: "image", model: "openai/gpt-image" },
      { task: "video", model: "google/veo" },
    ],
  },
} satisfies Meta<typeof IncludedModels>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Open: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "View models" }));
    await expect(canvas.getByText("Text to speech")).toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: "Hide models" })).toBeInTheDocument();
  },
};
