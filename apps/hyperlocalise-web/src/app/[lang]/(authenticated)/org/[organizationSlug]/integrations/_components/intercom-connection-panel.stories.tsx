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
import { expect, userEvent, waitFor } from "storybook/test";

import { createCmsPipeMswHandlers, createIntercomMswHandlers } from "./cms-msw-handlers";
import { integrationsOrganizationSlug } from "./integrations.fixture";
import { IntercomConnectionPanel } from "./intercom-connection-panel";

const connected = { connected: true };

const meta = {
  title: "App/Integrations/Intercom",
  component: IntercomConnectionPanel,
  args: { organizationSlug: integrationsOrganizationSlug, disabled: false, isLast: true },
  parameters: {
    layout: "padded",
    msw: {
      handlers: [
        ...createCmsPipeMswHandlers({ status: connected }),
        ...createIntercomMswHandlers(),
      ],
    },
  },
} satisfies Meta<typeof IntercomConnectionPanel>;

export default meta;
type Story = StoryObj<typeof meta>;

export const NotConnected: Story = {
  parameters: { msw: { handlers: createCmsPipeMswHandlers() } },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("button", { name: "Connect" })).toBeEnabled();
  },
};

export const Connected: Story = {
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Manage" }));
    await waitFor(() => expect(canvas.getByText("Customer Support")).toBeVisible());
  },
};

export const ConnectedEmpty: Story = {
  parameters: {
    msw: {
      handlers: [
        ...createCmsPipeMswHandlers({ status: connected }),
        ...createIntercomMswHandlers({ state: "empty" }),
      ],
    },
  },
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Manage" }));
    await waitFor(() =>
      expect(canvas.getByText("No Help Centers were found on this workspace.")).toBeVisible(),
    );
  },
};

export const DetailsLoading: Story = {
  parameters: {
    msw: {
      handlers: [
        ...createCmsPipeMswHandlers({ status: connected }),
        ...createIntercomMswHandlers({ state: "loading" }),
      ],
    },
  },
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Manage" }));
  },
};

export const DetailsFailed: Story = {
  parameters: {
    msw: {
      handlers: [
        ...createCmsPipeMswHandlers({ status: connected }),
        ...createIntercomMswHandlers({ state: "error" }),
      ],
    },
  },
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Manage" }));
    await expect(await canvas.findByRole("button", { name: "Disconnect" })).toBeEnabled();
  },
};

export const NeedsReauthorization: Story = {
  parameters: {
    msw: {
      handlers: createCmsPipeMswHandlers({ status: { ...connected, needsReauthorization: true } }),
    },
  },
};

export const Loading: Story = {
  parameters: { msw: { handlers: createCmsPipeMswHandlers({ state: "loading" }) } },
};

export const LoadFailed: Story = {
  parameters: { msw: { handlers: createCmsPipeMswHandlers({ state: "error" }) } },
};

export const ReadOnly: Story = {
  args: { disabled: true },
  play: async ({ canvas }) => {
    await waitFor(() => expect(canvas.getByText("Admins can connect")).toBeVisible());
  },
};
