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

import { PageShell } from "@/components/ui/page-shell";

import { DictionariesEmptyState } from "./dictionaries-empty-state";

const meta = {
  title: "Packages/Dictionaries/Browsing dictionaries/Empty state",
  component: DictionariesEmptyState,
  // Only the empty part: the page around it brings the title.
  parameters: { layout: "fullscreen", pageText: { disable: true } },
  args: { onCreate: fn() },
  decorators: [
    (Story) => (
      <PageShell>
        <Story />
      </PageShell>
    ),
  ],
} satisfies Meta<typeof DictionariesEmptyState>;

export default meta;
type Story = StoryObj<typeof meta>;

/** What a dictionary is for, before a workspace has one. */
export const Default: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Create dictionary" }));
    await expect(args.onCreate).toHaveBeenCalled();
  },
};
