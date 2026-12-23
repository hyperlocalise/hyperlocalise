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

import { MailchimpConnectionPanel } from "./mailchimp-connection-panel";
import { integrationsOrganizationSlug } from "./integrations.fixture";

const pipePath = "*/v1/orgs/:organizationSlug/pipes/mailchimp";

function pipeHandlers(status: { connected?: boolean; needsReauthorization?: boolean } = {}) {
  return [
    http.get(pipePath, () =>
      HttpResponse.json({
        pipe: {
          provider: "mailchimp",
          connected: false,
          needsReauthorization: false,
          apiKeyLast4: null,
          ...status,
        },
      }),
    ),
    http.delete(pipePath, () => new HttpResponse(null, { status: 204 })),
  ];
}

const meta = {
  title: "App/Integrations/Mailchimp",
  component: MailchimpConnectionPanel,
  args: { organizationSlug: integrationsOrganizationSlug, disabled: false, isLast: true },
  parameters: { layout: "padded" },
} satisfies Meta<typeof MailchimpConnectionPanel>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Disconnected: Story = {
  parameters: { msw: { handlers: pipeHandlers() } },
  play: async ({ canvas }) => {
    await waitFor(() => expect(canvas.getByRole("button", { name: "Connect" })).toBeVisible());
  },
};

export const Connected: Story = {
  parameters: { msw: { handlers: pipeHandlers({ connected: true }) } },
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Manage" }));
    await waitFor(() => expect(canvas.getByRole("button", { name: "Disconnect" })).toBeVisible());
  },
};

export const NeedsReauthorization: Story = {
  parameters: { msw: { handlers: pipeHandlers({ needsReauthorization: true }) } },
};

export const ReadOnly: Story = {
  args: { disabled: true },
  parameters: { msw: { handlers: pipeHandlers({ connected: true }) } },
  play: async ({ canvas }) => {
    await waitFor(() => expect(canvas.getByText("Admins can connect")).toBeVisible());
  },
};

export const Loading: Story = {
  parameters: {
    msw: {
      handlers: [
        http.get(pipePath, async () => {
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
        http.get(pipePath, () =>
          HttpResponse.json({ error: "pipes_unavailable", message: "Down" }, { status: 503 }),
        ),
      ],
    },
  },
};
