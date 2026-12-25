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
import { expect, screen, userEvent, waitFor, within } from "storybook/test";

import { createZendeskMswHandlers } from "./cms-msw-handlers";
import { zendeskBrandConnectionFixture, zendeskConnectionFixture } from "./cms.fixture";
import { integrationsOrganizationSlug } from "./integrations.fixture";
import { ZendeskConnectionPanel } from "./zendesk-connection-panel";

const meta = {
  title: "App/Integrations/Zendesk",
  component: ZendeskConnectionPanel,
  args: { organizationSlug: integrationsOrganizationSlug, disabled: false, isLast: true },
  parameters: { layout: "padded", msw: { handlers: createZendeskMswHandlers() } },
} satisfies Meta<typeof ZendeskConnectionPanel>;

export default meta;
type Story = StoryObj<typeof meta>;

export const NotConnected: Story = {
  parameters: { msw: { handlers: createZendeskMswHandlers({ connections: [] }) } },
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Connect" }));
    await userEvent.type(await canvas.findByLabelText("Zendesk subdomain"), "acme");
    await userEvent.type(canvas.getByLabelText("OAuth client identifier"), "hyperlocalise");
    await userEvent.type(canvas.getByLabelText("OAuth client secret"), "example-secret");
    await waitFor(() =>
      expect(canvas.getByRole("button", { name: "Save connection" })).toBeEnabled(),
    );
  },
};

export const Connected: Story = {
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Manage" }));
    await waitFor(() => expect(canvas.getByText(/acme\.zendesk\.com/)).toBeVisible());
  },
};

export const SeveralBrands: Story = {
  parameters: {
    msw: {
      handlers: createZendeskMswHandlers({
        connections: [zendeskBrandConnectionFixture, zendeskConnectionFixture],
      }),
    },
  },
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Manage" }));
    await userEvent.click(await canvas.findByRole("button", { name: "Edit Acme Shop Help" }));
    await waitFor(() =>
      expect(canvas.getByLabelText("Brand subdomain (optional)")).toHaveValue("acme-shop"),
    );
  },
};

export const Loading: Story = {
  parameters: { msw: { handlers: createZendeskMswHandlers({ state: "loading" }) } },
};

export const LoadFailed: Story = {
  parameters: { msw: { handlers: createZendeskMswHandlers({ state: "error" }) } },
};

export const ReadOnly: Story = {
  args: { disabled: true },
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "View only" }));
    await waitFor(() =>
      expect(canvas.getByRole("button", { name: "Disconnect Acme Help" })).toBeDisabled(),
    );
  },
};

/** Asks first, because the key must be entered again. */
export const Disconnect: Story = {
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Manage" }));
    await userEvent.click(await canvas.findByRole("button", { name: "Disconnect Acme Help" }));
    const question = await screen.findByRole("alertdialog", { name: "Disconnect Acme Help?" });
    await expect(
      within(question).getByRole("button", { name: "Disconnect Zendesk" }),
    ).toBeEnabled();
  },
};
