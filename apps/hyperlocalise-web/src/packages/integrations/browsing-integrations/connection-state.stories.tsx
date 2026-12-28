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

import { Rows } from "@/components/ui/layout/rows";

import { ConnectionState } from "./connection-state";

const meta = {
  title: "Packages/Integrations/Browsing integrations/Connection state",
  component: ConnectionState,
  args: { state: "connected" },
} satisfies Meta<typeof ConnectionState>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Connected: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Connected")).toBeVisible();
  },
};

export const EveryState: Story = {
  render: () => (
    <Rows spacing="1.5u">
      <ConnectionState state="connected" />
      <ConnectionState state="checking" />
      <ConnectionState state="sign-in-expired" />
      <ConnectionState state="key-refused" />
      <ConnectionState state="could-not-connect" />
      <ConnectionState state="off" />
    </Rows>
  ),
};

const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();

/** With the syncs that use the account. A broken account says how many stopped with it. */
export const WithSyncs: Story = {
  render: () => (
    <Rows spacing="1.5u">
      <ConnectionState
        state="connected"
        syncs={{ lastSyncedAt: minutesAgo(2), stopped: 0, needLook: 0 }}
      />
      <ConnectionState
        state="connected"
        syncs={{ lastSyncedAt: minutesAgo(3 * 24 * 60), stopped: 1, needLook: 1 }}
      />
      <ConnectionState
        state="sign-in-expired"
        syncs={{ lastSyncedAt: minutesAgo(24 * 60), stopped: 3, needLook: 0 }}
      />
      <ConnectionState
        state="key-refused"
        syncs={{ lastSyncedAt: minutesAgo(24 * 60), stopped: 0, needLook: 0 }}
      />
      <ConnectionState
        state="checking"
        syncs={{ lastSyncedAt: minutesAgo(2), stopped: 0, needLook: 0 }}
      />
      <ConnectionState state="off" syncs={{ lastSyncedAt: null, stopped: 0, needLook: 0 }} />
    </Rows>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByText("2 syncs need a look")).toBeVisible();
    await expect(canvas.getByText("3 syncs stopped")).toBeVisible();
    await expect(canvas.getByText(/^Last synced/)).toBeVisible();
  },
};
