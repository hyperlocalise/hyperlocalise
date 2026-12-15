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
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { IntlProvider } from "react-intl";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { GoSvcClientError } from "@/lib/go-svc/go-svc-client";
import type { PipesConnectionStatus } from "@/lib/pipes/types";

import { CustomerIoConnectionPanel } from "./customer-io-connection-panel";

const mocks = vi.hoisted(() => ({
  status: undefined as PipesConnectionStatus | undefined,
  statusError: false,
  tokenLoading: false,
  settings: vi.fn(),
  saveSettings: vi.fn(),
  disconnect: vi.fn(),
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
}));

vi.mock("sonner", () => ({
  toast: { success: mocks.toastSuccess, error: mocks.toastError },
}));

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
      marketing: { settings: mocks.settings, saveSettings: mocks.saveSettings },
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
        <CustomerIoConnectionPanel organizationSlug="acme" disabled={disabled} />
      </QueryClientProvider>
    </IntlProvider>,
  );
}

describe("CustomerIoConnectionPanel", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.status = notConnected;
    mocks.statusError = false;
    mocks.tokenLoading = false;
    mocks.settings.mockResolvedValue({
      settings: { region: "eu", apiKeyLast4: "abcd" },
      pipe: { provider: "customer-io", ...connected },
    });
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
    expect(
      screen.getByText("Unable to load the Customer.io connection right now."),
    ).toBeInTheDocument();
  });

  it("connects with a key and region", async () => {
    renderPanel();
    fireEvent.click(screen.getByRole("button", { name: "Connect" }));
    expect(
      await screen.findByText(
        "Paste a Customer.io App API key and choose the region for that workspace.",
      ),
    ).toBeInTheDocument();
    expect(mocks.settings).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("API key"), { target: { value: " new-key " } });
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: /^US/ }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => {
      expect(mocks.saveSettings).toHaveBeenCalledWith("acme", "customer-io", {
        region: "us",
        secret: "new-key",
      });
    });
    await waitFor(() => {
      expect(mocks.toastSuccess).toHaveBeenCalledWith("Customer.io connection saved.");
    });
  });

  it("changes the region without a new key", async () => {
    mocks.status = connected;
    renderPanel();
    fireEvent.click(screen.getByRole("button", { name: "Manage" }));
    expect(await screen.findByText("Token ending in abcd")).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByText(/^EU ·/)).toHaveAttribute("aria-pressed", "true");
    });
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: /^US/ }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => {
      expect(mocks.saveSettings).toHaveBeenCalledWith("acme", "customer-io", { region: "us" });
    });
  });

  it("leaves the region empty when settings fail to load", async () => {
    mocks.status = connected;
    mocks.settings.mockRejectedValue(new Error("down"));
    renderPanel();
    fireEvent.click(screen.getByRole("button", { name: "Manage" }));
    await waitFor(() => {
      expect(mocks.settings).toHaveBeenCalledTimes(1);
    });
    expect(screen.getByText(/^EU ·/)).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
  });

  it("waits for the access token before reading settings", () => {
    mocks.status = connected;
    mocks.tokenLoading = true;
    renderPanel();
    fireEvent.click(screen.getByRole("button", { name: "Manage" }));
    expect(mocks.settings).not.toHaveBeenCalled();
  });

  it.each([
    [
      "customer_io_credentials_invalid",
      "Customer.io rejected this key.",
      "Customer.io rejected this key.",
    ],
    ["network_error", "Unable to reach go-svc", "Failed to save the Customer.io connection."],
  ])("explains a failed save (%s)", async (code, message, shown) => {
    mocks.saveSettings.mockRejectedValue(new GoSvcClientError({ code, message }));
    renderPanel();
    fireEvent.click(screen.getByRole("button", { name: "Connect" }));
    fireEvent.change(await screen.findByLabelText("API key"), { target: { value: "bad" } });
    fireEvent.click(screen.getByRole("button", { name: /^US/ }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => {
      expect(mocks.toastError).toHaveBeenCalledWith(shown);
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
      expect(mocks.disconnect).toHaveBeenCalledWith("acme", "customer-io");
    });
    await waitFor(() => {
      expect(mocks.toastSuccess).toHaveBeenCalledWith("Customer.io disconnected.");
    });
  });

  it("explains a failed disconnect", async () => {
    mocks.status = connected;
    mocks.disconnect.mockRejectedValue(new Error("down"));
    renderPanel();
    fireEvent.click(screen.getByRole("button", { name: "Manage" }));
    fireEvent.click(await screen.findByRole("button", { name: "Disconnect" }));
    await waitFor(() => {
      expect(mocks.toastError).toHaveBeenCalledWith("Failed to disconnect Customer.io.");
    });
  });

  it("is read-only for members who cannot manage connections", async () => {
    const { unmount } = renderPanel({ disabled: true });
    expect(screen.getByText("Admins can connect")).toBeInTheDocument();
    unmount();

    mocks.status = connected;
    renderPanel({ disabled: true });
    fireEvent.click(screen.getByRole("button", { name: "View only" }));
    expect(await screen.findByLabelText("API key")).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Save" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Disconnect" })).not.toBeInTheDocument();
  });
});
