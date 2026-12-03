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
import { expect } from "storybook/test";

import { FigmaOauthCallbackContent } from "@/app/connect/figma/oauth/callback/figma-oauth-callback-content";

import { FigmaOauthConsentContent } from "./figma-oauth-consent-content";

const acme = {
  connectionId: "conn_acme",
  displayName: "Design team",
  enabled: true,
  organizationName: "Acme",
  organizationSlug: "acme",
};

const meta = {
  title: "Connect/Figma",
  component: FigmaOauthConsentContent,
  parameters: { layout: "fullscreen" },
  args: { hasRequest: true, connections: [acme], defaultOrganizationSlug: "acme" },
} satisfies Meta<typeof FigmaOauthConsentContent>;

export default meta;
type Story = StoryObj<typeof meta>;

export const OneConnection: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Connecting through")).toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: "Allow access" })).toBeInTheDocument();
  },
};

export const SeveralConnections: Story = {
  args: {
    connections: [
      acme,
      { ...acme, connectionId: "conn_mkt", displayName: "Marketing" },
      { ...acme, connectionId: "conn_beta", organizationName: "Beta", organizationSlug: "beta" },
      { ...acme, connectionId: "conn_off", displayName: "Old", enabled: false },
    ],
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Connect through")).toBeInTheDocument();
    await expect(canvas.getByText(/1 connection is turned off/)).toBeInTheDocument();
  },
};

export const NoConnections: Story = {
  args: { connections: [] },
};

export const ConnectionsTurnedOff: Story = {
  args: { connections: [{ ...acme, enabled: false }] },
};

export const ExpiredRequest: Story = {
  args: { hasRequest: false },
};

export const CallbackPending: Story = {
  render: () => <FigmaOauthCallbackContent state={{ kind: "pending" }} />,
};

export const CallbackConnected: Story = {
  render: () => <FigmaOauthCallbackContent state={{ kind: "connected" }} />,
};

export const CallbackDenied: Story = {
  render: () => <FigmaOauthCallbackContent state={{ kind: "denied" }} />,
};

export const CallbackFailed: Story = {
  render: () => <FigmaOauthCallbackContent state={{ kind: "failed", detail: "invalid_request" }} />,
};
