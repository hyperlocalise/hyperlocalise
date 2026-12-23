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

import { createCmsPipeMswHandlers, createSanityMswHandlers } from "./cms-msw-handlers";
import { integrationsOrganizationSlug } from "./integrations.fixture";
import { SanityConnectionPanel } from "./sanity-connection-panel";

const connected = { connected: true, apiKeyLast4: "wxyz" };

const meta = {
  title: "App/Integrations/Sanity",
  component: SanityConnectionPanel,
  args: { organizationSlug: integrationsOrganizationSlug, disabled: false, isLast: true },
  parameters: {
    layout: "padded",
    msw: {
      handlers: [...createCmsPipeMswHandlers({ status: connected }), ...createSanityMswHandlers()],
    },
  },
} satisfies Meta<typeof SanityConnectionPanel>;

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
    await waitFor(() => expect(canvas.getByText("Acme Studio")).toBeVisible());
  },
};

export const ConnectedEmpty: Story = {
  parameters: {
    msw: {
      handlers: [
        ...createCmsPipeMswHandlers({ status: connected }),
        ...createSanityMswHandlers({ state: "empty" }),
      ],
    },
  },
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Manage" }));
    await waitFor(() =>
      expect(canvas.getByText("No projects returned for this token.")).toBeVisible(),
    );
  },
};

export const DetailsLoading: Story = {
  parameters: {
    msw: {
      handlers: [
        ...createCmsPipeMswHandlers({ status: connected }),
        ...createSanityMswHandlers({ state: "loading" }),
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
        ...createSanityMswHandlers({ state: "error" }),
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

export const ComingSoon: Story = {
  parameters: {
    msw: {
      handlers: createCmsPipeMswHandlers({ availability: { providerEnabled: false } }),
    },
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("button", { name: "Coming soon" })).toBeDisabled();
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
    await userEvent.click(await canvas.findByRole("button", { name: "View only" }));
    await waitFor(() => expect(canvas.getByText("Acme Studio")).toBeVisible());
  },
};
