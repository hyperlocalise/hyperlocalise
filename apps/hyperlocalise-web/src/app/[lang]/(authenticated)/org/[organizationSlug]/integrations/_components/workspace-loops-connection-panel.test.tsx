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

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { IntlProvider } from "react-intl";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { GoSvcClientError } from "@/lib/go-svc/go-svc-client";
import type { PipesConnectionStatus } from "@/lib/pipes/types";

import { WorkspaceLoopsConnectionPanel } from "./workspace-loops-connection-panel";

const mocks = vi.hoisted(() => ({
  status: undefined as PipesConnectionStatus | undefined,
  statusError: false,
  tokenLoading: false,
  saveSettings: vi.fn(),
  disconnect: vi.fn(),
}));

vi.mock("./use-account-syncs", () => ({ useAccountSyncs: () => null }));

vi.mock("./pipes-connection-panel", () => ({
  usePipesStatus: () => ({
    data: mocks.status,
    isLoading: !mocks.status && !mocks.statusError,
    isError: mocks.statusError,
  }),
}));

vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({
    client: {
      pipes: { disconnect: mocks.disconnect },
      marketing: { saveSettings: mocks.saveSettings },
    },
    loading: mocks.tokenLoading,
  }),
}));

const notConnected = { connected: false, needsReauthorization: false, apiKeyLast4: null };
const connected = { connected: true, needsReauthorization: false, apiKeyLast4: "abcd" };

function renderPanel({ disabled = false }: { disabled?: boolean } = {}) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <IntlProvider locale="en">
      <QueryClientProvider client={queryClient}>
        <WorkspaceLoopsConnectionPanel organizationSlug="acme" disabled={disabled} />
      </QueryClientProvider>
    </IntlProvider>,
  );
}

describe("WorkspaceLoopsConnectionPanel", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.status = notConnected;
    mocks.statusError = false;
    mocks.tokenLoading = false;
    mocks.saveSettings.mockResolvedValue({});
  });

  it("hides the action while the status loads", () => {
    mocks.status = undefined;
    renderPanel();
    expect(screen.queryByRole("button", { name: "Connect" })).not.toBeInTheDocument();
  });

  it("says when the status cannot be loaded", () => {
    mocks.status = undefined;
    mocks.statusError = true;
    renderPanel();
    expect(screen.getByText("Couldn't load the Loops connection.")).toBeInTheDocument();
  });

  it("connects with a key", async () => {
    renderPanel();
    fireEvent.click(screen.getByRole("button", { name: "Connect" }));
    expect(
      await screen.findByText("Paste a Loops API key from Settings → API to connect."),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();

    fireEvent.change(screen.getByLabelText("API key"), { target: { value: " new-key " } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => {
      expect(mocks.saveSettings).toHaveBeenCalledWith("acme", "loops", { secret: "new-key" });
    });
    expect(
      await within(screen.getByTestId("integration-row")).findByText("Saved"),
    ).toBeInTheDocument();
  });

  it("waits for the access token before it can save", async () => {
    mocks.tokenLoading = true;
    renderPanel();
    fireEvent.click(screen.getByRole("button", { name: "Connect" }));
    fireEvent.change(await screen.findByLabelText("API key"), { target: { value: "new-key" } });
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
  });

  it.each([
    ["loops_credentials_invalid", "Loops rejected this key.", "Loops rejected this key."],
    ["network_error", "Unable to reach go-svc", "Couldn't save the Loops connection"],
  ])("explains a failed save (%s)", async (code, message, shown) => {
    mocks.saveSettings.mockRejectedValue(new GoSvcClientError({ code, message }));
    renderPanel();
    fireEvent.click(screen.getByRole("button", { name: "Connect" }));
    fireEvent.change(await screen.findByLabelText("API key"), { target: { value: "bad" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(shown);
    });
    expect(screen.getByLabelText("API key")).toHaveValue("bad");
  });

  it("disconnects", async () => {
    mocks.status = connected;
    mocks.disconnect.mockResolvedValue(undefined);
    renderPanel();
    fireEvent.click(screen.getByRole("button", { name: "Manage" }));
    fireEvent.click(await screen.findByRole("button", { name: "Disconnect" }));
    await waitFor(() => {
      expect(mocks.disconnect).toHaveBeenCalledWith("acme", "loops");
    });
    expect(
      await within(screen.getByTestId("integration-row")).findByText("Disconnected"),
    ).toBeInTheDocument();
  });

  it("explains a failed disconnect", async () => {
    mocks.status = connected;
    mocks.disconnect.mockRejectedValue(new Error("down"));
    renderPanel();
    fireEvent.click(screen.getByRole("button", { name: "Manage" }));
    fireEvent.click(await screen.findByRole("button", { name: "Disconnect" }));
    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent("Couldn't disconnect Loops");
    });
  });

  it("is read-only for members who cannot manage connections", async () => {
    const { unmount } = renderPanel({ disabled: true });
    expect(screen.getByText("Admins can connect")).toBeInTheDocument();
    unmount();

    mocks.status = connected;
    renderPanel({ disabled: true });
    fireEvent.click(screen.getByRole("button", { name: "View only" }));
    expect(await screen.findByText("View only.")).toBeVisible();
    expect(screen.queryByLabelText("API key")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Save" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Disconnect" })).not.toBeInTheDocument();
  });
});
