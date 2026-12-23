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
import { expect, userEvent, waitFor, screen } from "storybook/test";

import { BrazeConnectionPanel } from "./braze-connection-panel";
import { integrationsOrganizationSlug } from "./integrations.fixture";

const PIPE_URL = "*/v1/orgs/:organizationSlug/pipes/braze";
const SETTINGS_URL = `${PIPE_URL}/settings`;

function createBrazeConnectionMswHandlers(input?: {
  connected?: boolean;
  restEndpoint?: string | null;
  apiKeyLast4?: string | null;
}) {
  const connected = input?.connected ?? false;
  const restEndpoint = input?.restEndpoint ?? (connected ? "iad-03" : null);
  const pipe = {
    provider: "braze",
    connected,
    needsReauthorization: false,
    apiKeyLast4: input?.apiKeyLast4 ?? null,
  };
  const settingsAnswer = (endpoint: string | null) =>
    HttpResponse.json({
      settings: endpoint ? { restEndpoint: endpoint, apiKeyLast4: pipe.apiKeyLast4 } : null,
      pipe,
    });
  return [
    http.get(PIPE_URL, () => HttpResponse.json({ pipe })),
    http.get(SETTINGS_URL, () => settingsAnswer(restEndpoint)),
    http.put(SETTINGS_URL, async ({ request }) => {
      const body = (await request.json()) as { restEndpoint: string };
      return settingsAnswer(body.restEndpoint);
    }),
    http.delete(PIPE_URL, () => new HttpResponse(null, { status: 204 })),
  ];
}

const meta = {
  title: "App/Integrations/Braze",
  component: BrazeConnectionPanel,
  args: {
    organizationSlug: integrationsOrganizationSlug,
    disabled: false,
    isLast: true,
  },
  parameters: {
    layout: "padded",
  },
} satisfies Meta<typeof BrazeConnectionPanel>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Disconnected: Story = {
  parameters: {
    msw: {
      handlers: createBrazeConnectionMswHandlers(),
    },
  },
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Connect" }));
    await waitFor(() =>
      expect(
        canvas.getByText(
          "Paste a Braze REST API key and choose the REST cluster for that instance.",
        ),
      ).toBeVisible(),
    );
    await userEvent.click(await canvas.findByRole("button", { name: /^REST cluster/ }));
    const search = await screen.findByRole("combobox", { name: "Search or paste a REST endpoint" });
    await userEvent.type(search, "https://rest.fra-01.braze.eu/");
    await waitFor(() =>
      expect(
        screen.getByRole("option", { name: "EU-01 · https://rest.fra-01.braze.eu" }),
      ).toBeVisible(),
    );
    await expect(
      screen.queryByRole("option", { name: "US-01 · https://rest.iad-01.braze.com" }),
    ).toBeNull();
    await userEvent.click(
      await screen.findByRole("option", { name: "EU-01 · https://rest.fra-01.braze.eu" }),
    );
    await expect(await canvas.findByRole("button", { name: /^REST cluster/ })).toHaveTextContent(
      "EU-01 · https://rest.fra-01.braze.eu",
    );
  },
};

export const Connected: Story = {
  parameters: {
    msw: {
      handlers: createBrazeConnectionMswHandlers({
        connected: true,
        restEndpoint: "iad-03",
        apiKeyLast4: "wxyz",
      }),
    },
  },
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Manage" }));
    await waitFor(() => expect(canvas.getByText("Token ending in wxyz")).toBeVisible());
    await waitFor(async () => {
      await expect(await canvas.findByRole("button", { name: /^REST cluster/ })).toHaveTextContent(
        "US-03 · https://rest.iad-03.braze.com",
      );
    });
  },
};

export const NoMatchingCluster: Story = {
  parameters: {
    msw: {
      handlers: createBrazeConnectionMswHandlers(),
    },
  },
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Connect" }));
    await userEvent.click(await canvas.findByRole("button", { name: /^REST cluster/ }));
    await userEvent.type(
      await screen.findByRole("combobox", { name: "Search or paste a REST endpoint" }),
      "https://dashboard.braze.com",
    );
    await waitFor(() => expect(screen.getByText("No REST cluster matches.")).toBeVisible());
  },
};

export const ReadOnly: Story = {
  args: { disabled: true },
  parameters: {
    msw: {
      handlers: createBrazeConnectionMswHandlers({ connected: true, apiKeyLast4: "wxyz" }),
    },
  },
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "View only" }));
    await expect(await canvas.findByLabelText("API key")).toBeDisabled();
  },
};

export const MissingPermission: Story = {
  parameters: {
    msw: {
      handlers: [
        http.put(SETTINGS_URL, () =>
          HttpResponse.json(
            {
              error: "braze_permission_missing",
              message:
                "This API key is missing Braze permissions: canvas.list. Add them in Settings → APIs and Identifiers, then save again.",
            },
            { status: 400 },
          ),
        ),
        ...createBrazeConnectionMswHandlers({ connected: true, apiKeyLast4: "wxyz" }),
      ],
    },
  },
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Manage" }));
    await waitFor(async () => {
      await expect(canvas.getByRole("button", { name: /^REST cluster/ })).toHaveTextContent(
        "US-03",
      );
    });
    await userEvent.type(canvas.getByLabelText("API key"), "limited-key");
    await userEvent.click(canvas.getByRole("button", { name: "Save" }));
    await waitFor(async () => {
      await expect(canvas.getByRole("button", { name: "Save" })).toBeEnabled();
    });
    await expect(canvas.getByLabelText("API key")).toHaveValue("limited-key");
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
