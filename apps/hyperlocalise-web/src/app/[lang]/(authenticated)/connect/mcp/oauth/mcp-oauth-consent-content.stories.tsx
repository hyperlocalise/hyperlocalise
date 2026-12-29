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

import { McpOauthConsentContent } from "./mcp-oauth-consent-content";

const request = {
  clientName: "Claude",
  returnHost: "claude.ai",
  allowAction: "/mcp/consent",
  denyAction: "/mcp/deny",
};
const acme = { organizationId: "org_acme", organizationName: "Acme" };
const beta = { organizationId: "org_beta", organizationName: "Beta" };

const meta = {
  title: "Connect/MCP",
  component: McpOauthConsentContent,
  parameters: { layout: "fullscreen" },
  args: { request, workspaces: [acme, beta], defaultOrganizationId: "org_beta" },
} satisfies Meta<typeof McpOauthConsentContent>;

export default meta;
type Story = StoryObj<typeof meta>;

export const SeveralWorkspaces: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("combobox", { name: /Workspace/ })).toHaveTextContent("Beta");
  },
};

export const OneWorkspace: Story = {
  args: { workspaces: [acme], defaultOrganizationId: "org_acme" },
};

export const LongNames: Story = {
  args: {
    request: {
      ...request,
      clientName: "InternalLocalizationAutomationPlatformForMarketing",
      returnHost: "internal-localization-automation-platform.eu-central-1.example.com",
    },
    workspaces: [
      acme,
      { ...beta, organizationName: "Beta International Holdings, Asia Pacific and Middle East" },
    ],
  },
};

export const UnnamedApp: Story = {
  args: { request: { ...request, clientName: null, returnHost: "localhost:8787" } },
};

export const NoWorkspaces: Story = {
  args: { workspaces: [] },
};

export const ExpiredRequest: Story = {
  args: { request: null, workspaces: [] },
};
