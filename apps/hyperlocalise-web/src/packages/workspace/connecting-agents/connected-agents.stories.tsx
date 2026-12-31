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
import { useState } from "react";

import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, screen, waitFor, within } from "storybook/test";

import { ConnectedAgents, type ConnectedAgent } from "./connected-agents";

const agents: ConnectedAgent[] = [
  {
    id: "agent_1",
    name: "Claude Code",
    host: "claude.ai",
    connectedAt: "2026-12-28T09:00:00.000Z",
    lastUsedAt: "2026-12-29T08:15:00.000Z",
  },
  {
    id: "agent_2",
    name: null,
    host: "agents.example.com",
    connectedAt: "2026-11-02T14:30:00.000Z",
    lastUsedAt: null,
  },
];

const meta = {
  title: "Packages/Workspace/Connecting agents/ConnectedAgents",
  component: ConnectedAgents,
  tags: ["autodocs"],
  args: {
    agents,
    onRetry: fn(),
    onDisconnect: fn<(agentId: string) => Promise<unknown>>(async () => {}),
  },
} satisfies Meta<typeof ConnectedAgents>;

export default meta;
type Story = StoryObj<typeof meta>;

/** An agent that gave no name is "Unknown agent", and its address says where it signed in from. */
export const Default: Story = {};

export const NoneConnected: Story = { args: { agents: [] } };

export const Loading: Story = { args: { agents: undefined } };

export const LoadFailed: Story = { args: { agents: undefined, loadFailed: true } };

/** The same agent on two computers. The question shows which one it is about. */
export const SameName: Story = {
  tags: ["!autodocs"],
  args: {
    agents: [
      agents[0]!,
      { ...agents[0]!, id: "agent_3", connectedAt: "2026-10-05T09:00:00.000Z", lastUsedAt: null },
    ],
  },
  play: async ({ canvas, userEvent }) => {
    const buttons = canvas.getAllByRole("button", { name: "Disconnect Claude Code" });
    await expect(buttons[0]).toHaveAccessibleDescription(/Dec 28/);
    await expect(buttons[1]).toHaveAccessibleDescription(/Oct 5/);
    await userEvent.click(buttons[1]!);
    const dialog = within(await screen.findByRole("alertdialog"));
    await waitFor(() => expect(dialog.getByText(/Oct 5/)).toBeVisible());
  },
};

/** The row says "Disconnected" for a moment, and the other agent stays. */
export const Disconnect: Story = {
  tags: ["!autodocs"],
  render: function Render(args) {
    const [current, setCurrent] = useState(agents);
    return (
      <ConnectedAgents
        {...args}
        agents={current}
        onDisconnect={async (id) => setCurrent((all) => all.filter((agent) => agent.id !== id))}
      />
    );
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Disconnect Claude Code" }));
    const dialog = within(
      await screen.findByRole("alertdialog", { name: "Disconnect Claude Code?" }),
    );
    await userEvent.click(dialog.getByRole("button", { name: "Disconnect Claude Code" }));
    await waitFor(() => expect(canvas.getByText("Disconnected")).toBeVisible());
    await waitFor(() => expect(canvas.getAllByRole("listitem")).toHaveLength(1), {
      timeout: 4000,
    });
    await expect(canvas.getByText("Unknown agent")).toBeVisible();
  },
};

/** The question stays open with the reason. */
export const DisconnectFailed: Story = {
  tags: ["!autodocs"],
  args: {
    onDisconnect: fn(async () => {
      throw new Error("The server could not be reached.");
    }),
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Disconnect Unknown agent" }));
    const dialog = within(await screen.findByRole("alertdialog"));
    await userEvent.click(dialog.getByRole("button", { name: "Disconnect Unknown agent" }));
    await waitFor(() =>
      expect(dialog.getByText("Couldn't disconnect Unknown agent")).toBeVisible(),
    );
  },
};
