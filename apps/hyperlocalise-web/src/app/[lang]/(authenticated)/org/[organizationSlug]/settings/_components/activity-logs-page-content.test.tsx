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
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { IntlProvider } from "react-intl";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { ActivityLogsPageContent } from "./activity-logs-page-content";

const mocks = vi.hoisted(() => ({
  list: vi.fn(),
  exports: vi.fn(),
  startExport: vi.fn(),
  planLimits: vi.fn(),
  role: "admin" as string,
}));

vi.mock("@/components/app-shell/store/app-shell-role-context", () => ({
  useAppShellRole: () => mocks.role,
}));

vi.mock("@/lib/go-svc/use-go-svc-client", () => {
  const client = {
    activityLog: {
      list: mocks.list,
      exports: mocks.exports,
      startExport: mocks.startExport,
    },
    billing: { planLimits: mocks.planLimits },
  };
  return { useGoSvcClient: () => ({ client, loading: false }) };
});

function logPage(name: string, nextCursor: string | null) {
  return {
    activityLogs: [
      {
        actor: { credentialId: null, displayName: "Ada Lovelace", kind: "user", userId: "user-1" },
        createdAt: "2026-09-04T09:00:00.000Z",
        eventType: "project_deleted",
        id: `activity-${name}`,
        payload: { name },
        target: { displayName: name, href: null, id: name, kind: "project" },
      },
    ],
    actors: [],
    nextCursor,
  };
}

function planLimits(id: string, name: string, featurePlans = {}) {
  return {
    plan: { id, name },
    limits: [],
    canChangePlan: true,
    adminNames: [],
    featurePlans,
    requests: [],
  };
}

function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <IntlProvider locale="en" messages={{}}>
        <ActivityLogsPageContent organizationSlug="acme" />
      </IntlProvider>
    </QueryClientProvider>,
  );
}

describe("ActivityLogsPageContent", () => {
  beforeEach(() => {
    mocks.list.mockReset();
    mocks.startExport.mockReset();
    mocks.exports.mockReset().mockResolvedValue({ available: false, exports: [] });
    mocks.planLimits.mockReset().mockResolvedValue(planLimits("free", "Free"));
    mocks.role = "admin";
  });

  it("keeps the loaded entries when loading more fails, and loads them on another try", async () => {
    const user = userEvent.setup();
    mocks.list
      .mockResolvedValueOnce(logPage("First project", "cursor-1"))
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce(logPage("Second project", null));
    renderPage();
    await screen.findByText("First project");

    await user.click(screen.getByRole("button", { name: "Show more" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Couldn't load activity logs");
    expect(screen.getByText("First project")).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Show more" }));
    await screen.findByText("Second project");
    expect(screen.getByText("First project")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(mocks.list).toHaveBeenLastCalledWith(
      "acme",
      expect.objectContaining({ cursor: "cursor-1" }),
    );
  });

  it("shows only the error when nothing has loaded", async () => {
    mocks.list.mockRejectedValue(new Error("offline"));
    renderPage();
    await screen.findByText("Couldn't load activity logs");
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
    expect(screen.queryByRole("list")).toBeNull();
  });

  it("says where the plan stops, and offers a bigger one", async () => {
    mocks.list.mockResolvedValue({
      ...logPage("First project", null),
      historyDays: 7,
      olderHidden: true,
    });
    renderPage();
    await screen.findByText("Your plan shows the last 7 days of activity");
    expect(await screen.findByRole("link", { name: /Change plan/ })).toBeTruthy();
    expect(screen.getByText(/Your plan shows the last 7 days\./)).toBeTruthy();
  });

  it("offers nothing bigger on Enterprise", async () => {
    mocks.planLimits.mockResolvedValue(planLimits("enterprise", "Enterprise"));
    mocks.list.mockResolvedValue({
      ...logPage("First project", null),
      historyDays: 365,
      olderHidden: true,
    });
    renderPage();
    await screen.findByText("Your plan shows the last 365 days of activity");
    await waitFor(() => expect(screen.queryByRole("link", { name: /Change plan/ })).toBeNull());
  });

  it("says nothing about the plan when every entry shows", async () => {
    mocks.list.mockResolvedValue({
      ...logPage("First project", null),
      historyDays: null,
      olderHidden: false,
    });
    renderPage();
    await screen.findByText("First project");
    expect(screen.queryByText(/Your plan shows/)).toBeNull();
  });

  it("starts an export, for admins of a plan that has it", async () => {
    const user = userEvent.setup();
    mocks.list.mockResolvedValue(logPage("First project", null));
    mocks.exports.mockResolvedValue({ available: true, exports: [] });
    mocks.startExport.mockResolvedValue({ export: {} });
    renderPage();
    await user.click(await screen.findByRole("button", { name: "Export" }));
    await user.click(await screen.findByRole("button", { name: "Export CSV" }));
    await waitFor(() =>
      expect(mocks.startExport).toHaveBeenCalledWith("acme", {
        from: expect.stringMatching(/T00:00:00[+-]\d\d:\d\d$/),
        to: expect.stringMatching(/T00:00:00[+-]\d\d:\d\d$/),
      }),
    );
  });

  it("names the plan that has exports to an admin whose plan has none", async () => {
    const user = userEvent.setup();
    mocks.list.mockResolvedValue(logPage("First project", null));
    mocks.planLimits.mockResolvedValue(
      planLimits("free", "Free", { activity_log_export: { id: "enterprise", name: "Enterprise" } }),
    );
    renderPage();
    await user.click(await screen.findByRole("button", { name: "Export" }));
    expect(await screen.findByText("Activity log export comes with Enterprise")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Export CSV" })).toBeNull();
  });

  it("has no export while no plan sells it, and none for other roles", async () => {
    mocks.list.mockResolvedValue(logPage("First project", null));
    renderPage();
    await screen.findByText("First project");
    await waitFor(() => expect(mocks.planLimits).toHaveBeenCalled());
    expect(screen.queryByRole("button", { name: "Export" })).toBeNull();
    cleanup();

    mocks.role = "localization_manager";
    mocks.exports.mockClear();
    renderPage();
    await screen.findByText("First project");
    expect(screen.queryByRole("button", { name: "Export" })).toBeNull();
    expect(mocks.exports).not.toHaveBeenCalled();
  });
});
