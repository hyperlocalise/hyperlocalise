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
import { expect, userEvent } from "storybook/test";

import { createWebflowMswHandlers } from "./cms-msw-handlers";
import { webflowConnectionFixture } from "./cms.fixture";
import { integrationsOrganizationSlug } from "./integrations.fixture";
import { WebflowConnectionPanel } from "./webflow-connection-panel";

const meta = {
  title: "App/Integrations/Webflow",
  component: WebflowConnectionPanel,
  args: { organizationSlug: integrationsOrganizationSlug, disabled: false, isLast: true },
  parameters: { layout: "padded", msw: { handlers: createWebflowMswHandlers() } },
} satisfies Meta<typeof WebflowConnectionPanel>;

export default meta;
type Story = StoryObj<typeof meta>;

export const NotConnected: Story = {
  parameters: { msw: { handlers: createWebflowMswHandlers({ connections: [] }) } },
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Connect" }));
    await userEvent.type(await canvas.findByLabelText("Site API token"), "example-token");
    await userEvent.click(canvas.getByRole("button", { name: "Test token" }));
    await expect(await canvas.findByRole("button", { name: "Save connection" })).toBeVisible();
  },
};

export const Connected: Story = {
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Manage" }));
    await expect(await canvas.findByText("Token …wxyz")).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Test token" }));
    await expect(await canvas.findByRole("checkbox", { name: /Blog posts/ })).toBeVisible();
  },
};

export const InvalidToken: Story = {
  parameters: {
    msw: {
      handlers: createWebflowMswHandlers({
        connections: [
          {
            ...webflowConnectionFixture,
            validationStatus: "invalid",
            validationMessage: "Invalid or expired Webflow site token.",
          },
        ],
      }),
    },
  },
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Connect" }));
    await expect(await canvas.findByText(/Invalid or expired/)).toBeVisible();
  },
};

export const Loading: Story = {
  parameters: { msw: { handlers: createWebflowMswHandlers({ state: "loading" }) } },
};

export const LoadFailed: Story = {
  parameters: { msw: { handlers: createWebflowMswHandlers({ state: "error" }) } },
};

export const ReadOnly: Story = {
  args: { disabled: true },
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "View only" }));
    await expect(await canvas.findByText("Token …wxyz")).toBeVisible();
  },
};
