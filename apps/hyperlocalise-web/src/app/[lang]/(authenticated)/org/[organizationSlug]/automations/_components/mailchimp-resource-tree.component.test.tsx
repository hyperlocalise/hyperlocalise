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

import { MailchimpResourceTree } from "./mailchimp-resource-tree";

const mocks = vi.hoisted(() => ({ load: vi.fn(), tokenLoading: false }));

vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({
    client: { marketing: { mailchimpLibrary: mocks.load } },
    loading: mocks.tokenLoading,
  }),
}));

const selection = { campaign: ["campaign-1"], template: [] };

const library = {
  campaigns: [
    { id: "campaign-1", name: "Welcome" },
    { id: "campaign-2", name: "Goodbye" },
  ],
  templates: [{ id: "11", name: "Promo" }],
  unsupportedTemplates: [
    {
      id: "14",
      name: "Care guide",
      reason: "drag-and-drop (import campaigns or HTML templates instead)",
    },
  ],
  warnings: ["Care guide is drag-and-drop — import the campaign instead."],
};

const emptyLibrary = {
  campaigns: [],
  templates: [],
  unsupportedTemplates: [],
  warnings: [],
};

function renderTree(props: Partial<ComponentProps<typeof MailchimpResourceTree>> = {}) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const onToggle = vi.fn();
  const view = render(
    <IntlProvider locale="en" messages={{}}>
      <QueryClientProvider client={queryClient}>
        <MailchimpResourceTree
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

describe("MailchimpResourceTree", () => {
  beforeEach(() => {
    mocks.load.mockReset();
    mocks.tokenLoading = false;
    mocks.load.mockResolvedValue({ library });
  });

  it("lists campaigns and templates and toggles an item", async () => {
    const { onToggle } = renderTree();
    expect(await screen.findByRole("checkbox", { name: "Welcome" })).toBeChecked();
    expect(mocks.load).toHaveBeenCalledWith("acme", { signal: expect.any(AbortSignal) });
    expect(screen.getByRole("checkbox", { name: "Care guide" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    expect(
      screen.getByText("Care guide is drag-and-drop — import the campaign instead."),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("checkbox", { name: "Promo" }));
    expect(onToggle).toHaveBeenCalledWith("template", "11");
  });

  it("drops selected templates that cannot be imported", async () => {
    const onPruneSelection = vi.fn();
    renderTree({ selection: { campaign: [], template: ["11", "14"] }, onPruneSelection });
    await waitFor(() => {
      expect(onPruneSelection).toHaveBeenCalledWith("template", ["14"]);
    });
  });

  it("shows when there is no content", async () => {
    mocks.load.mockResolvedValue({ library: emptyLibrary });
    renderTree({ selection: { campaign: [], template: [] } });
    expect(await screen.findAllByText(/^No importable/)).not.toHaveLength(0);
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
  });

  it("says when the content cannot be loaded", async () => {
    mocks.load.mockRejectedValue(new Error("down"));
    renderTree();
    expect(await screen.findByText("Could not load Mailchimp content.")).toBeInTheDocument();
  });

  it("shows neither content nor an error while loading", async () => {
    mocks.load.mockReturnValue(new Promise(() => {}));
    const { unmount } = renderTree();
    await waitFor(() => {
      expect(mocks.load).toHaveBeenCalledTimes(1);
    });
    expect(screen.queryByText("Could not load Mailchimp content.")).not.toBeInTheDocument();
    unmount();

    // The access token is not there yet.
    mocks.tokenLoading = true;
    renderTree();
    expect(screen.queryByText("Could not load Mailchimp content.")).not.toBeInTheDocument();
    expect(mocks.load).toHaveBeenCalledTimes(1);
  });

  it("asks for a connection first", () => {
    renderTree({ connected: false, enabled: false });
    expect(
      screen.getByText("Connect Mailchimp in Integrations before choosing content."),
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
