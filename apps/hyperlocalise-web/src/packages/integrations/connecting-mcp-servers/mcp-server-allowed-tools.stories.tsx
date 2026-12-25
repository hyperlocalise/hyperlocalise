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
import { expect, fn, userEvent, waitFor } from "storybook/test";

import { McpServerAllowedTools } from "./mcp-server-allowed-tools";
import { mcpServerToolsFixture } from "./mcp-servers.fixture";

const meta = {
  title: "Packages/Integrations/Connecting MCP servers/Allowed tools",
  component: McpServerAllowedTools,
  args: {
    allowedTools: [],
    tools: mcpServerToolsFixture,
    failure: null,
    open: true,
    onOpenChange: fn(),
    onRetry: fn(),
    onSave: fn(async () => {}),
  },
  parameters: { layout: "padded" },
} satisfies Meta<typeof McpServerAllowedTools>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Nothing is ticked on a new server. */
export const ChooseTools: Story = {
  play: async ({ args, canvas }) => {
    const search = canvas.getByRole("checkbox", { name: "Search terms" });
    await expect(search).not.toBeChecked();
    await expect(canvas.getByRole("button", { name: "Save tools" })).toBeDisabled();
    await userEvent.click(search);
    await userEvent.click(canvas.getByRole("button", { name: "Save tools" }));
    await expect(args.onSave).toHaveBeenCalledWith(["terms.search"]);
  },
};

/** A tool that the server stopped offering is dropped with the next save. */
export const AllowedToolIsGone: Story = {
  args: { allowedTools: ["terms.search", "terms.export"] },
  play: async ({ args, canvas }) => {
    await expect(canvas.getByText("2 tools allowed")).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Save tools" }));
    await expect(args.onSave).toHaveBeenCalledWith(["terms.search"]);
  },
};

export const SaveFailed: Story = {
  args: {
    onSave: fn(async () => {
      throw new Error("down");
    }),
  },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("checkbox", { name: "Search terms" }));
    await userEvent.click(canvas.getByRole("button", { name: "Save tools" }));
    await expect(await canvas.findByRole("alert")).toBeVisible();
  },
};

export const NoTools: Story = {
  args: { tools: [] },
  play: async ({ canvas }) => {
    await waitFor(() => expect(canvas.getByText("This server offers no tools.")).toBeVisible());
  },
};

export const SignInRefused: Story = {
  args: {
    allowedTools: ["terms.search"],
    tools: undefined,
    failure: "mcp_server_sign_in_refused",
  },
  play: async ({ args, canvas }) => {
    await expect(canvas.getByRole("alert")).toHaveTextContent("refused the sign-in");
    await userEvent.click(canvas.getByRole("button", { name: "Try again" }));
    await expect(args.onRetry).toHaveBeenCalled();
  },
};

export const Loading: Story = { args: { tools: undefined } };

export const Closed: Story = { args: { open: false } };
