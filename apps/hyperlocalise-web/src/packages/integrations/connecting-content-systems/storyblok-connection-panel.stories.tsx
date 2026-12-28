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
  StoryblokConnectionPanel,
  type StoryblokConnection,
  type StoryblokDiscovery,
} from "./storyblok-connection-panel";

const connection: StoryblokConnection = {
  id: "1",
  displayName: "Acme space",
  region: "eu",
  spaceId: "101",
  folderSlugs: ["blog"],
  validationStatus: "valid",
  validationMessage: null,
  maskedTokenSuffix: "…wxyz",
};

const discovery: StoryblokDiscovery = {
  spaces: [
    { id: "101", name: "Acme space" },
    { id: "102", name: "Acme sandbox" },
  ],
  space: {
    id: "101",
    name: "Acme space",
    languages: [
      { code: "fr", name: "French" },
      { code: "de", name: "German" },
    ],
  },
  folders: [
    { id: "1", name: "Blog", fullSlug: "blog" },
    { id: "2", name: "News", fullSlug: "news" },
  ],
  translationExportAvailable: true,
};

const meta = {
  title: "Packages/Integrations/Connecting content systems/Storyblok",
  component: StoryblokConnectionPanel,
  args: {
    service: serviceFixture("Storyblok", "Stories and folders"),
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
} satisfies Meta<typeof StoryblokConnectionPanel>;

export default meta;
type Story = StoryObj<typeof meta>;

export const NotConnected: Story = {
  args: { connection: null },
  play: async ({ args }) => {
    await userEvent.click(screen.getByRole("button", { name: "Connect" }));
    await userEvent.type(await screen.findByLabelText("Personal access token"), "example-token");
    await userEvent.click(screen.getByRole("button", { name: "Load spaces" }));
    await userEvent.click(await screen.findByRole("checkbox", { name: /News/ }));
    await userEvent.click(screen.getByRole("button", { name: "Save connection" }));
    await expect(args.onSave).toHaveBeenCalledWith({
      displayName: "Acme space",
      region: "eu",
      spaceId: "101",
      folderSlugs: ["news"],
      accessToken: "example-token",
    });
  },
};

export const Connected: Story = {
  play: async () => {
    await userEvent.click(screen.getByRole("button", { name: "Manage" }));
    await waitFor(() => expect(screen.getByText("Token …wxyz")).toBeVisible());
    await userEvent.click(screen.getByRole("button", { name: "Load spaces" }));
    await expect(await screen.findByRole("checkbox", { name: /Blog/ })).toBeChecked();
  },
};

export const PlanWithoutExport: Story = {
  args: { onDiscover: fn(async () => ({ ...discovery, translationExportAvailable: false })) },
  play: async () => {
    await userEvent.click(screen.getByRole("button", { name: "Manage" }));
    await userEvent.click(await screen.findByRole("button", { name: "Load spaces" }));
    await waitFor(() =>
      expect(screen.getByText(/plan doesn't include translation export/)).toBeVisible(),
    );
  },
};

export const InvalidToken: Story = {
  args: {
    connection: {
      ...connection,
      validationStatus: "invalid",
      validationMessage: "Invalid or expired Storyblok personal access token.",
    },
  },
  play: async () => {
    await userEvent.click(screen.getByRole("button", { name: "Reconnect" }));
    await waitFor(() =>
      expect(screen.getByText("Invalid or expired Storyblok personal access token.")).toBeVisible(),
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
    const question = await screen.findByRole("alertdialog", { name: "Disconnect Acme space?" });
    await userEvent.click(within(question).getByRole("button", { name: "Disconnect Storyblok" }));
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
    await userEvent.click(await screen.findByRole("button", { name: "Disconnect Storyblok" }));
    await expect(await screen.findByText(/An automation still uses it/)).toBeInTheDocument();
  },
};

export const Loading: Story = { args: { isLoading: true } };

export const LoadFailed: Story = { args: { isError: true } };
