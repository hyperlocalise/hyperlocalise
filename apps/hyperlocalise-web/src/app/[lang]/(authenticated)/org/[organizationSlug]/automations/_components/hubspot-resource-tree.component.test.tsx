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

import { GoSvcClientError } from "@/lib/go-svc/go-svc-request";

import { HubspotResourceTree } from "./hubspot-resource-tree";

const mocks = vi.hoisted(() => ({ load: vi.fn(), tokenLoading: false }));

vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({
    client: { marketing: { hubspotLibrary: mocks.load } },
    loading: mocks.tokenLoading,
  }),
}));

const selection = {
  email: ["email-1"],
  form: [],
  blog: ["gone"],
  "landing-page": [],
  "website-page": [],
  "message-template": [],
};

const library = {
  emails: [
    { id: "email-1", name: "Welcome" },
    { id: "email-2", name: "Goodbye" },
  ],
  forms: [{ id: "form-1", name: "Newsletter" }],
  blogPosts: [{ id: "post-1", name: "Launch" }],
  landingPages: [],
  websitePages: [],
  messageTemplates: [],
  warnings: [],
};

const emptyLibrary = {
  emails: [],
  forms: [],
  blogPosts: [],
  landingPages: [],
  websitePages: [],
  messageTemplates: [],
  warnings: [],
};

function renderTree(props: Partial<ComponentProps<typeof HubspotResourceTree>> = {}) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const onToggle = vi.fn();
  const view = render(
    <IntlProvider locale="en" messages={{}}>
      <QueryClientProvider client={queryClient}>
        <HubspotResourceTree
          organizationSlug="acme"
          enabled
          connected
          selection={selection}
          onToggle={onToggle}
          {...props}
        />
      </QueryClientProvider>
    </IntlProvider>,
  );
  return { ...view, onToggle };
}

describe("HubspotResourceTree", () => {
  beforeEach(() => {
    mocks.load.mockReset();
    mocks.tokenLoading = false;
    mocks.load.mockResolvedValue({ library });
  });

  it("lists each kind and toggles an item", async () => {
    const { onToggle } = renderTree();
    expect(await screen.findByRole("checkbox", { name: "Select Welcome" })).toBeChecked();
    expect(mocks.load).toHaveBeenCalledWith("acme", { signal: expect.any(AbortSignal) });
    expect(screen.getByText("Newsletter")).toBeInTheDocument();
    expect(screen.getByText("Launch")).toBeInTheDocument();
    // A selected post that HubSpot no longer lists stays visible.
    expect(screen.getByRole("checkbox", { name: "Select gone" })).toBeChecked();

    fireEvent.click(screen.getByRole("checkbox", { name: "Select Goodbye" }));
    expect(onToggle).toHaveBeenCalledWith("email", "email-2");

    fireEvent.click(screen.getByRole("button", { name: "Collapse Emails" }));
    expect(screen.queryByText("Goodbye")).not.toBeInTheDocument();
  });

  it("shows when there is no content", async () => {
    mocks.load.mockResolvedValue({ library: emptyLibrary });
    renderTree({ selection: { ...selection, email: [], blog: [] } });
    expect(await screen.findAllByText("None yet.")).not.toHaveLength(0);
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
  });

  it("says when the content cannot be loaded", async () => {
    mocks.load.mockRejectedValue(new Error("down"));
    renderTree();
    expect(await screen.findByText("Could not load HubSpot content.")).toBeInTheDocument();
  });

  it("asks to reconnect when HubSpot refuses the connection", async () => {
    mocks.load.mockRejectedValue(
      new GoSvcClientError({
        code: "hubspot_pipes_needs_reauthorization",
        message: "Reconnect HubSpot in Integrations, then try again.",
        status: 400,
      }),
    );
    renderTree();
    expect(
      await screen.findByText("HubSpot refused the connection. Reconnect HubSpot in Integrations."),
    ).toBeInTheDocument();
  });

  it("shows neither content nor an error while loading", async () => {
    mocks.load.mockReturnValue(new Promise(() => {}));
    const { unmount } = renderTree();
    await waitFor(() => {
      expect(mocks.load).toHaveBeenCalledTimes(1);
    });
    expect(screen.queryByText("Could not load HubSpot content.")).not.toBeInTheDocument();
    unmount();

    // The access token is not there yet.
    mocks.tokenLoading = true;
    renderTree();
    expect(screen.queryByText("Could not load HubSpot content.")).not.toBeInTheDocument();
    expect(mocks.load).toHaveBeenCalledTimes(1);
  });

  it("asks for a connection first", () => {
    renderTree({ connected: false, enabled: false });
    expect(
      screen.getByText("Connect HubSpot in Integrations before choosing content."),
    ).toBeInTheDocument();
    expect(mocks.load).not.toHaveBeenCalled();
  });

  it("cannot be changed when disabled", async () => {
    renderTree({ disabled: true });
    for (const checkbox of await screen.findAllByRole("checkbox")) {
      expect(checkbox).toHaveAttribute("aria-disabled", "true");
    }
  });
});
