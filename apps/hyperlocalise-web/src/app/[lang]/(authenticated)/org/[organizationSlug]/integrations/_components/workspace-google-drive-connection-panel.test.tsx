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
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { IntlProvider } from "react-intl";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { WorkspaceGoogleDriveConnectionPanel } from "./workspace-google-drive-connection-panel";

// Folder management has its own tests.
vi.mock("./use-account-syncs", () => ({ useAccountSyncs: () => null }));

vi.mock("./workspace-google-drive-folder-management", () => ({
  WorkspaceGoogleDriveFolderManagement: () => <div>Folders</div>,
}));

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  authorizeUrl: vi.fn(),
  disconnect: vi.fn(),
}));

vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({
    client: {
      pipes: {
        get: mocks.get,
        authorizeUrl: mocks.authorizeUrl,
        disconnect: mocks.disconnect,
      },
    },
    loading: false,
  }),
}));

function answer(overrides: { connected?: boolean; needsReauthorization?: boolean }) {
  mocks.get.mockResolvedValue({
    pipe: {
      provider: "google-drive",
      connected: false,
      needsReauthorization: false,
      apiKeyLast4: null,
      ...overrides,
    },
  });
}

function renderPanel(disabled = false) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <IntlProvider locale="en" messages={{}}>
      <QueryClientProvider client={queryClient}>
        <WorkspaceGoogleDriveConnectionPanel organizationSlug="acme" disabled={disabled} />
      </QueryClientProvider>
    </IntlProvider>,
  );
}

function stubPopup() {
  const popup = { closed: false, close: vi.fn(), moveTo: vi.fn(), location: { href: "" } };
  vi.spyOn(window, "open").mockReturnValue(popup as unknown as Window);
  return popup;
}

describe("WorkspaceGoogleDriveConnectionPanel", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    answer({});
  });

  it("says the connection could not be loaded", async () => {
    mocks.get.mockRejectedValue(new Error("down"));
    renderPanel();

    expect(
      await screen.findByText("Couldn't load Google Drive connection status."),
    ).toBeInTheDocument();
  });

  it("sends the sign-in window to the address go-svc gives", async () => {
    mocks.authorizeUrl.mockResolvedValue({ url: "https://workos.test/authorize" });
    const popup = stubPopup();
    renderPanel();

    await userEvent.click(await screen.findByRole("button", { name: "Connect" }));

    await waitFor(() => expect(popup.location.href).toBe("https://workos.test/authorize"));
    expect(mocks.authorizeUrl).toHaveBeenCalledWith("acme", "google-drive");
  });

  it("says sign-in could not be started", async () => {
    mocks.authorizeUrl.mockRejectedValue(new Error("down"));
    stubPopup();
    renderPanel();

    await userEvent.click(await screen.findByRole("button", { name: "Connect" }));

    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(
        "Couldn't start Google Drive authorization",
      ),
    );
  });

  it("asks to reconnect when the sign-in has lapsed", async () => {
    answer({ needsReauthorization: true });
    renderPanel();

    expect(
      await screen.findByText("Reconnect Google Drive to keep this integration working."),
    ).toBeInTheDocument();
  });

  it.each([
    [true, "Disconnected"],
    [false, "Couldn't disconnect Google Drive"],
  ] as const)("reports a disconnect (worked: %s)", async (worked, text) => {
    answer({ connected: true });
    if (worked) {
      mocks.disconnect.mockResolvedValue(undefined);
    } else {
      mocks.disconnect.mockRejectedValue(new Error("down"));
    }
    renderPanel();

    await userEvent.click(await screen.findByRole("button", { name: "Manage" }));
    await userEvent.click(await screen.findByRole("button", { name: "Disconnect" }));

    if (worked) {
      expect(
        await within(screen.getByTestId("integration-row")).findByText(text),
      ).toBeInTheDocument();
    } else {
      expect(await screen.findByRole("alert")).toHaveTextContent(text);
    }
    expect(mocks.disconnect).toHaveBeenCalledWith("acme", "google-drive");
  });

  it("is read-only for people who cannot manage integrations", async () => {
    answer({ connected: true });
    renderPanel(true);

    expect(await screen.findByText("Admins can connect")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Manage" })).toBeNull();
  });
});
