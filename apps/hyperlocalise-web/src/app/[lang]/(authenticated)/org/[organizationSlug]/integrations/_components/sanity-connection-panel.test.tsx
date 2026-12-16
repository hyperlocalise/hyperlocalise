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
import userEvent from "@testing-library/user-event";
import { IntlProvider } from "react-intl";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { GoSvcClientError } from "@/lib/go-svc/go-svc-client";
import type { PipesProviderAvailability } from "@/lib/pipes/availability";
import type { PipesConnectionStatus } from "@/lib/pipes/types";

import { sanityProjectsFixture } from "./cms.fixture";
import { SanityConnectionPanel } from "./sanity-connection-panel";

const mocks = vi.hoisted(() => ({
  status: {
    connected: false,
    needsReauthorization: false,
    apiKeyLast4: null,
  } as PipesConnectionStatus,
  availability: {
    workosConfigured: true,
    providerConfigured: true,
    providerEnabled: true,
    supportedAuthMethods: ["oauth", "api_key"],
  } as PipesProviderAvailability,
  isLoading: false,
  isError: false,
  tokenLoading: false,
  authorizeGet: vi.fn(),
  disconnectDelete: vi.fn(),
  sanityPut: vi.fn(),
  projectsGet: vi.fn(),
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
}));

vi.mock("sonner", () => ({
  toast: {
    success: (...args: unknown[]) => mocks.toastSuccess(...args),
    error: (...args: unknown[]) => mocks.toastError(...args),
  },
}));

vi.mock("./pipes-connection-panel", () => ({
  usePipesProviderAvailability: () => ({
    data: mocks.availability,
    isLoading: false,
    isSuccess: true,
    isError: false,
  }),
  usePipesStatus: () => ({
    data: mocks.status,
    isLoading: mocks.isLoading,
    isError: mocks.isError,
  }),
}));

vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({
    client: {
      pipes: {
        authorizeUrl: (...args: unknown[]) => mocks.authorizeGet(...args),
        disconnect: (...args: unknown[]) => mocks.disconnectDelete(...args),
      },
      cms: {
        saveSanityToken: (...args: unknown[]) => mocks.sanityPut(...args),
        listSanityProjects: (...args: unknown[]) => mocks.projectsGet(...args),
      },
    },
    loading: mocks.tokenLoading,
  }),
}));

function renderPanel({ disabled = false }: { disabled?: boolean } = {}) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });

  return render(
    <IntlProvider locale="en" messages={{}}>
      <QueryClientProvider client={queryClient}>
        <SanityConnectionPanel organizationSlug="acme" disabled={disabled} />
      </QueryClientProvider>
    </IntlProvider>,
  );
}

describe("SanityConnectionPanel", () => {
  beforeEach(() => {
    mocks.status = {
      connected: false,
      needsReauthorization: false,
      apiKeyLast4: null,
    };
    mocks.availability = {
      workosConfigured: true,
      providerConfigured: true,
      providerEnabled: true,
      supportedAuthMethods: ["oauth", "api_key"],
    };
    mocks.isLoading = false;
    mocks.isError = false;
    mocks.tokenLoading = false;
    mocks.authorizeGet.mockReset();
    mocks.disconnectDelete.mockReset();
    mocks.sanityPut.mockReset();
    mocks.projectsGet.mockReset();
    mocks.projectsGet.mockResolvedValue({ projects: sanityProjectsFixture });
    mocks.toastSuccess.mockReset();
    mocks.toastError.mockReset();
    window.location.href = "http://localhost/";
  });

  it("shows authentication method and OAuth connect when expanded", async () => {
    renderPanel();
    fireEvent.click(screen.getByRole("button", { name: "Connect" }));

    expect(await screen.findByLabelText("Authentication method")).toBeInTheDocument();
    expect(
      screen.getByText("Authorize Hyperlocalise to access Sanity on your behalf."),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Authorize with Sanity" })).toBeEnabled();
    expect(screen.queryByTestId("workos-pipes-widget")).not.toBeInTheDocument();
  });

  it("starts the WorkOS authorize flow from Authorize with Sanity", async () => {
    mocks.authorizeGet.mockResolvedValue({
      url: "https://api.workos.com/data-integrations/sanity/authorize-redirect",
    });

    renderPanel();
    fireEvent.click(screen.getByRole("button", { name: "Connect" }));
    fireEvent.click(await screen.findByRole("button", { name: "Authorize with Sanity" }));

    await waitFor(() => {
      expect(window.location.href).toBe(
        "https://api.workos.com/data-integrations/sanity/authorize-redirect",
      );
    });
  });

  it("shows Coming soon when Sanity is not enabled in WorkOS Pipes", async () => {
    mocks.availability = {
      workosConfigured: true,
      providerConfigured: true,
      providerEnabled: false,
      supportedAuthMethods: ["api_key"],
    };

    renderPanel();
    expect(await screen.findByRole("button", { name: "Coming soon" })).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Connect" })).not.toBeInTheDocument();
  });

  it("hides OAuth authorize when WorkOS only supports API key", async () => {
    mocks.availability = {
      workosConfigured: true,
      providerConfigured: true,
      providerEnabled: true,
      supportedAuthMethods: ["api_key"],
    };

    renderPanel();
    fireEvent.click(screen.getByRole("button", { name: "Connect" }));

    expect(await screen.findByTestId("sanity-api-token-input")).toBeInTheDocument();
    expect(screen.queryByLabelText("Authentication method")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Authorize with Sanity" })).not.toBeInTheDocument();
  });

  it("enables Save token after paste when WorkOS Pipes is disabled but a connection exists", async () => {
    mocks.status = {
      connected: true,
      needsReauthorization: true,
      apiKeyLast4: null,
    };
    mocks.availability = {
      workosConfigured: true,
      providerConfigured: true,
      providerEnabled: false,
      supportedAuthMethods: ["api_key"],
    };
    const user = userEvent.setup();

    renderPanel();
    await user.click(screen.getByRole("button", { name: "Manage" }));
    const apiTokenInput = await screen.findByTestId("sanity-api-token-input");
    await user.type(apiTokenInput, "sk-sanity-test-token");

    expect(screen.getByRole("button", { name: "Save token" })).toBeEnabled();
  });

  it("saves an API token when API token method is selected", async () => {
    mocks.sanityPut.mockResolvedValue({ sanity: { connected: true, needsReauthorization: false } });
    const user = userEvent.setup();

    renderPanel();
    await user.click(screen.getByRole("button", { name: "Connect" }));
    await user.click(await screen.findByRole("combobox", { name: "Authentication method" }));
    await user.click(await screen.findByRole("option", { name: "API token" }));

    const apiTokenInput = await screen.findByTestId("sanity-api-token-input");
    await user.type(apiTokenInput, "sk-sanity-test-token");
    await user.click(screen.getByRole("button", { name: "Save token" }));

    await waitFor(() => {
      expect(mocks.sanityPut).toHaveBeenCalledWith("acme", "sk-sanity-test-token");
    });
    expect(mocks.toastSuccess).toHaveBeenCalledWith("Sanity API token saved.");
  });

  it.each([
    [
      new GoSvcClientError({
        code: "sanity_pipes_unavailable",
        message: "Sanity isn't available right now.",
        status: 503,
      }),
      "Sanity isn't available right now.",
    ],
    [
      new GoSvcClientError({
        code: "invalid_sanity_payload",
        message: "go-svc request failed with status 400",
        status: 400,
      }),
      "Could not save the Sanity API token.",
    ],
  ])("says why a token was not saved (%#)", async (error, message) => {
    mocks.availability = { ...mocks.availability, supportedAuthMethods: ["api_key"] };
    mocks.sanityPut.mockRejectedValue(error);
    const user = userEvent.setup();

    renderPanel();
    await user.click(screen.getByRole("button", { name: "Connect" }));
    await user.type(await screen.findByTestId("sanity-api-token-input"), "bad-token");
    await user.click(screen.getByRole("button", { name: "Save token" }));

    await waitFor(() => expect(mocks.toastError).toHaveBeenCalledWith(message));
  });

  describe("when connected", () => {
    beforeEach(() => {
      mocks.status = { connected: true, needsReauthorization: false, apiKeyLast4: "wxyz" };
    });

    it("lists the projects the token can see", async () => {
      renderPanel();
      fireEvent.click(screen.getByRole("button", { name: "Manage" }));
      expect(await screen.findByText("Acme Studio")).toBeInTheDocument();
      expect(mocks.projectsGet).toHaveBeenCalledWith("acme", {
        signal: expect.any(AbortSignal),
      });
    });

    it("says when the token sees no projects", async () => {
      mocks.projectsGet.mockResolvedValue({ projects: [] });
      renderPanel();
      fireEvent.click(screen.getByRole("button", { name: "Manage" }));
      expect(await screen.findByText("No projects returned for this token.")).toBeInTheDocument();
    });

    it("waits for the session before it loads projects", async () => {
      mocks.tokenLoading = true;
      renderPanel();
      fireEvent.click(screen.getByRole("button", { name: "Manage" }));
      expect(await screen.findByText("Sanity connected with API token")).toBeInTheDocument();
      expect(mocks.projectsGet).not.toHaveBeenCalled();
    });

    it("does not claim there are no projects when they fail to load", async () => {
      mocks.projectsGet.mockRejectedValue(new Error("boom"));
      renderPanel();
      fireEvent.click(screen.getByRole("button", { name: "Manage" }));
      await waitFor(() => expect(mocks.projectsGet).toHaveBeenCalled());
      expect(screen.queryByText("No projects returned for this token.")).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Disconnect" })).toBeEnabled();
    });

    it("disconnects", async () => {
      mocks.disconnectDelete.mockResolvedValue(undefined);
      renderPanel();
      fireEvent.click(screen.getByRole("button", { name: "Manage" }));
      fireEvent.click(await screen.findByRole("button", { name: "Disconnect" }));
      await waitFor(() => expect(mocks.toastSuccess).toHaveBeenCalledWith("Sanity disconnected."));
      expect(mocks.disconnectDelete).toHaveBeenCalledWith("acme", "sanity");
    });

    it("lets members look at the connection but not change it", async () => {
      renderPanel({ disabled: true });
      fireEvent.click(screen.getByRole("button", { name: "View only" }));
      expect(await screen.findByText("Acme Studio")).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Disconnect" })).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Save token" })).not.toBeInTheDocument();
    });
  });
});
