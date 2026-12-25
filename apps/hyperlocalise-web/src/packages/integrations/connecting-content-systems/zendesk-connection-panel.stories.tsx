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

import { serviceFixture } from "@/packages/integrations/browsing-integrations/connections.fixture";

import { ZendeskConnectionPanel, type ZendeskConnection } from "./zendesk-connection-panel";

const connection: ZendeskConnection = {
  id: "1",
  displayName: "Acme Help",
  subdomain: "acme",
  helpCenterSubdomain: "acme",
  clientId: "hyperlocalise",
  maskedSecretSuffix: "…wxyz",
};

const meta = {
  title: "Packages/Integrations/Connecting content systems/Zendesk",
  component: ZendeskConnectionPanel,
  args: {
    service: serviceFixture("Zendesk", "Help center articles"),
    connections: [connection],
    isLoading: false,
    isError: false,
    canManage: true,
    onRetry: fn(),
    onSave: fn(async () => "1"),
    onDisconnect: fn(async () => {}),
  },
  parameters: { layout: "padded" },
} satisfies Meta<typeof ZendeskConnectionPanel>;

export default meta;
type Story = StoryObj<typeof meta>;

export const NotConnected: Story = {
  args: { connections: [] },
  play: async ({ args, canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Connect" }));
    await userEvent.type(await canvas.findByLabelText("Zendesk subdomain"), "acme");
    await userEvent.type(canvas.getByLabelText("OAuth client identifier"), "hyperlocalise");
    await userEvent.type(canvas.getByLabelText("OAuth client secret"), "example-secret");
    await userEvent.click(canvas.getByRole("button", { name: "Save connection" }));
    await expect(args.onSave).toHaveBeenCalledWith(
      {
        displayName: "",
        subdomain: "acme",
        helpCenterSubdomain: "",
        clientId: "hyperlocalise",
        clientSecret: "example-secret",
      },
      null,
    );
  },
};

export const Connected: Story = {
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Manage" }));
    await waitFor(() => expect(canvas.getByText(/acme\.zendesk\.com/)).toBeVisible());
  },
};

export const SeveralBrands: Story = {
  args: {
    connections: [
      connection,
      { ...connection, id: "2", displayName: "Acme Shop Help", helpCenterSubdomain: "acme-shop" },
    ],
  },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Manage" }));
    await userEvent.click(await canvas.findByRole("button", { name: "Edit Acme Shop Help" }));
    await expect(canvas.getByLabelText("Brand subdomain (optional)")).toHaveValue("acme-shop");
  },
};

export const ReadOnly: Story = {
  args: { canManage: false },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "View only" }));
    const note = await canvas.findByText("View only.");
    await waitFor(() => expect(note).toBeVisible());
    await expect(canvas.queryByRole("button", { name: "Disconnect Acme Help" })).toBeNull();
  },
};

/** Asks first, because the key must be entered again. */
export const Disconnect: Story = {
  play: async ({ args, canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Manage" }));
    await userEvent.click(await canvas.findByRole("button", { name: "Disconnect Acme Help" }));
    const question = await screen.findByRole("alertdialog", { name: "Disconnect Acme Help?" });
    await userEvent.click(within(question).getByRole("button", { name: "Disconnect Zendesk" }));
    await waitFor(() => expect(args.onDisconnect).toHaveBeenCalledWith("1"));
  },
};

export const DisconnectFailed: Story = {
  args: {
    onDisconnect: fn(async () => {
      throw new Error("An automation still uses it.");
    }),
  },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Manage" }));
    await userEvent.click(await canvas.findByRole("button", { name: "Disconnect Acme Help" }));
    await userEvent.click(await screen.findByRole("button", { name: "Disconnect Zendesk" }));
    await expect(await screen.findByText(/An automation still uses it/)).toBeInTheDocument();
  },
};

export const Loading: Story = { args: { connections: [], isLoading: true } };

export const LoadFailed: Story = {
  args: { connections: [], isError: true },
  play: async ({ args, canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Connect" }));
    await userEvent.click(await canvas.findByRole("button", { name: /try again/i }));
    await expect(args.onRetry).toHaveBeenCalled();
  },
};
