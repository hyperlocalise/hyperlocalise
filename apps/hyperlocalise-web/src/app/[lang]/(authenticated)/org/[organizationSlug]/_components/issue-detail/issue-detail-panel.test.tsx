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
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { IntlProvider } from "react-intl";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";

import { AppShellSessionProvider } from "@/components/app-shell/store/app-shell-session-context";
import { GoSvcClient } from "@/lib/go-svc/go-svc-client";

import { issueSheetMswHandlers } from "../../projects/[projectId]/issue-sheet/_components/issue-sheet-msw-handlers";
import {
  issueSheetIssuesFixture,
  issueSheetOrganizationSlug,
  issueSheetProjectId,
} from "../../projects/[projectId]/issue-sheet/_components/issue-sheet.fixture";
import { IssueDetailPanel } from "./issue-detail-panel";

vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/",
}));

vi.mock("@workos-inc/authkit-nextjs/components", () => ({
  useAuth: () => ({ user: null, loading: false }),
}));

vi.mock("@/lib/go-svc/use-go-svc-client", () => {
  const client = new GoSvcClient({
    // The same origin as the test page, so that no CORS request goes past the mock server.
    baseUrl: window.location.origin,
    getAccessToken: () => "access-token",
  });
  return { useGoSvcClient: () => ({ client, loading: false }) };
});

const issue = issueSheetIssuesFixture[0]!;
const issuePath = `*/v1/orgs/:organizationSlug/projects/:projectId/issue-sheet/${issue.id}`;
const server = setupServer(
  ...issueSheetMswHandlers,
  http.get(`${issuePath}/relationships`, () => HttpResponse.json({ relationships: [] })),
);

function renderPanel(canEdit?: boolean, { canAskAgent = false } = {}) {
  server.use(http.get(issuePath, () => HttpResponse.json({ issue: { ...issue, canEdit } })));
  render(
    <IntlProvider locale="en" messages={{}} onError={() => {}}>
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <AppShellSessionProvider
          canDeleteQueries
          canAskAgentInQueries={canAskAgent}
          currentUser={{ name: "Mina Chen", email: "mina@example.com", avatarUrl: null }}
        >
          <IssueDetailPanel
            organizationSlug={issueSheetOrganizationSlug}
            projectId={issueSheetProjectId}
            issueId={issue.id}
            canDelete
          />
        </AppShellSessionProvider>
      </QueryClientProvider>
    </IntlProvider>,
  );
}

describe("IssueDetailPanel", () => {
  beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
  afterEach(() => server.resetHandlers());
  afterAll(() => server.close());

  it("shows the query without its controls to someone who may not change it", async () => {
    renderPanel(false);

    expect(await screen.findByRole("heading", { name: issue.title })).toBeInTheDocument();
    expect(await screen.findByText("Owner note")).toBeInTheDocument();
    expect(screen.queryByDisplayValue(issue.title)).not.toBeInTheDocument();
    expect(screen.queryAllByRole("combobox")).toHaveLength(0);
    for (const name of ["Query actions", "Add relationship", /assignee/i, /unlink/i]) {
      expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
    }
    // Watching stays possible.
    expect(await screen.findByRole("button", { name: "Unsubscribe" })).toBeEnabled();
  });

  it("keeps the controls when go-svc does not say who may change it", async () => {
    renderPanel(undefined);

    expect(await screen.findByDisplayValue(issue.title)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Status: / })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Query actions" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add relationship" })).toBeInTheDocument();
  });

  it("asks the agent with a comment that mentions it", async () => {
    const sent = vi.fn();
    server.use(
      http.post(`${issuePath}/comments`, async ({ request }) => {
        sent(await request.json());
        return HttpResponse.json({ comment: {} }, { status: 201 });
      }),
    );
    renderPanel(true, { canAskAgent: true });

    // A custom field for a person has the same name, further down.
    const [assignee] = await screen.findAllByRole("button", { name: /^Select assignee/ });
    await waitFor(() => expect(assignee!).toBeEnabled());
    await userEvent.click(assignee!);
    await userEvent.click(await screen.findByRole("option", { name: /Hyperlocalise/ }));
    await waitFor(() =>
      expect(sent).toHaveBeenCalledWith({
        body: "[@Hyperlocalise](mention:agent:hyperlocalise) Can you find context for this query?",
      }),
    );
  });

  it("lists the file in the side panel's links, not in its properties", async () => {
    renderPanel(true);
    const file = await screen.findByRole("button", { name: /^Select source file/ });
    expect(file.closest("[data-slot=status-panel-group]")).not.toBeNull();
    expect(screen.queryByText("Source path")).not.toBeInTheDocument();
  });

  it("shows a failed save next to its field, until the next try", async () => {
    const failSave = () =>
      HttpResponse.json({ error: "internal", message: "The server is busy." }, { status: 500 });
    server.use(http.patch(issuePath, failSave), http.delete(issuePath, failSave));
    renderPanel(true);

    const title = await screen.findByDisplayValue(issue.title);
    await userEvent.type(title, " now");
    await userEvent.tab();
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Couldn't save changesThe server is busy.");
    expect(title.compareDocumentPosition(alert)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(alert.closest("aside")).toBeNull();

    await userEvent.click(screen.getByRole("button", { name: /^Status: / }));
    await userEvent.click(await screen.findByRole("option", { name: "Resolved" }));
    await waitFor(() => expect(screen.getByRole("alert").closest("aside")).not.toBeNull());
  });

  it("shows both texts when someone else saved another one first", async () => {
    const saved = vi.fn();
    renderPanel(true);
    const title = await screen.findByDisplayValue(issue.title);
    server.use(
      http.get(issuePath, () =>
        HttpResponse.json({ issue: { ...issue, title: "Their title", canEdit: true } }),
      ),
      http.patch(issuePath, async ({ request }) => {
        const change = (await request.json()) as { title: string; baseTitle: string };
        saved(change);
        return change.baseTitle === "Their title"
          ? HttpResponse.json({ issue: { ...issue, title: change.title } })
          : HttpResponse.json({ error: "query_text_changed", message: "Changed" }, { status: 409 });
      }),
    );
    await userEvent.clear(title);
    await userEvent.type(title, "My title");
    await userEvent.tab();

    const keepMine = await screen.findByRole("button", { name: "Keep mine" });
    expect(saved).toHaveBeenLastCalledWith({ title: "My title", baseTitle: issue.title });
    expect(title).toHaveValue("My title");
    expect(screen.queryByRole("alert")).toBeNull();
    await waitFor(() => expect(keepMine).toBeEnabled());
    await userEvent.click(keepMine);
    await waitFor(() =>
      expect(saved).toHaveBeenLastCalledWith({ title: "My title", baseTitle: "Their title" }),
    );
  });

  it("keeps the question open when the query can't be deleted", async () => {
    server.use(
      http.delete(issuePath, () =>
        HttpResponse.json({ error: "internal", message: "The server is busy." }, { status: 500 }),
      ),
    );
    renderPanel(true);

    await userEvent.click(await screen.findByRole("button", { name: "Query actions" }));
    await userEvent.click(await screen.findByRole("menuitem"));
    const dialog = await screen.findByRole("alertdialog");
    await userEvent.click(within(dialog).getAllByRole("button").at(-1)!);
    await waitFor(() =>
      expect(within(dialog).getByRole("alert")).toHaveTextContent("The server is busy."),
    );
  });
});
