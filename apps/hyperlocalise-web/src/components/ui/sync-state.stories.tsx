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

import { Rows } from "./layout/rows";
import { SyncState, type SyncStateProps } from "./sync-state";

const meta = {
  title: "UI/SyncState",
  component: SyncState,
  tags: ["autodocs"],
  args: { status: "done", children: "Synced", detail: "4 minutes ago" },
} satisfies Meta<typeof SyncState>;

export default meta;
type Story = StoryObj<typeof meta>;

const STATES: (SyncStateProps & { children: string })[] = [
  { status: "queued", children: "Not synced yet", detail: "Starts at the next push" },
  { status: "running", children: "Syncing", detail: "7 of 12 files" },
  { status: "done", children: "Synced", detail: "4 minutes ago" },
  { status: "problem", children: "2 files skipped", detail: "Synced 5 days ago" },
  { status: "failed", children: "Sign-in expired", detail: "Last synced yesterday" },
  { status: "failed", children: "Couldn't sync", detail: "Last synced 2 days ago" },
  { status: "stopped", children: "Paused", detail: "Last synced 3 days ago" },
];

export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Synced")).toBeVisible();
    await expect(canvas.getByText("4 minutes ago")).toBeVisible();
  },
};

/** For lists. A failure names its cause, and keeps the time of the last sync that worked. */
export const States: Story = {
  render: () => (
    <Rows spacing="2u">
      {STATES.map((state) => (
        <SyncState key={state.children} {...state} />
      ))}
    </Rows>
  ),
};

/** For the header of a page about one sync. */
export const Inline: Story = {
  render: () => (
    <Rows spacing="2u">
      {STATES.map((state) => (
        <SyncState key={state.children} {...state} layout="inline" />
      ))}
    </Rows>
  ),
};

/** An account that syncs nothing, or whose last sync isn't known, has no second line. */
export const WordOnly: Story = { args: { children: "Connected", detail: undefined } };
