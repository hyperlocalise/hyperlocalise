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

import { Rows } from "@/components/ui/layout/rows";
import { Text } from "@/components/ui/typography";

import { ConnectionSign } from "./connection-sign";
import type { ConnectionState } from "./connection-store";

const SINCE = new Date(2026, 11, 26, 10, 42).getTime();
const lost = { since: SINCE, nextTryAt: null, kept: 3, inTab: 0 };

const meta = {
  title: "App shell/Connection sign",
  component: ConnectionSign,
  args: {
    state: { kind: "offline", ...lost },
    keeps: { strings: true, queries: true },
    statusPageUrl: "https://status.hyperlocalise.com/",
    onTryAgain: fn(),
  },
} satisfies Meta<typeof ConnectionSign>;
export default meta;
type Story = StoryObj<typeof meta>;

const opens = (title: string): Story["play"] =>
  async function open({ canvas, userEvent }) {
    await userEvent.click(canvas.getByRole("button"));
    await waitFor(() => expect(screen.getByRole("dialog", { name: title })).toBeVisible());
  };

/** In the editor, where work goes on and edits are kept in the browser. */
export const Offline: Story = {
  play: async (context) => {
    await opens("You're offline. Keep translating")!(context);
    await context.userEvent.click(screen.getByRole("button", { name: "Try again" }));
    await expect(context.args.onTryAgain).toHaveBeenCalledOnce();
  },
};

/** On a page that keeps nothing. */
export const OfflineOnAnotherPage: Story = {
  args: { state: { kind: "offline", ...lost, kept: 0 }, keeps: { strings: false, queries: false } },
  play: opens("You're offline"),
};

/** The person's internet works, and we don't. */
export const Outage: Story = {
  args: { state: { kind: "outage", ...lost } },
  play: opens("It's us, not your internet"),
};

/** Closing the tab loses these, so the sign is red. */
export const OnlyInThisTab: Story = {
  args: {
    state: { kind: "offline", ...lost, kept: 0, inTab: 2 },
    keeps: { strings: false, queries: false },
  },
  play: opens("You're offline. Keep this tab open"),
};

export const Slow: Story = {
  args: { state: { kind: "slow", kept: 2 } },
  play: opens("The connection is slow"),
};

/** Only the connection for teammates' changes is down. Saving works. */
export const LiveUpdatesPaused: Story = {
  args: { state: { kind: "paused", kept: 0 } },
  play: opens("Live updates are paused"),
};

export const Back: Story = {
  args: { state: { kind: "back", sending: 0, sent: 3, refused: 0 } },
  play: opens("You're back, and so are your edits"),
};

/** Someone else changed the same string meanwhile. Both texts are kept. */
export const BackWithAnEditThatNeedsYou: Story = {
  args: { state: { kind: "back", sending: 0, sent: 2, refused: 1 } },
  play: opens("You're back online"),
};

/** Nothing shows while all is well. */
export const AllIsWell: Story = {
  args: { state: null },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole("button")).toBeNull();
    await expect(canvas.getByRole("status")).toBeEmptyDOMElement();
  },
};

const EVERY_STATE: [string, ConnectionState][] = [
  ["Their internet is gone", { kind: "offline", ...lost }],
  ["Our servers don't answer", { kind: "outage", ...lost }],
  ["An edit takes long to arrive", { kind: "slow", kept: 2 }],
  ["Only live updates are down", { kind: "paused", kept: 0 }],
  ["Back, edits on their way", { kind: "back", sending: 3, sent: 0, refused: 0 }],
  ["Back, everything sent", { kind: "back", sending: 0, sent: 3, refused: 0 }],
  ["Back, and one was refused", { kind: "back", sending: 0, sent: 2, refused: 1 }],
  ["Edits that only the tab has", { kind: "offline", ...lost, kept: 0, inTab: 2 }],
];

export const EveryState: Story = {
  render: (args) => (
    <Rows spacing="2u">
      {EVERY_STATE.map(([when, state]) => (
        <Rows key={when} spacing="0.5u" alignX="start">
          <Text size="small">{when}</Text>
          <ConnectionSign {...args} state={state} />
        </Rows>
      ))}
    </Rows>
  ),
};
