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
import type { ComponentProps } from "react";
import { IntlProvider } from "react-intl";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { CustomerIoResourceTree } from "./customer-io-resource-tree";

const mocks = vi.hoisted(() => ({
  resources: vi.fn(),
  actions: vi.fn(),
  tokenLoading: false,
}));

vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({
    client: {
      marketing: { customerIoResources: mocks.resources, customerIoActions: mocks.actions },
    },
    loading: mocks.tokenLoading,
  }),
}));

const selection = {
  broadcast: [],
  campaign: ["7"],
  newsletter: [],
  transactional: [],
};

const actionSelection = {
  broadcast: {},
  campaign: {},
  newsletter: {},
  transactional: {},
};

const lists: Record<string, object> = {
  broadcasts: { broadcasts: [{ id: "3", name: "Launch", updatedAt: null }] },
  campaigns: { campaigns: [{ id: "7", name: "Onboarding", updatedAt: null }] },
  newsletters: { newsletters: [] },
  transactional: { transactionalMessages: [{ id: "5", name: "Receipt", updatedAt: null }] },
};

const actions = [
  { id: "96", name: "Opening", type: "email", language: "", updatedAt: null },
  { id: "97", name: "Nudge", type: "push", language: "", updatedAt: null },
  { id: "98", name: "Opening", type: "email", language: "fr", updatedAt: null },
];

function renderTree(props: Partial<ComponentProps<typeof CustomerIoResourceTree>> = {}) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const onToggle = vi.fn();
  const onToggleAction = vi.fn();
  render(
    <IntlProvider locale="en">
      <QueryClientProvider client={queryClient}>
        <CustomerIoResourceTree
          organizationSlug="acme"
          enabled
          connected
          selection={selection}
          actionSelection={actionSelection}
          onToggle={onToggle}
          onToggleAction={onToggleAction}
          {...props}
        />
      </QueryClientProvider>
    </IntlProvider>,
  );
  return { onToggle, onToggleAction };
}

function expand(name: string) {
  fireEvent.click(screen.getByRole("button", { name: `Expand ${name}` }));
}

describe("CustomerIoResourceTree", () => {
  beforeEach(() => {
    mocks.resources.mockReset();
    mocks.actions.mockReset();
    mocks.tokenLoading = false;
    mocks.resources.mockImplementation(async (_slug: string, list: string) => lists[list]);
    mocks.actions.mockResolvedValue({ actions });
  });

  it("lists every kind of message and toggles one", async () => {
    const { onToggle } = renderTree();
    expand("Broadcasts");
    fireEvent.click(await screen.findByRole("checkbox", { name: "Select Launch" }));
    expect(onToggle).toHaveBeenCalledWith("broadcast", "3");

    expand("Campaigns");
    expect(await screen.findByRole("checkbox", { name: "Select Onboarding" })).toBeChecked();
    expand("Newsletters");
    expect(await screen.findByText("None yet.")).toBeInTheDocument();
    expand("Transactional");
    expect(await screen.findByText("Receipt")).toBeInTheDocument();
    for (const list of ["broadcasts", "campaigns", "newsletters", "transactional"]) {
      expect(mocks.resources).toHaveBeenCalledWith("acme", list, {
        signal: expect.any(AbortSignal),
      });
    }
  });

  it("lists the source actions of a message", async () => {
    const { onToggleAction } = renderTree();
    expand("Campaigns");
    expect(await screen.findByText("Onboarding")).toBeInTheDocument();
    expect(mocks.actions).not.toHaveBeenCalled();

    expand("Onboarding");
    fireEvent.click(await screen.findByRole("checkbox", { name: "Select Nudge" }));
    expect(mocks.actions).toHaveBeenCalledWith(
      "acme",
      { kind: "campaign", id: "7" },
      { signal: expect.any(AbortSignal) },
    );
    expect(onToggleAction).toHaveBeenCalledWith("campaign", "7", "97", ["96", "97"]);
    expect(screen.getByText("1 translated variant hidden.")).toBeInTheDocument();
  });

  it("says when a message has no action to localise", async () => {
    mocks.actions.mockResolvedValue({ actions: [] });
    renderTree();
    expand("Campaigns");
    await screen.findByText("Onboarding");
    expand("Onboarding");
    expect(await screen.findByText(/^No localizable actions\./)).toBeInTheDocument();
  });

  it("says when the actions cannot be loaded", async () => {
    mocks.actions.mockRejectedValue(new Error("down"));
    renderTree();
    expand("Campaigns");
    await screen.findByText("Onboarding");
    expand("Onboarding");
    expect(await screen.findByText("Could not load message actions.")).toBeInTheDocument();
  });

  it("shows loading actions", async () => {
    mocks.actions.mockReturnValue(new Promise(() => {}));
    renderTree();
    expand("Campaigns");
    await screen.findByText("Onboarding");
    expand("Onboarding");
    expect(await screen.findByText("Loading actions…")).toBeInTheDocument();
  });

  it("says when a list cannot be loaded", async () => {
    mocks.resources.mockRejectedValue(new Error("down"));
    renderTree();
    expand("Newsletters");
    expect(await screen.findByText("Could not load newsletters.")).toBeInTheDocument();
  });

  it("shows neither items nor an empty list while the access token loads", async () => {
    mocks.tokenLoading = true;
    renderTree();
    expand("Newsletters");
    expect(screen.queryByText("None yet.")).not.toBeInTheDocument();
    expect(mocks.resources).not.toHaveBeenCalled();
  });

  it("cannot be changed when disabled or not connected", async () => {
    renderTree({ disabled: true });
    expand("Campaigns");
    expect(await screen.findByRole("checkbox", { name: "Select Onboarding" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
  });

  it("does not load without a connection", async () => {
    renderTree({ enabled: false, connected: false });
    expand("Campaigns");
    // The saved selection still shows, by id.
    await waitFor(() => {
      expect(screen.getByRole("checkbox", { name: "Select 7" })).toHaveAttribute(
        "aria-disabled",
        "true",
      );
    });
    expect(mocks.resources).not.toHaveBeenCalled();
  });
});
