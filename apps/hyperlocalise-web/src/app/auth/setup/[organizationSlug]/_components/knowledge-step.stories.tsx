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

import { TranslationMemoriesIcon } from "@/components/ui/app-icons";

import { KnowledgeFileSlot } from "./knowledge-step";

const file = { name: "website-memory.tmx", size: 11_000_000 };

const meta = {
  title: "Onboarding/Knowledge file",
  component: KnowledgeFileSlot,
  // One part of a step, not a page with a title.
  parameters: { pageText: { disable: true } },
  args: {
    icon: <TranslationMemoriesIcon aria-hidden className="size-4" />,
    label: "Translation memory",
    hint: "TMX, XLIFF, XLSX or CSV",
    accept: ".tmx,.csv",
    file: null,
    status: "idle",
    error: null,
    disabled: false,
    onPick: fn(),
  },
  decorators: [
    (Story) => (
      <main className="max-w-xl p-6">
        <Story />
      </main>
    ),
  ],
} satisfies Meta<typeof KnowledgeFileSlot>;

export default meta;
type Story = StoryObj<typeof meta>;

export const NoFile: Story = {};

export const Picked: Story = { args: { file } };

export const Sending: Story = {
  args: { file, status: "importing", progress: { state: "sending", sent: 0.68 }, disabled: true },
  play: async ({ canvas }) => {
    await expect(canvas.getByText(/68%/)).toBeVisible();
  },
};

export const Finishing: Story = {
  args: { file, status: "importing", progress: { state: "finishing" }, disabled: true },
};

export const Started: Story = {
  args: { file, status: "imported", progress: { state: "done" } },
};

export const Failed: Story = {
  args: {
    file,
    status: "failed",
    progress: { state: "failed" },
    error: "We couldn't import this translation memory. Check the file and try again.",
  },
};
