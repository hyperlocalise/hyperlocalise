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

import { TooltipProvider } from "@/components/ui/tooltip";

import { WorkspaceEmailIntegrationRow } from "./workspace-email-integration-row";

const mocks = vi.hoisted(() => ({
  tokenLoading: false,
  getEmailAgent: vi.fn(),
  updateEmailAgent: vi.fn(),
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

const address = "acme-0123@inbox.hyperlocalise.com";

function renderRow(userCanManage = true) {
  return renderWithProviders(
    <TooltipProvider>
      <WorkspaceEmailIntegrationRow organizationSlug="acme" userCanManage={userCanManage} />
    </TooltipProvider>,
  );
}

describe("WorkspaceEmailIntegrationRow", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.tokenLoading = false;
    mocks.getEmailAgent.mockResolvedValue({
      emailAgent: { enabled: true, inboundEmailAddress: address },
    });
  });

  it("waits for the access token", () => {
    mocks.tokenLoading = true;
    renderRow();

    expect(mocks.getEmailAgent).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Connect" })).toBeNull();
  });

  it("shows the inbound address", async () => {
    renderRow();

    await userEvent.click(await screen.findByRole("button", { name: "Manage" }));

    expect(await screen.findByLabelText("Email agent intake address")).toHaveValue(address);
  });

  it("turns the agent on", async () => {
    mocks.getEmailAgent.mockResolvedValue({
      emailAgent: { enabled: false, inboundEmailAddress: null },
    });
    mocks.updateEmailAgent.mockResolvedValue({
      emailAgent: { enabled: true, inboundEmailAddress: address },
    });
    renderRow();
    const connect = await screen.findByRole("button", { name: "Connect" });
    mocks.getEmailAgent.mockResolvedValue({
      emailAgent: { enabled: true, inboundEmailAddress: address },
    });
    await userEvent.click(connect);

    expect(
      await within(screen.getByTestId("integration-row")).findByText("Saved"),
    ).toBeInTheDocument();
    expect(mocks.updateEmailAgent).toHaveBeenCalledWith("acme", { enabled: true });
  });

  it("turns the agent off", async () => {
    mocks.updateEmailAgent.mockResolvedValue({
      emailAgent: { enabled: false, inboundEmailAddress: null },
    });
    renderRow();

    await userEvent.click(await screen.findByRole("button", { name: "Manage" }));
    await userEvent.click(await screen.findByRole("switch", { name: "Enable email agent" }));

    expect(
      await within(screen.getByTestId("integration-row")).findByText("Saved"),
    ).toBeInTheDocument();
    expect(mocks.updateEmailAgent).toHaveBeenCalledWith("acme", { enabled: false });
  });

  it("says a change could not be saved", async () => {
    mocks.getEmailAgent.mockResolvedValue({
      emailAgent: { enabled: false, inboundEmailAddress: null },
    });
    mocks.updateEmailAgent.mockRejectedValue(new Error("down"));
    renderRow();

    await userEvent.click(await screen.findByRole("button", { name: "Connect" }));

    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent("Couldn't update the email agent"),
    );
  });

  it("is read-only for people who cannot manage integrations", async () => {
    renderRow(false);

    expect(await screen.findByText("Admins can connect")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Manage" })).toBeNull();
  });
});
