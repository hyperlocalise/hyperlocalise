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
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { IntlProvider } from "react-intl";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { GoSvcClientError } from "@/lib/go-svc/go-svc-client";

import { BitbucketConnectionPanel } from "./bitbucket-connection-panel";

const mocks = vi.hoisted(() => ({
  tokenLoading: false,
  getBitbucketConnection: vi.fn(),
  bitbucketAuthorizeUrl: vi.fn(),
  disconnectBitbucket: vi.fn(),
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
}));

vi.mock("sonner", () => ({
  toast: { success: mocks.toastSuccess, error: mocks.toastError },
}));

vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({ client: { devTools: mocks }, loading: mocks.tokenLoading }),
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

const connected = {
  connected: true,
  needsReconnect: false,
  connectorLeft: false,
  accountName: "Acme" as string | null,
};

function answer(overrides: Partial<typeof connected>) {
  mocks.getBitbucketConnection.mockResolvedValue({
    bitbucketConnection: { ...connected, ...overrides },
  });
}

describe("BitbucketConnectionPanel", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.tokenLoading = false;
    answer({});
  });

  it("waits for the access token before asking for the connection", () => {
    mocks.tokenLoading = true;
    renderWithProviders(<BitbucketConnectionPanel organizationSlug="acme" />);

    expect(mocks.getBitbucketConnection).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Connect" })).toBeNull();
  });

  it.each([
    ["the account", {}, "Connected for the whole workspace as Acme."],
    ["no account name", { accountName: null }, "Connected for the whole workspace."],
    [
      "a lapsed sign-in",
      { connected: false, needsReconnect: true },
      "Bitbucket needs to be connected again before project syncs can run.",
    ],
    [
      "an admin who left",
      { connected: false, needsReconnect: true, connectorLeft: true },
      "The admin who connected Bitbucket has left this workspace. Connect it again so project syncs keep running.",
    ],
  ])("describes %s", async (_name, overrides, text) => {
    answer(overrides);
    renderWithProviders(<BitbucketConnectionPanel organizationSlug="acme" />);

    expect(await screen.findByText(text)).toBeInTheDocument();
  });

  it("says the status could not be loaded", async () => {
    mocks.getBitbucketConnection.mockRejectedValue(new Error("down"));
    renderWithProviders(<BitbucketConnectionPanel organizationSlug="acme" />);

    expect(
      await screen.findByText(
        "Bitbucket's status couldn't be loaded. Refresh the page to try again.",
      ),
    ).toBeInTheDocument();
  });

  it("treats a role that cannot see the connection as not connected", async () => {
    mocks.getBitbucketConnection.mockRejectedValue(
      new GoSvcClientError({ code: "forbidden", message: "No", status: 403 }),
    );
    renderWithProviders(<BitbucketConnectionPanel organizationSlug="acme" disabled />);

    await waitFor(() => expect(mocks.getBitbucketConnection).toHaveBeenCalled());
    expect(screen.getByText("Admins can connect")).toBeInTheDocument();
    expect(screen.queryByText(/status couldn't be loaded/)).toBeNull();
  });

  it("sends the sign-in window to the address go-svc gives", async () => {
    answer({ connected: false, accountName: null });
    mocks.bitbucketAuthorizeUrl.mockResolvedValue({ url: "https://workos.test/authorize" });
    const popup = { closed: false, close: vi.fn(), location: { href: "" } };
    vi.spyOn(window, "open").mockReturnValue(popup as unknown as Window);
    renderWithProviders(<BitbucketConnectionPanel organizationSlug="acme" />);

    await userEvent.click(await screen.findByRole("button", { name: "Connect" }));

    await waitFor(() => expect(popup.location.href).toBe("https://workos.test/authorize"));
    expect(mocks.bitbucketAuthorizeUrl).toHaveBeenCalledWith("acme");
  });

  it("closes the sign-in window when no address comes back", async () => {
    answer({ connected: false, accountName: null });
    mocks.bitbucketAuthorizeUrl.mockRejectedValue(new Error("down"));
    const popup = { closed: false, close: vi.fn(), location: { href: "" } };
    vi.spyOn(window, "open").mockReturnValue(popup as unknown as Window);
    renderWithProviders(<BitbucketConnectionPanel organizationSlug="acme" />);

    await userEvent.click(await screen.findByRole("button", { name: "Connect" }));

    await waitFor(() => expect(popup.close).toHaveBeenCalled());
    expect(mocks.toastError).toHaveBeenCalledWith(
      "Bitbucket sign-in couldn't be started. Try again.",
    );
  });

  it.each([
    [
      true,
      "toastSuccess",
      "Bitbucket disconnected. Project syncs that use it stop until it is connected again.",
    ],
    [false, "toastError", "Bitbucket couldn't be disconnected. Try again."],
  ] as const)("reports a disconnect (worked: %s)", async (worked, toast, text) => {
    if (worked) {
      mocks.disconnectBitbucket.mockResolvedValue(undefined);
    } else {
      mocks.disconnectBitbucket.mockRejectedValue(new Error("down"));
    }
    renderWithProviders(<BitbucketConnectionPanel organizationSlug="acme" />);

    await userEvent.click(await screen.findByRole("button", { name: "Manage" }));
    await userEvent.click(await screen.findByRole("button", { name: "Disconnect" }));

    await waitFor(() => expect(mocks[toast]).toHaveBeenCalledWith(text));
    expect(mocks.disconnectBitbucket).toHaveBeenCalledWith("acme");
  });
});
