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
import { expect, screen, userEvent, waitFor, within } from "storybook/test";

import { FigmaConnectionPanel } from "./figma-connection-panel";
import { integrationsOrganizationSlug } from "./integrations.fixture";
import type { FigmaConnectionSummary } from "@/lib/figma/types";

const connection: FigmaConnectionSummary = {
  id: "conn_1",
  organizationId: "org_1",
  apiKeyId: "key_1",
  displayName: "Design team",
  connectionTokenPrefix: "hl_figma_abc",
  enabled: true,
  lastUsedAt: null,
  createdAt: "2026-06-01T12:00:00.000Z",
  updatedAt: "2026-06-01T12:00:00.000Z",
};

function figmaHandlers({
  connections = [],
  hasKey = true,
}: { connections?: FigmaConnectionSummary[]; hasKey?: boolean } = {}) {
  return [
    http.get("*/v1/orgs/:organizationSlug/figma-connections", () =>
      HttpResponse.json({ figmaConnections: connections }),
    ),
    http.post("*/v1/orgs/:organizationSlug/figma-connections", () =>
      HttpResponse.json(
        { figmaConnection: connection, connectionToken: "hl_figma_example" },
        { status: 201 },
      ),
    ),
    http.post("*/v1/orgs/:organizationSlug/figma-connections/:id/regenerate-token", () =>
      HttpResponse.json({ figmaConnection: connection, connectionToken: "hl_figma_example" }),
    ),
    http.get("*/v1/orgs/:organizationSlug/api-keys", () =>
      HttpResponse.json({
        apiKeys: hasKey
          ? [
              {
                id: "key_1",
                name: "Figma key",
                keyPrefix: "hl_1234",
                permissions: ["files:read", "files:write", "jobs:read", "jobs:write"],
                revokedAt: null,
              },
            ]
          : [],
      }),
    ),
  ];
}

const meta = {
  title: "App/Integrations/Figma",
  component: FigmaConnectionPanel,
  args: {
    organizationSlug: integrationsOrganizationSlug,
    disabled: false,
    isLast: true,
  },
  parameters: {
    layout: "padded",
  },
} satisfies Meta<typeof FigmaConnectionPanel>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Disconnected: Story = {
  parameters: { msw: { handlers: figmaHandlers() } },
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Connect" }));
    await waitFor(() =>
      expect(
        canvas.getByText("Choose a workspace API key with files and jobs read/write access."),
      ).toBeVisible(),
    );
  },
};

export const NoEligibleKey: Story = {
  parameters: { msw: { handlers: figmaHandlers({ hasKey: false }) } },
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Connect" }));
    await waitFor(() =>
      expect(
        canvas.getByText("Create an API key with files and jobs permissions first."),
      ).toBeVisible(),
    );
  },
};

export const Connected: Story = {
  parameters: { msw: { handlers: figmaHandlers({ connections: [connection] }) } },
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Manage" }));
    await waitFor(() => expect(canvas.getByText("Design team")).toBeVisible());
  },
};

/** On a local server people get a token, once. Closing the dialog before copying it asks first. */
export const NewToken: Story = {
  parameters: { msw: { handlers: figmaHandlers({ connections: [connection] }) } },
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Manage" }));
    await userEvent.click(await canvas.findByRole("button", { name: "Regenerate token" }));
    await waitFor(() => expect(screen.getByText("hl_figma_example")).toBeVisible());
  },
};

export const ReadOnly: Story = {
  args: { disabled: true },
  parameters: { msw: { handlers: figmaHandlers({ connections: [connection] }) } },
  play: async ({ canvas }) => {
    await waitFor(() => expect(canvas.getByText("Admins can connect")).toBeVisible());
  },
};

export const Loading: Story = {
  parameters: {
    msw: {
      handlers: [
        http.get("*/v1/orgs/:organizationSlug/figma-connections", async () => {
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
        http.get("*/v1/orgs/:organizationSlug/figma-connections", () =>
          HttpResponse.json({ error: "internal_error", message: "Down" }, { status: 500 }),
        ),
      ],
    },
  },
};

/** Asks first, because the key must be entered again. */
export const Disconnect: Story = {
  parameters: { msw: { handlers: figmaHandlers({ connections: [connection] }) } },
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Manage" }));
    await userEvent.click(await canvas.findByRole("button", { name: "Disconnect Design team" }));
    const question = await screen.findByRole("alertdialog", { name: "Disconnect Design team?" });
    await expect(within(question).getByRole("button", { name: "Disconnect Figma" })).toBeEnabled();
  },
};
