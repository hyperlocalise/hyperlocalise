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
// @vitest-environment happy-dom

import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { IntlProvider } from "react-intl";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { GoSvcClientError } from "@/lib/go-svc/go-svc-client";

import { WorkspaceFigmaConnectionPanel } from "./workspace-figma-connection-panel";

const mocks = vi.hoisted(() => ({
  tokenLoading: false,
  listFigmaConnections: vi.fn(),
  createFigmaConnection: vi.fn(),
  deleteFigmaConnection: vi.fn(),
  regenerateFigmaConnectionToken: vi.fn(),
  listApiKeys: vi.fn(),
}));

vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({
    client: { devTools: mocks, apiKey: { list: mocks.listApiKeys } },
    loading: mocks.tokenLoading,
  }),
}));

function renderWithProviders(ui: ReactNode) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <IntlProvider locale="en" messages={{}}>
      <QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>
    </IntlProvider>,
  );
}

const connection = {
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

async function openPanel(button: "Connect" | "Manage") {
  renderWithProviders(<WorkspaceFigmaConnectionPanel organizationSlug="acme" />);
  await userEvent.click(await screen.findByRole("button", { name: button }));
}

async function chooseKeyAndSave() {
  await userEvent.click(await screen.findByRole("combobox"));
  await userEvent.click(await screen.findByRole("option", { name: "Figma key" }));
  await userEvent.click(screen.getByRole("button", { name: "Save" }));
}

describe("WorkspaceFigmaConnectionPanel", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.tokenLoading = false;
    mocks.listFigmaConnections.mockResolvedValue({ figmaConnections: [] });
    mocks.listApiKeys.mockResolvedValue({
      apiKeys: [
        {
          id: "key_1",
          name: "Figma key",
          revokedAt: null,
          permissions: ["files:read", "files:write", "jobs:read", "jobs:write"],
        },
        { id: "key_2", name: "Read-only key", revokedAt: null, permissions: ["files:read"] },
      ],
    });
  });

  it("waits for the access token", () => {
    mocks.tokenLoading = true;
    renderWithProviders(<WorkspaceFigmaConnectionPanel organizationSlug="acme" />);

    expect(mocks.listFigmaConnections).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Connect" })).toBeNull();
  });

  it("says when connections do not load", async () => {
    mocks.listFigmaConnections.mockRejectedValue(new Error("down"));
    renderWithProviders(<WorkspaceFigmaConnectionPanel organizationSlug="acme" />);
    expect(await screen.findByText("Couldn't load Figma connections.")).toBeInTheDocument();
  });

  it("asks for a key before saving", async () => {
    await openPanel("Connect");
    await userEvent.click(await screen.findByRole("button", { name: "Save" }));

    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("Choose an API key."));
    expect(mocks.createFigmaConnection).not.toHaveBeenCalled();
  });

  it("creates a connection with a key that has the needed permissions", async () => {
    mocks.createFigmaConnection.mockResolvedValue({
      figmaConnection: connection,
      connectionToken: "hl_figma_secret",
    });
    await openPanel("Connect");
    mocks.listFigmaConnections.mockResolvedValue({ figmaConnections: [connection] });
    await chooseKeyAndSave();

    await waitFor(() =>
      expect(mocks.createFigmaConnection).toHaveBeenCalledWith("acme", {
        displayName: "Figma",
        apiKeyId: "key_1",
        enabled: true,
      }),
    );
    expect(
      await within(screen.getByRole("dialog", { name: "Figma" })).findByText("Added"),
    ).toBeInTheDocument();
  });

  it("shows the reason a connection was refused", async () => {
    mocks.createFigmaConnection.mockRejectedValue(
      new GoSvcClientError({
        code: "figma_api_key_not_found",
        message: "API key was not found for this workspace.",
        status: 404,
      }),
    );
    await openPanel("Connect");
    await chooseKeyAndSave();

    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(
        "API key was not found for this workspace.",
      ),
    );
  });

  it("deletes a connection", async () => {
    mocks.listFigmaConnections.mockResolvedValue({ figmaConnections: [connection] });
    mocks.deleteFigmaConnection.mockResolvedValue(undefined);
    await openPanel("Manage");

    expect(await screen.findByText("Design team")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Disconnect Design team" }));
    expect(mocks.deleteFigmaConnection).not.toHaveBeenCalled();
    await userEvent.click(
      within(screen.getByRole("alertdialog", { name: "Disconnect Design team?" })).getByRole(
        "button",
        { name: "Disconnect Figma" },
      ),
    );

    expect(
      await within(screen.getByTestId("integration-row")).findByText("Disconnected"),
    ).toBeInTheDocument();
    expect(mocks.deleteFigmaConnection).toHaveBeenCalledWith("acme", "conn_1");
  });

  it("reveals a new token once on a local server", async () => {
    vi.spyOn(window.location, "hostname", "get").mockReturnValue("localhost");
    mocks.listFigmaConnections.mockResolvedValue({ figmaConnections: [connection] });
    mocks.regenerateFigmaConnectionToken.mockResolvedValue({
      figmaConnection: connection,
      connectionToken: "hl_figma_new",
    });
    await openPanel("Manage");
    await userEvent.click(await screen.findByRole("button", { name: "Regenerate token" }));

    expect(await screen.findByText("Figma connection token created")).toBeInTheDocument();
    expect(mocks.regenerateFigmaConnectionToken).toHaveBeenCalledWith("acme", "conn_1");
  });
});
