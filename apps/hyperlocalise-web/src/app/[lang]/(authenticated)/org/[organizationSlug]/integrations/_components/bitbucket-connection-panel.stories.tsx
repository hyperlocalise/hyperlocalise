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

import { BitbucketConnectionPanel } from "./bitbucket-connection-panel";
import { integrationsOrganizationSlug } from "./integrations.fixture";
import type { BitbucketConnection } from "@/lib/go-svc/go-svc-dev-tools-api";

function bitbucketHandlers(connection: Partial<BitbucketConnection>) {
  return [
    http.get("*/v1/orgs/:organizationSlug/bitbucket/connection", () =>
      HttpResponse.json({
        bitbucketConnection: {
          connected: false,
          needsReconnect: false,
          connectorLeft: false,
          accountName: null,
          ...connection,
        },
      }),
    ),
    http.delete(
      "*/v1/orgs/:organizationSlug/bitbucket/connection",
      () => new HttpResponse(null, { status: 204 }),
    ),
  ];
}

const meta = {
  title: "App/Integrations/Bitbucket",
  component: BitbucketConnectionPanel,
  args: {
    organizationSlug: integrationsOrganizationSlug,
    disabled: false,
    isLast: true,
  },
  parameters: {
    layout: "padded",
  },
} satisfies Meta<typeof BitbucketConnectionPanel>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Disconnected: Story = {
  parameters: { msw: { handlers: bitbucketHandlers({}) } },
  play: async ({ canvas }) => {
    await waitFor(() => expect(canvas.getByRole("button", { name: "Connect" })).toBeVisible());
  },
};

export const Connected: Story = {
  parameters: { msw: { handlers: bitbucketHandlers({ connected: true, accountName: "Acme" }) } },
  play: async ({ canvas }) => {
    await waitFor(() =>
      expect(canvas.getByText("Connected for the whole workspace as Acme.")).toBeVisible(),
    );
    await userEvent.click(await canvas.findByRole("button", { name: "Manage" }));
    await waitFor(() => expect(canvas.getByRole("button", { name: "Disconnect" })).toBeVisible());
  },
};

export const NeedsReconnect: Story = {
  parameters: { msw: { handlers: bitbucketHandlers({ needsReconnect: true }) } },
  play: async ({ canvas }) => {
    await waitFor(() =>
      expect(
        canvas.getByText("Bitbucket needs to be connected again before project syncs can run."),
      ).toBeVisible(),
    );
  },
};

export const ConnectorLeft: Story = {
  parameters: {
    msw: { handlers: bitbucketHandlers({ needsReconnect: true, connectorLeft: true }) },
  },
  play: async ({ canvas }) => {
    await waitFor(() =>
      expect(
        canvas.getByText(
          "The admin who connected Bitbucket has left this workspace. Connect it again so project syncs keep running.",
        ),
      ).toBeVisible(),
    );
  },
};

export const ReadOnly: Story = {
  args: { disabled: true },
  parameters: { msw: { handlers: bitbucketHandlers({ connected: true }) } },
  play: async ({ canvas }) => {
    await waitFor(() => expect(canvas.getByText("Admins can connect")).toBeVisible());
  },
};

export const Loading: Story = {
  parameters: {
    msw: {
      handlers: [
        http.get("*/v1/orgs/:organizationSlug/bitbucket/connection", async () => {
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
        http.get("*/v1/orgs/:organizationSlug/bitbucket/connection", () =>
          HttpResponse.json({ error: "internal_error", message: "Down" }, { status: 500 }),
        ),
      ],
    },
  },
};
