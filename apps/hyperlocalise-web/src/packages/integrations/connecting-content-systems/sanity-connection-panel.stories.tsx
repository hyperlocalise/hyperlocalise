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

import { SanityConnectionPanel } from "./sanity-connection-panel";

const meta = {
  title: "Packages/Integrations/Connecting content systems/Sanity",
  component: SanityConnectionPanel,
  args: {
    ...connectionActionsFixture,
    service: serviceFixture("Sanity", "Documents and datasets"),
    connection: connectedFixture,
    methods: { canConnect: true, canSignIn: true, canUseToken: true },
    projects: {
      isPending: false,
      data: [
        { id: "abc123", displayName: "Acme Studio" },
        { id: "def456", displayName: "Acme Docs" },
      ],
    },
    isReady: true,
    automationsLink: <a href="#automations" />,
    onConnect: fn(async () => {}),
    onSaveToken: fn(async () => {}),
  },
  render: (args) => (
    <ExpandableStory>{(state) => <SanityConnectionPanel {...args} {...state} />}</ExpandableStory>
  ),
  parameters: { layout: "padded" },
} satisfies Meta<typeof SanityConnectionPanel>;

export default meta;
type Story = StoryObj<typeof meta>;

export const NotConnected: Story = {
  args: { connection: notConnectedFixture },
  play: async ({ args, canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Connect" }));
    await userEvent.click(await canvas.findByRole("button", { name: "Authorize with Sanity" }));
    await expect(args.onConnect).toHaveBeenCalled();
  },
};

export const WithToken: Story = {
  args: {
    connection: notConnectedFixture,
    methods: { canConnect: true, canSignIn: false, canUseToken: true },
  },
  play: async ({ args, canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Connect" }));
    await userEvent.type(await canvas.findByLabelText("API token"), " token ");
    await userEvent.click(canvas.getByRole("button", { name: "Save token" }));
    await expect(args.onSaveToken).toHaveBeenCalledWith("token");
  },
};

export const Connected: Story = {
  play: async ({ args, canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Manage" }));
    await waitFor(() => expect(canvas.getByText("Acme Studio")).toBeVisible());
    await userEvent.click(canvas.getByRole("button", { name: "Disconnect" }));
    await expect(args.onDisconnect).toHaveBeenCalled();
  },
};

export const ConnectedBySigningIn: Story = {
  args: { connection: { ...connectedFixture, apiKeyLast4: null } },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Manage" }));
    await waitFor(() => expect(canvas.getByText("Sanity authorized with OAuth")).toBeVisible());
  },
};

export const NoProjects: Story = {
  args: { projects: { isPending: false, data: [] } },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Manage" }));
    await waitFor(() =>
      expect(canvas.getByText("No projects returned for this token.")).toBeVisible(),
    );
  },
};

export const ProjectsLoading: Story = {
  args: { projects: { isPending: true } },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Manage" }));
  },
};

export const NeedsReconnect: Story = { args: { connection: needsReconnectFixture } };

export const ComingSoon: Story = {
  args: {
    connection: notConnectedFixture,
    methods: { canConnect: false, canSignIn: true, canUseToken: true },
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("button", { name: "Coming soon" })).toBeDisabled();
  },
};

export const ReadOnly: Story = {
  args: { canManage: false },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "View only" }));
    await waitFor(() => expect(canvas.getByText("Acme Studio")).toBeVisible());
  },
};

export const Loading: Story = { args: { connection: loadingFixture } };

export const LoadFailed: Story = { args: { connection: loadFailedFixture } };
