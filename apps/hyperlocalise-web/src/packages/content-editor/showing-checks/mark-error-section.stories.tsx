"use client";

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

import { ContentEditorEditorMqmErrorSection } from "./mark-error-section";

const meta = {
  title: "CAT/Mark an error",
  component: ContentEditorEditorMqmErrorSection,
  decorators: [
    (Story) => (
      <div className="max-w-sm bg-background p-4 text-foreground">
        <Story />
      </div>
    ),
  ],
  args: {
    targetText: "Bienvenue à nouveau",
    onSubmit: fn().mockResolvedValue(undefined),
  },
} satisfies Meta<typeof ContentEditorEditorMqmErrorSection>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Closed: Story = {};

export const Open: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Mark an error" }));
    await expect(canvas.getByRole("button", { name: "Cancel" })).toBeVisible();
  },
};
