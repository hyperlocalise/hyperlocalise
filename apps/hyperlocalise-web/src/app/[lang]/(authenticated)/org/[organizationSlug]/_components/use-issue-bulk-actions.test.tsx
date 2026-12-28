"use client";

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
import { act, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { IntlProvider } from "react-intl";
import { beforeEach, expect, it, vi } from "vite-plus/test";

const mocks = vi.hoisted(() => ({
  bulkActions: vi.fn(),
}));

vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({ client: { issueSheet: { bulkActions: mocks.bulkActions } } }),
}));

import { useIssueBulkActions } from "./use-issue-bulk-actions";

type Body = { issues: { issueId: string; projectId: string }[] };

const issues = (count: number) =>
  Array.from({ length: count }, (_, index) => ({ issueId: `issue_${index}`, projectId: "p1" }));

const respond = (body: Body, outcome: (issueId: string) => string) => {
  const results = body.issues.map((issue) => ({ ...issue, outcome: outcome(issue.issueId) }));
  const count = (value: string) => results.filter((row) => row.outcome === value).length;
  return {
    bulkAction: { results, succeeded: count("updated"), failed: count("failed") },
  };
};

function setup() {
  const onSettled = vi.fn();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={new QueryClient()}>
      <IntlProvider locale="en" messages={{}}>
        {children}
      </IntlProvider>
    </QueryClientProvider>
  );
  const { result } = renderHook(
    () => useIssueBulkActions({ organizationSlug: "acme", onSettled }),
    { wrapper },
  );
  return { result, onSettled };
}

beforeEach(() => vi.resetAllMocks());

it("sends ten issues at a time, counts them, and keeps only what failed selected", async () => {
  const second = Promise.withResolvers<void>();
  mocks.bulkActions.mockImplementation(async (_slug: string, body: Body) => {
    if (body.issues[0]!.issueId === "issue_10") await second.promise;
    return respond(body, (id) => (id === "issue_3" ? "failed" : "updated"));
  });
  const { result, onSettled } = setup();

  act(() =>
    result.current.runBulkAction({ action: "set_status", status: "resolved", issues: issues(12) }),
  );
  await waitFor(() =>
    expect(result.current.countedProgress).toMatchObject({ completed: 10, failed: 1, total: 12 }),
  );
  second.resolve();

  await waitFor(() => expect(onSettled).toHaveBeenCalledWith(["issue_3"], expect.any(Array)));
  expect(mocks.bulkActions.mock.calls.map(([, body]) => body.issues.length)).toEqual([10, 2]);
  expect(result.current.actionResult.shown).toEqual({
    title: "11 queries updated",
    reasons: ["1 query couldn't take this change and is still selected"],
  });
  expect(result.current.actionFailure).toBeNull();
});

it("keeps the issues it never got to when it is stopped", async () => {
  const first = Promise.withResolvers<void>();
  mocks.bulkActions.mockImplementation(async (_slug: string, body: Body) => {
    await first.promise;
    return respond(body, () => "updated");
  });
  const { result, onSettled } = setup();

  act(() => result.current.runBulkAction({ action: "unassign", issues: issues(12) }));
  await waitFor(() => expect(result.current.isPending).toBe(true));
  act(() => result.current.countedProgress.onStop?.());
  first.resolve();

  await waitFor(() =>
    expect(onSettled).toHaveBeenCalledWith(["issue_10", "issue_11"], expect.any(Array)),
  );
  expect(result.current.actionResult.shown).toEqual({
    title: undefined,
    reasons: ["Stopped. 10 queries were changed. The rest are still selected."],
  });
});

it("shows no count for one request and says nothing when no issue needed the change", async () => {
  mocks.bulkActions.mockImplementation(async (_slug: string, body: Body) =>
    respond(body, () => "unchanged"),
  );
  const { result, onSettled } = setup();

  act(() => result.current.runBulkAction({ action: "unassign", issues: issues(3) }));
  expect(result.current.countedProgress).toEqual({});

  await waitFor(() => expect(onSettled).toHaveBeenCalledWith([], expect.any(Array)));
  expect(result.current.actionResult.shown).toBeNull();
});

it("offers to try again only what the server never answered about", async () => {
  mocks.bulkActions.mockImplementation(async (_slug: string, body: Body) => {
    if (body.issues[0]!.issueId === "issue_10") throw new Error("offline");
    return respond(body, (id) => (id === "issue_3" ? "failed" : "updated"));
  });
  const { result, onSettled } = setup();

  act(() => result.current.runBulkAction({ action: "unassign", issues: issues(12) }));
  await waitFor(() =>
    expect(onSettled).toHaveBeenCalledWith(["issue_3", "issue_10", "issue_11"], expect.any(Array)),
  );
  await waitFor(() => expect(result.current.actionResult.shown?.title).toBe("9 queries updated"));

  mocks.bulkActions.mockClear();
  mocks.bulkActions.mockImplementation(async (_slug: string, body: Body) =>
    respond(body, () => "updated"),
  );
  render(<IntlProvider locale="en">{result.current.actionFailure}</IntlProvider>);
  expect(screen.getByRole("alert")).toHaveTextContent("Couldn't update the selected queries");
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));

  await waitFor(() =>
    expect(result.current.actionResult.shown).toEqual({ title: "2 queries updated", reasons: [] }),
  );
  expect(mocks.bulkActions.mock.calls[0]![1].issues).toEqual(issues(12).slice(10));
  expect(result.current.actionFailure).toBeNull();
});
