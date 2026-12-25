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
import { expect, fn, waitFor } from "storybook/test";

import { ProviderMemoryEntries, ProviderMemoryStatus } from "./provider-memory-status";

const hoursAgo = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();

const meta = {
  title: "Packages/Memories/Refreshing memories/Provider memory",
  component: ProviderMemoryStatus,
  args: {
    provider: "Crowdin",
    externalUrl: "https://crowdin.example/tm/42",
    freshness: { lastSyncedAt: hoursAgo(0.1), failure: null },
    onRefresh: fn(async () => undefined),
    reconnectLink: <a href="#integrations" />,
  },
} satisfies Meta<typeof ProviderMemoryStatus>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Refresh" }));
    await expect(args.onRefresh).toHaveBeenCalled();
    await waitFor(() => expect(canvas.getByText("Refreshed")).toBeVisible());
  },
};

/** The word names the cause, and the button fixes it. */
export const SignInExpired: Story = {
  args: { freshness: { lastSyncedAt: hoursAgo(72), failure: { cause: "sign-in-expired" } } },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Sign-in expired")).toBeInTheDocument();
    await expect(canvas.getByRole("link", { name: "Reconnect" })).toBeInTheDocument();
  },
};

/** People who may not change integrations read whom to ask. */
export const AskAnAdmin: Story = {
  args: {
    freshness: { lastSyncedAt: null, failure: { cause: "sign-in-expired" } },
    reconnectLink: undefined,
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText(/Ask a workspace admin to reconnect Crowdin/)).toBeVisible();
    await expect(canvas.queryByRole("link", { name: "Reconnect" })).toBeNull();
  },
};

/** A new sign-in doesn't help when the TMS is only slow. */
export const TookTooLong: Story = {
  args: { freshness: { lastSyncedAt: hoursAgo(1), failure: { cause: "timeout" } } },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("button", { name: "Try again" })).toBeInTheDocument();
    await expect(canvas.queryByRole("link", { name: "Reconnect" })).toBeNull();
  },
};

/** Nothing reads a stored copy again, so it has no button. */
export const StoredCopyFailed: Story = {
  args: {
    externalUrl: null,
    onRefresh: undefined,
    freshness: {
      lastSyncedAt: hoursAgo(72),
      failure: { cause: "other", detail: "Crowdin refused the export of this memory." },
    },
  },
};

export const NeverSynced: Story = {
  args: { onRefresh: undefined, freshness: { lastSyncedAt: null, failure: null } },
};

export const EntriesOfALiveMemory: Story = {
  render: () => <ProviderMemoryEntries provider="Crowdin" />,
};
