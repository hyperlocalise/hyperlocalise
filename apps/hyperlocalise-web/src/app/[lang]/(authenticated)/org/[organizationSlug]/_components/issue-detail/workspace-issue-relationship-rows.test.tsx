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
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { IntlProvider } from "react-intl";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { GoSvcClient } from "@/lib/go-svc/go-svc-client";

import { WorkspaceIssueRelationshipRows } from "./workspace-issue-relationship-rows";

vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({
    client: new GoSvcClient({ getAccessToken: () => "access-token" }),
    loading: false,
  }),
}));
import type { IssueRelationship } from "@/packages/queries/answering-queries/issue-relationship";

const organizationSlug = "acme";
const projectId = "project_website";
const issueId = "issue_001";

function resolveFetchUrl(input: RequestInfo | URL): string {
  if (typeof input === "string") {
    return input;
  }
  if (input instanceof URL) {
    return input.toString();
  }
  return input.url;
}

const relationships: IssueRelationship[] = [
  {
    id: "rel_blocks",
    presentedKind: "blocks",
    otherIssue: { issueId: "issue_blocked", projectId, title: "Blocked issue", status: "open" },
    createdAt: "2026-06-07T12:00:00.000Z",
  },
  {
    id: "rel_related",
    presentedKind: "related",
    otherIssue: { issueId: "issue_related", projectId, title: "Related issue", status: "open" },
    createdAt: "2026-06-07T12:00:00.000Z",
  },
];

function renderRows(
  items: IssueRelationship[],
  options: { isLoading?: boolean; isError?: boolean; canEdit?: boolean } = {},
) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <IntlProvider locale="en" messages={{}}>
      <QueryClientProvider client={queryClient}>
        <WorkspaceIssueRelationshipRows
          organizationSlug={organizationSlug}
          projectId={projectId}
          issueId={issueId}
          relationships={items}
          isLoading={options.isLoading}
          isError={options.isError}
          canEdit={options.canEdit}
        />
      </QueryClientProvider>
    </IntlProvider>,
  );
}

describe("IssueRelationshipRows", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("groups relationships under the right kinds", () => {
    renderRows(relationships);

    expect(screen.getByText("Blocks")).toBeInTheDocument();
    expect(screen.getByText("Blocked issue")).toBeInTheDocument();
    expect(screen.getByText("Related")).toBeInTheDocument();
    expect(screen.getByText("Related issue")).toBeInTheDocument();
  });

  it("waits for the relationships before one can be added", () => {
    renderRows([], { isLoading: true });
    expect(screen.getByRole("button", { name: "Add relationship" })).toBeDisabled();
  });

  it("puts what blocks the query first", () => {
    renderRows([
      ...relationships,
      { ...relationships[0]!, id: "rel_blocked_by", presentedKind: "blocked_by" },
    ]);
    const rows = document.querySelectorAll("[data-slot=status-panel-row]");
    expect(rows[0]?.textContent).toContain("Blocked by");
  });

  it("shows an error message when relationships fail to load", () => {
    renderRows([], { isError: true });
    expect(screen.getByText("Couldn't load relationships")).toBeInTheDocument();
  });

  it("shows a kind icon next to each kind", () => {
    renderRows(relationships);
    const blocksHeading = screen.getByText("Blocks").closest("[data-slot=status-panel-row]");
    expect(blocksHeading?.querySelector("svg")).toBeInTheDocument();
  });

  it("shows relationships without a way to change them to someone who may only read", () => {
    renderRows(relationships, { canEdit: false });
    expect(screen.getByText("Blocked issue")).toBeInTheDocument();
    expect(screen.queryAllByRole("button")).toHaveLength(0);
  });

  it("removes a relationship on click", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = resolveFetchUrl(input);
      if (url.includes("/relationships/rel_blocks") && init?.method === "DELETE") {
        return new Response(null, { status: 204 });
      }
      throw new Error(`Unexpected fetch: ${url} ${init?.method ?? "GET"}`);
    });

    renderRows(relationships);
    await user.click(screen.getAllByRole("button", { name: "Remove relationship" })[0]!);

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining("/relationships/rel_blocks"),
        expect.objectContaining({ method: "DELETE" }),
      );
    });
  });

  it("creates a relationship via the picker", async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = resolveFetchUrl(input);
      if (url.includes("/issue-sheet/search")) {
        return new Response(
          JSON.stringify({
            issues: [{ issueId: "issue_target", projectId, title: "Target issue", status: "open" }],
          }),
          { status: 200 },
        );
      }
      if (url.includes("/relationships") && init?.method === "POST") {
        return new Response(JSON.stringify({ relationship: { id: "rel_new" } }), { status: 201 });
      }
      throw new Error(`Unexpected fetch: ${url} ${init?.method ?? "GET"}`);
    });

    renderRows([]);
    await user.click(screen.getByRole("button", { name: /Add relationship/ }));
    await user.type(await screen.findByPlaceholderText("Search queries…"), "Target");
    const result = await screen.findByText("Target issue", undefined, { timeout: 2000 });
    await user.click(result);

    await waitFor(() => {
      expect(globalThis.fetch).toHaveBeenCalledWith(
        expect.stringContaining("/relationships"),
        expect.objectContaining({
          method: "POST",
          body: JSON.stringify({ relatedIssueId: "issue_target", kind: "related" }),
        }),
      );
    });
  });
});
