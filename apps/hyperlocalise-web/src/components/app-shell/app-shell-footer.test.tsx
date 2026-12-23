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
import {
  CAT_ISSUE_GUIDANCE_OPEN_EVENT,
  EMPTY_CAT_ISSUE_GUIDANCE_STATUS,
  setCatIssueGuidanceStatus,
} from "@/components/content-editor/issues/content-editor-issue-guidance-event";
import {
  EMPTY_CAT_GLOSSARY_GUIDANCE_STATUS,
  setCatGlossaryGuidanceStatus,
} from "@/components/content-editor/intelligence/content-editor-glossary-guidance-event";
import { planUsagePrimaryFeatureId } from "@/lib/billing/plan-usage";

const autumnMocks = vi.hoisted(() => ({
  useCustomer: vi.fn(),
  useListPlans: vi.fn(),
}));

vi.mock("autumn-js/react", () => autumnMocks);

vi.mock("next/navigation", () => ({
  usePathname: () => "/org/acme/dashboard",
}));

vi.mock("@/components/content-editor/style-guide/content-editor-style-guide-sheet", () => ({
  ContentEditorStyleGuideSheet: ({ open, projectId }: { open: boolean; projectId: string }) =>
    open ? (
      <div role="dialog" aria-label="Style guide">
        {projectId}
      </div>
    ) : null,
}));

vi.mock("@/components/content-editor/guideline/content-editor-guideline-sheet", () => ({
  ContentEditorGuidelineSheet: ({ open, projectId }: { open: boolean; projectId: string }) =>
    open ? (
      <div role="dialog" aria-label="Guideline">
        {projectId}
      </div>
    ) : null,
}));

afterEach(() => {
  autumnMocks.useCustomer.mockReset();
  autumnMocks.useListPlans.mockReset();
  setCatIssueGuidanceStatus(EMPTY_CAT_ISSUE_GUIDANCE_STATUS);
  setCatGlossaryGuidanceStatus(EMPTY_CAT_GLOSSARY_GUIDANCE_STATUS);
});

function renderFooter(
  props: {
    organizationSlug?: string;
    projectId?: string | null;
    showPlan?: boolean;
    withChat?: boolean;
    showIssueGuidance?: boolean;
    showStyleGuide?: boolean;
    showGuideline?: boolean;
    showGlossaryGuidance?: boolean;
  } = {},
) {
  const {
    organizationSlug = "acme",
    projectId = null,
    showPlan = true,
    withChat = false,
    showGlossaryGuidance = false,
    showIssueGuidance = false,
    showStyleGuide = false,
    showGuideline = false,
  } = props;

  return render(
    <QueryClientProvider client={new QueryClient()}>
      <IntlProvider locale="en" messages={{}}>
        <AppShellStoreProvider defaultNavigationGroups={[]}>
          <AppShellFooter
            organizationSlug={organizationSlug}
            projectId={projectId}
            showPlan={showPlan}
            showGlossaryGuidance={showGlossaryGuidance}
            showIssueGuidance={showIssueGuidance}
            showStyleGuide={showStyleGuide}
            showGuideline={showGuideline}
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
      name: "Open AI credit usage: $25.00 / $100.00",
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

    await user.click(screen.getByRole("button", { name: /Open AI credit usage/ }));
    const link = screen.getByRole("link", { name: linkName });
    link.addEventListener("click", (event) => event.preventDefault());
    await user.click(link);

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("keeps support available without billing access", () => {
    renderFooter({ showPlan: false });

    expect(screen.queryByText("Growth")).toBeNull();
    expect(screen.getByRole("link", { name: "Email support" }).getAttribute("href")).toBe(
      "mailto:minh@hyperlocalise.com",
    );
  });

  it("hosts chat tabs on the right of the footer status row with support", async () => {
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
    const support = screen.getByRole("link", { name: "Email support" });
    expect(newChat.closest("footer")).toBeTruthy();
    expect(support.closest("footer")).toBeTruthy();
    expect(
      newChat.compareDocumentPosition(support) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    await user.click(newChat);
    const tablist = screen.getByRole("group", { name: "Chat conversations" });
    expect(tablist.closest("footer")).toBeTruthy();
    expect(screen.getByRole("button", { name: /New chat/i })).toBeTruthy();
  });

  it("opens contextual issues from the footer and shows the open count", async () => {
    const user = userEvent.setup();
    const openListener = vi.fn();
    window.addEventListener(CAT_ISSUE_GUIDANCE_OPEN_EVENT, openListener);
    setCatIssueGuidanceStatus({ available: true, openIssueCount: 2 });

    renderFooter({ showPlan: false, showIssueGuidance: true });

    const issues = screen.getByRole("button", { name: "Open Queries, 2 open" });
    expect(issues).toHaveTextContent("Queries");
    expect(issues).toHaveTextContent("2");

    try {
      await user.click(issues);
      expect(openListener).toHaveBeenCalledTimes(1);
    } finally {
      window.removeEventListener(CAT_ISSUE_GUIDANCE_OPEN_EVENT, openListener);
    }
  });

  it("shows the glossary concept match count", () => {
    setCatGlossaryGuidanceStatus({ isLoading: false, matchCount: 1, notRecommendedCount: 0 });

    renderFooter({ showPlan: false, showGlossaryGuidance: true });

    const glossary = screen.getByRole("button", { name: "Glossary guidance 1 concept match" });
    expect(glossary.querySelector("[data-glossary-guidance-match-count]")).toHaveTextContent("1");
    expect(glossary.querySelector("[data-glossary-guidance-not-recommended-count]")).toBeNull();
  });

  it("flags not-recommended glossary terms next to the match count", () => {
    setCatGlossaryGuidanceStatus({ isLoading: false, matchCount: 3, notRecommendedCount: 2 });

    renderFooter({ showPlan: false, showGlossaryGuidance: true });

    expect(
      screen.getByRole("button", {
        name: "Glossary guidance 3 concept matches 2 terms not recommended",
      }),
    ).toBeTruthy();
  });

  it("shows a loading indicator while glossary matches load", () => {
    setCatGlossaryGuidanceStatus({ isLoading: true, matchCount: 0, notRecommendedCount: 0 });

    renderFooter({ showPlan: false, showGlossaryGuidance: true });

    const glossary = screen.getByRole("button", { name: /Glossary guidance/ });
    expect(glossary).toHaveAttribute("aria-busy", "true");
    expect(screen.getByRole("status", { name: "Checking for glossary matches" })).toBeTruthy();
    expect(glossary.querySelector("[data-glossary-guidance-match-count]")).toBeNull();
  });

  it("opens the guideline sheet when the knowledge flag is enabled", async () => {
    const user = userEvent.setup();
    renderFooter({
      showPlan: false,
      showGuideline: true,
      projectId: "project_1",
    });

    expect(screen.queryByRole("dialog", { name: "Guideline" })).toBeNull();

    await user.click(screen.getByRole("button", { name: "Open guideline" }));

    expect(await screen.findByRole("dialog", { name: "Guideline" })).toHaveTextContent("project_1");
  });

  it("opens the style guide sheet from the footer on content editor routes", async () => {
    const user = userEvent.setup();
    renderFooter({
      showPlan: false,
      showStyleGuide: true,
      projectId: "project_1",
    });

    expect(screen.queryByRole("dialog", { name: "Style guide" })).toBeNull();

    await user.click(screen.getByRole("button", { name: "Open style guide" }));

    expect(await screen.findByRole("dialog", { name: "Style guide" })).toHaveTextContent(
      "project_1",
    );
  });
});
