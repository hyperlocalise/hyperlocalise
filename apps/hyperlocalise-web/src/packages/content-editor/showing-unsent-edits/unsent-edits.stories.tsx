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
import { expect, fn, screen, waitFor } from "storybook/test";

import { SaveStatusForScreenReaders, UnsentEdits } from "./unsent-edits";

const meta = {
  title: "CAT/Unsent edits",
  component: UnsentEdits,
  decorators: [
    (Story) => (
      <div className="max-w-sm bg-background p-4 text-foreground">
        <Story />
      </div>
    ),
  ],
  args: { isOffline: false, unsynced: 0, kept: [] },
} satisfies Meta<typeof UnsentEdits>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Nothing shows until an edit has waited for a second. */
export const Waiting: Story = {
  args: { unsynced: 2 },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByRole("button", { name: "2 unsynced changes" }, { timeout: 3_000 }),
    ).toBeVisible();
  },
};

export const Offline: Story = { args: { isOffline: true, unsynced: 1 } };

/** Text the server refused stays here, so that nobody loses it. */
export const NotSaved: Story = {
  args: {
    kept: [
      {
        id: "greeting",
        text: "Bienvenue à nouveau, {name}",
        reason: "Not saved, because this string is locked.",
        dismiss: fn(),
      },
    ],
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "1 change not saved" }));
    await waitFor(() => expect(screen.getByText("Bienvenue à nouveau, {name}")).toBeVisible());
  },
};

/** Where the editor waits for each save, only screen readers hear that it is done. */
export const ForScreenReaders: Story = {
  render: () => <SaveStatusForScreenReaders label="Offline" isSaving={false} />,
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("status")).toHaveTextContent("Offline");
  },
};
