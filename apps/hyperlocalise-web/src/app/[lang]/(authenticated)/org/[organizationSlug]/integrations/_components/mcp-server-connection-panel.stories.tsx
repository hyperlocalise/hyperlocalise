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
import { http, HttpResponse } from "msw";
import { expect, screen, userEvent, waitFor, within } from "storybook/test";

import type {
  McpServerConnectionSummary,
  McpServerRequestErrorCode,
  McpServerTool,
} from "@/lib/mcp-server-connections/types";

import { integrationsOrganizationSlug } from "./integrations.fixture";
import { McpServerConnectionPanel } from "./mcp-server-connection-panel";

const CONNECTIONS_URL = "/api/orgs/:organizationSlug/mcp-server-connections";

const termBank: McpServerConnectionSummary = {
  id: "11111111-1111-4111-8111-111111111111",
  organizationId: "org-1",
  displayName: "Term bank",
  serverUrl: "https://terms.example.com/mcp",
  transport: "http",
  authKind: "bearer",
  enabled: true,
  allowedTools: [],
  validationStatus: "valid",
  validationMessage: null,
  lastValidatedAt: "2026-12-24T00:00:00.000Z",
  maskedTokenSuffix: "••••wxyz",
  createdAt: "2026-12-24T00:00:00.000Z",
  updatedAt: "2026-12-24T00:00:00.000Z",
};

const tools: McpServerTool[] = [
  {
    name: "terms.search",
    title: "Search terms",
    description: "Finds terms in every language of the term bank, with their status.",
  },
  {
    name: "terms.suggest",
    title: "Suggest a term",
    description: "Adds a term that a terminologist still has to approve.",
  },
  { name: "terms.delete", title: "Delete a term", description: "Removes a term for good." },
  { name: "list_languages", title: null, description: null },
];

function handlers({
  allowedTools = [],
  offered = tools,
  refusal,
}: {
  allowedTools?: string[];
  offered?: McpServerTool[];
  refusal?: McpServerRequestErrorCode;
} = {}) {
  let connection = { ...termBank, allowedTools };
  return [
    http.get(CONNECTIONS_URL, () => HttpResponse.json({ mcpServerConnections: [connection] })),
    http.get(`${CONNECTIONS_URL}/:connectionId/tools`, () =>
      refusal
        ? HttpResponse.json({ error: refusal }, { status: 502 })
        : HttpResponse.json({ mcpServerTools: offered }),
    ),
    http.patch(`${CONNECTIONS_URL}/:connectionId`, async ({ request }) => {
      connection = { ...connection, ...((await request.json()) as { allowedTools: string[] }) };
      return HttpResponse.json({ mcpServerConnection: connection });
    }),
  ];
}

const meta = {
  title: "App/Integrations/MCP server",
  component: McpServerConnectionPanel,
  args: { organizationSlug: integrationsOrganizationSlug, disabled: false, isLast: true },
  parameters: { layout: "padded" },
} satisfies Meta<typeof McpServerConnectionPanel>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Nothing is ticked on a new server. Saving a tick changes the line beside the button. */
export const ChooseTools: Story = {
  parameters: { msw: { handlers: handlers() } },
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Manage" }));
    await waitFor(() => expect(canvas.getByText(/^No tools allowed yet/)).toBeVisible());
    await userEvent.click(canvas.getByRole("button", { name: "Choose tools" }));
    const search = await canvas.findByRole("checkbox", { name: "Search terms" });
    await expect(search).not.toBeChecked();
    await expect(canvas.getByRole("button", { name: "Save tools" })).toBeDisabled();
    await userEvent.click(search);
    await userEvent.click(canvas.getByRole("button", { name: "Save tools" }));
    await waitFor(() => expect(canvas.getByText("1 tool allowed")).toBeVisible());
    await expect(await canvas.findByRole("checkbox", { name: "Search terms" })).toBeChecked();
  },
};

/** A tool that the server stopped offering is dropped with the next save. */
export const AllowedToolIsGone: Story = {
  parameters: {
    msw: { handlers: handlers({ allowedTools: ["terms.search", "terms.export"] }) },
  },
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Manage" }));
    await waitFor(() => expect(canvas.getByText("2 tools allowed")).toBeVisible());
    await userEvent.click(canvas.getByRole("button", { name: "Choose tools" }));
    await userEvent.click(await canvas.findByRole("button", { name: "Save tools" }));
    await waitFor(() => expect(canvas.getByText("1 tool allowed")).toBeVisible());
  },
};

export const NoTools: Story = {
  parameters: { msw: { handlers: handlers({ offered: [] }) } },
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Manage" }));
    await userEvent.click(await canvas.findByRole("button", { name: "Choose tools" }));
    await waitFor(() => expect(canvas.getByText("This server offers no tools.")).toBeVisible());
  },
};

export const SignInRefused: Story = {
  parameters: {
    msw: {
      handlers: handlers({
        allowedTools: ["terms.search"],
        refusal: "mcp_server_sign_in_refused",
      }),
    },
  },
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Manage" }));
    await userEvent.click(await canvas.findByRole("button", { name: "Choose tools" }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent("refused the sign-in");
    await waitFor(() => expect(canvas.getByRole("button", { name: "Try again" })).toBeVisible());
  },
};

/** Asks first, because the key must be entered again. */
export const Disconnect: Story = {
  parameters: { msw: { handlers: handlers() } },
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Manage" }));
    await userEvent.click(await canvas.findByRole("button", { name: "Disconnect Term bank" }));
    const question = await screen.findByRole("alertdialog", { name: "Disconnect Term bank?" });
    await expect(
      within(question).getByRole("button", { name: "Disconnect MCP server" }),
    ).toBeEnabled();
  },
};
