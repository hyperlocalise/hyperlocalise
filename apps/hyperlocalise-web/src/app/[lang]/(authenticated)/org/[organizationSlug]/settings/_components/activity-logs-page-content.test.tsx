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
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { IntlProvider } from "react-intl";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { ActivityLogsPageContent } from "./activity-logs-page-content";

const mocks = vi.hoisted(() => ({ list: vi.fn() }));

vi.mock("@/lib/go-svc/use-go-svc-client", () => {
  const client = { activityLog: { list: mocks.list } };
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
  });

  it("keeps the loaded entries when loading more fails, and loads them on another try", async () => {
    const user = userEvent.setup();
    mocks.list
      .mockResolvedValueOnce(logPage("First project", "cursor-1"))
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce(logPage("Second project", null));
    renderPage();
    await screen.findByText("First project");

    await user.click(screen.getByRole("button", { name: "Load more" }));
    expect((await screen.findByRole("alert")).textContent).toBe(
      "Activity logs could not be loaded",
    );
    expect(screen.getByText("First project")).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Load more" }));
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
    await screen.findByText("Activity logs could not be loaded");
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
    expect(screen.queryByRole("list")).toBeNull();
  });
});
