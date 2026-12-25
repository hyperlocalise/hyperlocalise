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
import { expect, fn, screen, userEvent, waitFor, within } from "storybook/test";

import { McpServerAllowedTools } from "./mcp-server-allowed-tools";
import { McpServerConnectionPanel } from "./mcp-server-connection-panel";
import { mcpServerToolsFixture, termBankFixture } from "./mcp-servers.fixture";

const meta = {
  title: "Packages/Integrations/Connecting MCP servers/MCP servers",
  component: McpServerConnectionPanel,
  args: {
    connections: [termBankFixture],
    isLoading: false,
    isError: false,
    canManage: true,
    renderTools: () => (
      <McpServerAllowedTools
        allowedTools={["terms.search"]}
        tools={mcpServerToolsFixture}
        failure={null}
        open={false}
        onOpenChange={fn()}
        onRetry={fn()}
        onSave={fn(async () => {})}
      />
    ),
    onAdd: fn(async () => "new-server"),
    onDisconnect: fn(async () => {}),
  },
  parameters: { layout: "padded" },
} satisfies Meta<typeof McpServerConnectionPanel>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Connected: Story = {
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Manage" }));
    await waitFor(() => expect(canvas.getByText("1 tool allowed")).toBeVisible());
  },
};

export const AddFirst: Story = {
  args: { connections: [] },
  play: async ({ args, canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Connect" }));
    const [name, address] = await canvas.findAllByRole("textbox");
    await userEvent.type(name!, "Term bank");
    await userEvent.type(address!, "https://terms.example.com/mcp");
    await userEvent.click(canvas.getByRole("button", { name: /^Save/ }));
    await expect(args.onAdd).toHaveBeenCalledWith(
      expect.objectContaining({
        displayName: "Term bank",
        serverUrl: "https://terms.example.com/mcp",
        authKind: "none",
      }),
    );
  },
};

export const AddFailed: Story = {
  args: {
    connections: [],
    onAdd: fn(async () => {
      throw new Error("The server did not answer.");
    }),
  },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Connect" }));
    await userEvent.click(await canvas.findByRole("button", { name: /^Save/ }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent("The server did not answer.");
  },
};

/** Asks first, because the key must be entered again. */
export const Disconnect: Story = {
  play: async ({ args, canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Manage" }));
    await userEvent.click(await canvas.findByRole("button", { name: "Disconnect Term bank" }));
    const question = within(
      await screen.findByRole("alertdialog", { name: "Disconnect Term bank?" }),
    );
    await userEvent.click(question.getByRole("button", { name: "Disconnect MCP server" }));
    await expect(args.onDisconnect).toHaveBeenCalledWith("term-bank");
  },
};

export const ReadOnly: Story = { args: { canManage: false } };

export const Loading: Story = { args: { connections: [], isLoading: true } };

export const LoadFailed: Story = { args: { connections: [], isError: true } };
