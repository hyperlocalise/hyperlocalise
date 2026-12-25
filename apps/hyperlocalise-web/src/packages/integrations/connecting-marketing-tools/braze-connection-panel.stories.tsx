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
import { expect, fn, screen, userEvent, waitFor } from "storybook/test";

import {
  connectedFixture,
  connectionActionsFixture,
  ExpandableStory,
  loadFailedFixture,
  loadingFixture,
  needsReconnectFixture,
  notConnectedFixture,
  serviceFixture,
} from "@/packages/integrations/browsing-integrations/connections.fixture";

import { BrazeConnectionPanel } from "./braze-connection-panel";

const meta = {
  title: "Packages/Integrations/Connecting marketing tools/Braze",
  component: BrazeConnectionPanel,
  args: {
    ...connectionActionsFixture,
    service: serviceFixture("Braze", "Emails and campaigns"),
    connection: notConnectedFixture,
    isReady: true,
    savedEndpoint: null,
    onSave: fn(async () => {}),
  },
  render: (args) => (
    <ExpandableStory>{(state) => <BrazeConnectionPanel {...args} {...state} />}</ExpandableStory>
  ),
  parameters: { layout: "padded" },
} satisfies Meta<typeof BrazeConnectionPanel>;

export default meta;
type Story = StoryObj<typeof meta>;

export const NotConnected: Story = {
  play: async ({ args, canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Connect" }));
    await waitFor(() =>
      expect(
        canvas.getByText(
          "Paste a Braze REST API key and choose the REST cluster for that instance.",
        ),
      ).toBeVisible(),
    );
    await userEvent.type(canvas.getByLabelText("API key"), "new-key");
    await userEvent.click(canvas.getByRole("button", { name: /^REST cluster/ }));
    await userEvent.type(
      await screen.findByRole("combobox", { name: "Search or paste a REST endpoint" }),
      "https://rest.fra-01.braze.eu/",
    );
    await waitFor(() =>
      expect(
        screen.queryByRole("option", { name: "US-01 · https://rest.iad-01.braze.com" }),
      ).toBeNull(),
    );
    await userEvent.click(
      await screen.findByRole("option", { name: "EU-01 · https://rest.fra-01.braze.eu" }),
    );
    await expect(await canvas.findByRole("button", { name: /^REST cluster/ })).toHaveTextContent(
      "EU-01 · https://rest.fra-01.braze.eu",
    );
    await userEvent.click(canvas.getByRole("button", { name: "Save" }));
    await expect(args.onSave).toHaveBeenCalledWith({ apiKey: "new-key", restEndpoint: "fra-01" });
  },
};

export const Connected: Story = {
  args: { connection: connectedFixture, savedEndpoint: "iad-03" },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Manage" }));
    await waitFor(() => expect(canvas.getByText("Token ending in wxyz")).toBeVisible());
    await expect(canvas.getByRole("button", { name: /^REST cluster/ })).toHaveTextContent(
      "US-03 · https://rest.iad-03.braze.com",
    );
  },
};

export const NoMatchingCluster: Story = {
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Connect" }));
    await userEvent.click(await canvas.findByRole("button", { name: /^REST cluster/ }));
    await userEvent.type(
      await screen.findByRole("combobox", { name: "Search or paste a REST endpoint" }),
      "https://dashboard.braze.com",
    );
    await expect(await screen.findByText("No REST cluster matches.")).toBeVisible();
  },
};

const missingPermission =
  "This API key is missing Braze permissions: canvas.list. Add them in Settings → APIs and Identifiers, then save again.";

export const MissingPermission: Story = {
  args: {
    connection: connectedFixture,
    savedEndpoint: "iad-03",
    onSave: fn(async () => {
      throw new Error(missingPermission);
    }),
  },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Manage" }));
    await userEvent.type(await canvas.findByLabelText("API key"), "limited-key");
    await userEvent.click(canvas.getByRole("button", { name: "Save" }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent(missingPermission);
    await expect(canvas.getByLabelText("API key")).toHaveValue("limited-key");
  },
};

export const ReadOnly: Story = {
  args: { connection: connectedFixture, savedEndpoint: "iad-03", canManage: false },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "View only" }));
    await expect(await canvas.findByText("View only.")).toBeInTheDocument();
    await expect(canvas.queryByLabelText("API key")).toBeNull();
  },
};

export const ReadOnlyNotConnected: Story = {
  args: { canManage: false },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Admins can connect")).toBeVisible();
  },
};

export const NeedsReconnect: Story = {
  args: { connection: needsReconnectFixture },
};

export const Loading: Story = { args: { connection: loadingFixture } };

export const LoadFailed: Story = { args: { connection: loadFailedFixture } };
