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
import { delay, http, HttpResponse } from "msw";
import { expect, userEvent, waitFor } from "storybook/test";

import { EmailIntegrationRow } from "./email-integration-row";
import { integrationsOrganizationSlug } from "./integrations.fixture";

const inboundEmailAddress = "acme-0123456789abcdef@inbox.hyperlocalise.com";

function emailAgentHandlers(initiallyEnabled: boolean) {
  let enabled = initiallyEnabled;
  const answer = () =>
    HttpResponse.json({
      emailAgent: { enabled, inboundEmailAddress: enabled ? inboundEmailAddress : null },
    });
  return [
    http.get("*/v1/orgs/:organizationSlug/agent-email", answer),
    http.patch("*/v1/orgs/:organizationSlug/agent-email", async ({ request }) => {
      enabled = ((await request.json()) as { enabled: boolean }).enabled;
      return answer();
    }),
  ];
}

const meta = {
  title: "App/Integrations/Email agent",
  component: EmailIntegrationRow,
  args: {
    organizationSlug: integrationsOrganizationSlug,
    userCanManage: true,
    isLast: true,
  },
  parameters: {
    layout: "padded",
  },
} satisfies Meta<typeof EmailIntegrationRow>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Disabled: Story = {
  parameters: { msw: { handlers: emailAgentHandlers(false) } },
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Connect" }));
    await waitFor(() => expect(canvas.getByDisplayValue(inboundEmailAddress)).toBeVisible());
  },
};

export const Enabled: Story = {
  parameters: { msw: { handlers: emailAgentHandlers(true) } },
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Manage" }));
    await waitFor(() => expect(canvas.getByDisplayValue(inboundEmailAddress)).toBeVisible());
    await expect(await canvas.findByRole("switch", { name: "Enable email agent" })).toBeChecked();
  },
};

export const ReadOnly: Story = {
  args: { userCanManage: false },
  parameters: { msw: { handlers: emailAgentHandlers(true) } },
  play: async ({ canvas }) => {
    await waitFor(async () => expect(await canvas.findByText("Admins can connect")).toBeVisible());
  },
};

export const Loading: Story = {
  parameters: {
    msw: {
      handlers: [
        http.get("*/v1/orgs/:organizationSlug/agent-email", async () => {
          await delay("infinite");
          return HttpResponse.json({});
        }),
      ],
    },
  },
};

export const LoadFailed: Story = {
  parameters: {
    msw: {
      handlers: [
        http.get("*/v1/orgs/:organizationSlug/agent-email", () =>
          HttpResponse.json({ error: "internal_error", message: "Down" }, { status: 500 }),
        ),
      ],
    },
  },
};
