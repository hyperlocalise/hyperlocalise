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

import { integrationsOrganizationSlug } from "./integrations.fixture";
import { CustomerIoConnectionPanel } from "./customer-io-connection-panel";

const PIPE_URL = "*/v1/orgs/:organizationSlug/pipes/customer-io";
const SETTINGS_URL = `${PIPE_URL}/settings`;

function pipeHandlers({
  connected = false,
  needsReauthorization = false,
}: { connected?: boolean; needsReauthorization?: boolean } = {}) {
  const pipe = {
    provider: "customer-io",
    connected,
    needsReauthorization,
    apiKeyLast4: connected ? "wxyz" : null,
  };
  return [
    http.get(PIPE_URL, () => HttpResponse.json({ pipe })),
    http.get(SETTINGS_URL, () =>
      HttpResponse.json({
        settings: connected ? { region: "eu", apiKeyLast4: "wxyz" } : null,
        pipe,
      }),
    ),
    http.put(SETTINGS_URL, () => HttpResponse.json({ settings: null, pipe })),
    http.delete(PIPE_URL, () => new HttpResponse(null, { status: 204 })),
  ];
}

const meta = {
  title: "App/Integrations/Customer.io",
  component: CustomerIoConnectionPanel,
  args: {
    organizationSlug: integrationsOrganizationSlug,
    disabled: false,
    isLast: true,
  },
  parameters: {
    layout: "padded",
  },
} satisfies Meta<typeof CustomerIoConnectionPanel>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Disconnected: Story = {
  parameters: { msw: { handlers: pipeHandlers() } },
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Connect" }));
    await waitFor(() =>
      expect(
        canvas.getByText(
          "Paste a Customer.io App API key and choose the region for that workspace.",
        ),
      ).toBeVisible(),
    );
    await expect(await canvas.findByRole("button", { name: "Save" })).toBeDisabled();
  },
};

export const Connected: Story = {
  parameters: { msw: { handlers: pipeHandlers({ connected: true }) } },
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Manage" }));
    await waitFor(() => expect(canvas.getByText("Token ending in wxyz")).toBeVisible());
    await waitFor(() => expect(canvas.getByRole("radio", { name: /^EU ·/ })).toBeChecked());
  },
};

export const NeedsReconnect: Story = {
  parameters: { msw: { handlers: pipeHandlers({ needsReauthorization: true }) } },
};

export const KeyRejected: Story = {
  parameters: {
    msw: {
      handlers: [
        http.put(SETTINGS_URL, () =>
          HttpResponse.json(
            {
              error: "customer_io_credentials_invalid",
              message: "Customer.io rejected this API key.",
            },
            { status: 400 },
          ),
        ),
        ...pipeHandlers(),
      ],
    },
  },
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Connect" }));
    await userEvent.type(await canvas.findByLabelText("API key"), "bad-key");
    await userEvent.click(await canvas.findByRole("radio", { name: /^US/ }));
    await userEvent.click(await canvas.findByRole("button", { name: "Save" }));
    await waitFor(async () => {
      await expect(await canvas.findByRole("button", { name: "Save" })).toBeEnabled();
    });
    await expect(await canvas.findByLabelText("API key")).toHaveValue("bad-key");
  },
};

export const ReadOnly: Story = {
  args: { disabled: true },
  parameters: { msw: { handlers: pipeHandlers({ connected: true }) } },
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "View only" }));
    await expect(await canvas.findByLabelText("API key")).toBeDisabled();
  },
};

export const ReadOnlyDisconnected: Story = {
  args: { disabled: true },
  parameters: { msw: { handlers: pipeHandlers() } },
  play: async ({ canvas }) => {
    await waitFor(() => expect(canvas.getByText("Admins can connect")).toBeVisible());
  },
};

export const Loading: Story = {
  parameters: {
    msw: {
      handlers: [
        http.get(PIPE_URL, async () => {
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
        http.get(PIPE_URL, () =>
          HttpResponse.json({ error: "pipes_unavailable", message: "Down" }, { status: 503 }),
        ),
      ],
    },
  },
};
