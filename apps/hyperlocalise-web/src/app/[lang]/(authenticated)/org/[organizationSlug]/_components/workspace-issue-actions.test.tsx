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
import { act, render, screen, waitFor } from "@testing-library/react";
import { IntlProvider } from "react-intl";
import { beforeEach, expect, it, vi } from "vite-plus/test";

import type { IssueMenuEditing } from "@/packages/queries/tracking-queries/issue-row-menu";
import { listedIssuesFixture } from "@/packages/queries/tracking-queries/listed-issues.fixture";

const mocks = vi.hoisted(() => ({ bulkActions: vi.fn(), assignableMembers: vi.fn() }));

vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({ client: { issueSheet: mocks } }),
}));

import { useIssueListSelection } from "./use-issue-list-selection";
import { WorkspaceIssueActions } from "./workspace-issue-actions";

const [first, second, otherProject] = listedIssuesFixture;
let editingOf: (issue: typeof first) => IssueMenuEditing;
let toggle: (issue: NonNullable<typeof first>) => void;

function Harness() {
  const selection = useIssueListSelection(listedIssuesFixture);
  toggle = (issue) => selection.toggleIssue(issue, true);
  return (
    <WorkspaceIssueActions
      organizationSlug="acme"
      issues={listedIssuesFixture}
      selection={selection}
    >
      {({ bulkActionBar, editing }) => {
        editingOf = (issue) => editing(issue!);
        return bulkActionBar;
      }}
    </WorkspaceIssueActions>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.assignableMembers.mockResolvedValue({ members: [] });
  mocks.bulkActions.mockImplementation(
    async (_, { issues }: { issues: { issueId: string }[] }) => ({
      bulkAction: {
        results: issues.map((issue) => ({ ...issue, outcome: "updated" })),
        succeeded: issues.length,
        failed: 0,
      },
    }),
  );
  render(
    <QueryClientProvider client={new QueryClient()}>
      <IntlProvider locale="en" messages={{}}>
        <Harness />
      </IntlProvider>
    </QueryClientProvider>,
  );
});

it("changes only the query whose menu it is, and keeps the others selected", async () => {
  act(() => toggle(first!));
  act(() => editingOf(second).onSetStatus("resolved"));
  expect(await screen.findByText("1 query updated")).toBeTruthy();
  expect(mocks.bulkActions).toHaveBeenCalledExactlyOnceWith("acme", {
    action: "set_status",
    status: "resolved",
    issues: [{ issueId: second!.id, projectId: second!.projectId }],
  });
  expect(screen.getByText(/1 selected/)).toBeTruthy();
});

it("changes every selected query from the menu of one of them", async () => {
  act(() => toggle(first!));
  act(() => toggle(second!));
  expect(editingOf(first).targets).toHaveLength(2);
  act(() => editingOf(first).onAssign(null));
  await waitFor(() => expect(mocks.bulkActions).toHaveBeenCalled());
  expect(mocks.bulkActions.mock.calls[0]![1].issues).toHaveLength(2);
  await waitFor(() => expect(screen.queryByText(/2 selected/)).toBeNull());
});

it("offers no people while queries of several projects are selected", () => {
  act(() => toggle(first!));
  expect(editingOf(first).people).not.toBeNull();
  act(() => toggle(otherProject!));
  expect(editingOf(first).people).toBeNull();
});
