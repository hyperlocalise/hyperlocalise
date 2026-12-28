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

import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { IntlProvider } from "react-intl";

import { AppShellFooter } from "@/components/app-shell/app-shell-footer";
import { AppShellStoreProvider } from "@/components/app-shell/store/app-shell-store-context";
import { planUsagePrimaryFeatureId } from "@/lib/billing/plan-usage";

const autumnMocks = vi.hoisted(() => ({
  useCustomer: vi.fn(),
  useListPlans: vi.fn(),
}));

vi.mock("autumn-js/react", () => autumnMocks);

vi.mock("next/navigation", () => ({
  usePathname: () => "/org/acme/dashboard",
}));

afterEach(() => {
  autumnMocks.useCustomer.mockReset();
  autumnMocks.useListPlans.mockReset();
});

function renderFooter(
  props: {
    organizationSlug?: string;
    showPlan?: boolean;
    withChat?: boolean;
    isContentEditor?: boolean;
  } = {},
) {
  const {
    organizationSlug = "acme",
    showPlan = true,
    withChat = false,
    isContentEditor = false,
  } = props;

  return render(
    <QueryClientProvider client={new QueryClient()}>
      <IntlProvider locale="en" messages={{}}>
        <AppShellStoreProvider defaultNavigationGroups={[]}>
          <AppShellFooter
            organizationSlug={organizationSlug}
            showPlan={showPlan}
            isContentEditor={isContentEditor}
            currentUser={
              withChat
                ? {
                    avatarUrl: null,
                    email: "user@example.com",
                    name: "Test User",
                  }
                : undefined
            }
          />
        </AppShellStoreProvider>
      </IntlProvider>
    </QueryClientProvider>,
  );
}

describe("AppShellFooter", () => {
  it("opens the AI credit quick view from the fixed footer control", async () => {
    const user = userEvent.setup();
    autumnMocks.useCustomer.mockReturnValue({
      data: {
        subscriptions: [
          {
            planId: "growth",
            status: "active",
            plan: { name: "Growth" },
          },
        ],
        balances: {
          [planUsagePrimaryFeatureId]: {
            usage: 25,
            granted: 100,
            remaining: 75,
          },
        },
      },
      isLoading: false,
      error: null,
    });
    autumnMocks.useListPlans.mockReturnValue({
      data: [{ id: "growth", name: "Growth" }],
      isLoading: false,
      error: null,
    });

    renderFooter({ showPlan: true });

    const trigger = screen.getByRole("button", {
      name: /^AI credit.*\$25\.00 \/ \$100\.00/,
    });
    expect(trigger.textContent).toContain("AI credit");
    await user.click(trigger);

    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(screen.getByText("AI credit this cycle")).toBeTruthy();
    expect(screen.getByText("$25.00 of $100.00 used")).toBeTruthy();
    expect(screen.getByText("$75.00 remaining")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Open billing" }).getAttribute("href")).toBe(
      "/org/acme/settings/billing#plan-usage",
    );
  });

  it("shows the near-limit and used-up states on the footer meter", () => {
    autumnMocks.useCustomer.mockReturnValue({
      data: {
        subscriptions: [{ planId: "growth", status: "active", plan: { name: "Growth" } }],
        balances: { [planUsagePrimaryFeatureId]: { usage: 100, granted: 100, remaining: 0 } },
      },
      isLoading: false,
      error: null,
    });
    autumnMocks.useListPlans.mockReturnValue({ data: [], isLoading: false, error: null });

    renderFooter({ showPlan: true });

    expect(screen.getByText("$100.00 / $100.00").className).toContain("text-destructive");
  });

  it.each([
    ["Open billing", { subscriptions: [{ planId: "growth", status: "active" }], balances: {} }],
    ["See all plans", { subscriptions: [], balances: {} }],
  ])("closes the AI credit quick view after following %s", async (linkName, customer) => {
    const user = userEvent.setup();
    autumnMocks.useCustomer.mockReturnValue({
      data: customer,
      isLoading: false,
      error: null,
    });
    autumnMocks.useListPlans.mockReturnValue({ data: [], isLoading: false, error: null });

    renderFooter({ showPlan: true });

    await user.click(screen.getByRole("button", { name: /^AI credit/ }));
    const link = screen.getByRole("link", { name: linkName });
    link.addEventListener("click", (event) => event.preventDefault());
    await user.click(link);

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("keeps support available without billing access", async () => {
    const user = userEvent.setup();
    renderFooter({ showPlan: false });

    expect(screen.queryByText("Growth")).toBeNull();
    await user.click(screen.getByRole("button", { name: /^Help/ }));
    expect(
      (await screen.findByRole("menuitem", { name: "Email support" })).getAttribute("href"),
    ).toBe("mailto:minh@hyperlocalise.com");
  });

  it("hosts chat tabs on the right of the footer beside Help", async () => {
    const user = userEvent.setup();
    autumnMocks.useCustomer.mockReturnValue({
      data: { id: "cus_1" },
      isLoading: false,
      error: null,
      check: () => ({ allowed: true }),
    });
    autumnMocks.useListPlans.mockReturnValue({
      data: [],
      isLoading: false,
      error: null,
    });

    renderFooter({ showPlan: false, withChat: true });

    const newChat = screen.getByRole("button", { name: "New request" });
    const help = screen.getByRole("button", { name: /^Help/ });
    expect(newChat.closest("footer")).toBeTruthy();
    expect(help.closest("footer")).toBeTruthy();
    expect(newChat.compareDocumentPosition(help) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    await user.click(newChat);
    const tablist = screen.getByRole("group", { name: "Chat conversations" });
    expect(tablist.closest("footer")).toBeTruthy();
    expect(screen.getByRole("button", { name: /New chat/i })).toBeTruthy();
  });

  it("leaves the start of the bar to the open file in the content editor", () => {
    autumnMocks.useCustomer.mockReturnValue({
      data: {
        subscriptions: [{ planId: "growth", status: "active", plan: { name: "Growth" } }],
        balances: { [planUsagePrimaryFeatureId]: { usage: 25, granted: 100, remaining: 75 } },
      },
      isLoading: false,
      error: null,
    });
    autumnMocks.useListPlans.mockReturnValue({ data: [], isLoading: false, error: null });

    renderFooter({ isContentEditor: true });

    const credit = screen.getByRole("button", { name: /^AI credit/ });
    expect(credit).toHaveTextContent("$25.00 / $100.00");
    expect(credit.querySelector("[data-slot=meter]")).toBeNull();
    for (const name of [/Queries/, /Glossary/, /guide/i]) {
      expect(screen.queryByRole("button", { name })).toBeNull();
    }
  });
});
