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

import {
  WebflowConnectionPanel,
  type WebflowConnection,
  type WebflowDiscovery,
} from "./webflow-connection-panel";

const connection: WebflowConnection = {
  id: "1",
  displayName: "Acme marketing site",
  siteId: "site_acme",
  collectionIds: ["collection_blog"],
  validationStatus: "valid",
  validationMessage: null,
  maskedTokenSuffix: "…wxyz",
};

const discovery: WebflowDiscovery = {
  sites: [
    { id: "site_acme", displayName: "Acme" },
    { id: "site_docs", displayName: "Acme Docs" },
  ],
  site: { id: "site_acme", displayName: "Acme" },
  collections: [
    { id: "collection_blog", displayName: "Blog posts", slug: "blog" },
    { id: "collection_help", displayName: "Help articles", slug: "help" },
  ],
  scopes: { sitesRead: true },
};

const meta = {
  title: "Packages/Integrations/Connecting content systems/Webflow",
  component: WebflowConnectionPanel,
  args: {
    service: serviceFixture("Webflow", "Sites and collections"),
    connection,
    isLoading: false,
    isError: false,
    canManage: true,
    isReady: true,
    onDiscover: fn(async () => discovery),
    onSave: fn(async () => {}),
    onDisconnect: fn(async () => {}),
  },
  parameters: { layout: "padded" },
} satisfies Meta<typeof WebflowConnectionPanel>;

export default meta;
type Story = StoryObj<typeof meta>;

export const NotConnected: Story = {
  args: { connection: null },
  play: async ({ args }) => {
    await userEvent.click(screen.getByRole("button", { name: "Connect" }));
    // Opening moves focus into the sheet. Typing before that loses letters on a slow computer.
    const sheet = await screen.findByRole("dialog", { name: "Webflow" });
    await waitFor(() => expect(sheet).toContainElement(document.activeElement as HTMLElement));
    await userEvent.type(await screen.findByLabelText("Site API token"), "example-token");
    await userEvent.click(screen.getByRole("button", { name: "Test token" }));
    await userEvent.click(await screen.findByRole("checkbox", { name: /Help articles/ }));
    await userEvent.click(screen.getByRole("button", { name: "Save connection" }));
    await expect(args.onSave).toHaveBeenCalledWith({
      displayName: "Webflow",
      siteId: "site_acme",
      collectionIds: ["collection_blog"],
      siteToken: "example-token",
    });
  },
};

export const Connected: Story = {
  play: async () => {
    await userEvent.click(screen.getByRole("button", { name: "Manage" }));
    await waitFor(() => expect(screen.getByText("Token …wxyz")).toBeVisible());
    await userEvent.click(screen.getByRole("button", { name: "Test token" }));
    await expect(await screen.findByRole("checkbox", { name: /Blog posts/ })).toBeChecked();
    await expect(screen.getByRole("checkbox", { name: /Help articles/ })).not.toBeChecked();
  },
};

export const TokenRejected: Story = {
  args: {
    onDiscover: fn(async () => ({
      sites: [],
      site: null,
      collections: [],
      scopes: { sitesRead: false },
    })),
  },
  play: async () => {
    await userEvent.click(screen.getByRole("button", { name: "Manage" }));
    await userEvent.click(await screen.findByRole("button", { name: "Test token" }));
    await expect(await screen.findByRole("alert")).toBeInTheDocument();
  },
};

export const InvalidToken: Story = {
  args: {
    connection: {
      ...connection,
      validationStatus: "invalid",
      validationMessage: "Invalid or expired Webflow token.",
    },
  },
  play: async () => {
    await userEvent.click(screen.getByRole("button", { name: "Reconnect" }));
    await waitFor(() =>
      expect(screen.getByText("Invalid or expired Webflow token.")).toBeVisible(),
    );
  },
};

export const ReadOnly: Story = {
  args: { canManage: false },
  play: async () => {
    await userEvent.click(screen.getByRole("button", { name: "View only" }));
    await waitFor(() => expect(screen.getByText("Token …wxyz")).toBeVisible());
  },
};

/** Asks first, because the key must be entered again. */
export const Disconnect: Story = {
  play: async ({ args }) => {
    await userEvent.click(screen.getByRole("button", { name: "Manage" }));
    await userEvent.click(await screen.findByRole("button", { name: "Disconnect" }));
    const question = await screen.findByRole("alertdialog", {
      name: "Disconnect Acme marketing site?",
    });
    await userEvent.click(within(question).getByRole("button", { name: "Disconnect Webflow" }));
    await waitFor(() => expect(args.onDisconnect).toHaveBeenCalled());
  },
};

export const DisconnectFailed: Story = {
  args: {
    onDisconnect: fn(async () => {
      throw new Error("An automation still uses it.");
    }),
  },
  play: async () => {
    await userEvent.click(screen.getByRole("button", { name: "Manage" }));
    await userEvent.click(await screen.findByRole("button", { name: "Disconnect" }));
    await userEvent.click(await screen.findByRole("button", { name: "Disconnect Webflow" }));
    await expect(await screen.findByText(/An automation still uses it/)).toBeInTheDocument();
  },
};

export const Loading: Story = { args: { isLoading: true } };

export const LoadFailed: Story = { args: { isError: true } };
