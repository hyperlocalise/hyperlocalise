// @vitest-environment happy-dom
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
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { IntlProvider } from "react-intl";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";

import { AppShellSessionProvider } from "@/components/app-shell/store/app-shell-session-context";
import { GoSvcClient } from "@/lib/go-svc/go-svc-client";

import { WorkspaceIssueCommentThread } from "./workspace-issue-comment-thread";
import type {
  IssueComment,
  IssueCommentAgentReply,
} from "@/packages/queries/answering-queries/issue-feed";

vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/",
}));

vi.mock("@workos-inc/authkit-nextjs/components", () => ({
  useAuth: () => ({ user: { id: "user_1", email: "mina@example.com" }, loading: false }),
}));

vi.mock("@/lib/go-svc/use-go-svc-client", () => {
  const client = new GoSvcClient({
    baseUrl: window.location.origin,
    getAccessToken: () => "access-token",
  });
  return { useGoSvcClient: () => ({ client, loading: false }) };
});

const issuePath = "*/v1/orgs/acme/projects/project_1/issue-sheet/issue_1";
const server = setupServer();

function comment(id: string, changes: Partial<IssueComment> = {}): IssueComment {
  return {
    id,
    issueId: "issue_1",
    projectId: "project_1",
    organizationId: "org_1",
    parentId: null,
    path: id,
    depth: 0,
    body: `Body of ${id}`,
    author: { kind: "user", userId: "user_1", displayName: "Mina", email: null, avatarUrl: null },
    mentionedUserIds: [],
    mentionedIssueIds: [],
    createdAt: "2026-12-23T10:00:00.000Z",
    updatedAt: "2026-12-23T10:00:00.000Z",
    canEdit: false,
    canDelete: false,
    ...changes,
  };
}

const agentReply = (changes: Partial<IssueCommentAgentReply>): IssueCommentAgentReply => ({
  status: "running",
  errorCode: null,
  replyCommentId: null,
  ...changes,
});

const agentComment = comment("reply", {
  parentId: "asking",
  path: "asking.reply",
  depth: 1,
  body: "The label of the save button.",
  author: {
    kind: "agent",
    userId: null,
    displayName: "Hyperlocalise",
    email: null,
    avatarUrl: null,
  },
});

/** Serves the feed's versions in turn, and then the last one. */
function serveFeed(...versions: IssueComment[][]) {
  server.use(
    http.get(`${issuePath}/feed`, () => {
      const [root, ...replies] = versions.length > 1 ? versions.shift()! : versions[0]!;
      return HttpResponse.json({
        items: [{ kind: "comment_thread", root, replies }],
        total: 1,
        nextCursor: null,
      });
    }),
  );
}

function renderThread({ canAskAgent = true } = {}) {
  render(
    <IntlProvider locale="en" messages={{}} onError={() => {}}>
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <AppShellSessionProvider
          canAskAgentInQueries={canAskAgent}
          canDeleteQueries={false}
          currentUser={{ name: "Mina", email: "mina@example.com", avatarUrl: null }}
        >
          <WorkspaceIssueCommentThread
            organizationSlug="acme"
            projectId="project_1"
            issueId="issue_1"
          />
        </AppShellSessionProvider>
      </QueryClientProvider>
    </IntlProvider>,
  );
}

describe("the agent in a query's comments", () => {
  beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
  afterEach(() => server.resetHandlers());
  afterAll(() => server.close());

  it("shows the agent at work where its reply will be, then the reply", async () => {
    const other = comment("other", { parentId: "asking", path: "asking.other", depth: 1 });
    serveFeed(
      [comment("asking", { agentReply: agentReply({}) }), other],
      [
        comment("asking", { agentReply: agentReply({ status: "done", replyCommentId: "reply" }) }),
        other,
        agentComment,
      ],
    );
    renderThread();

    const working = await screen.findByText("Finding context");
    const said = await screen.findByText("Body of other");
    expect(said.compareDocumentPosition(working) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    // Nothing but the poll brings the reply.
    expect(
      await screen.findByText("The label of the save button.", {}, { timeout: 5_000 }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Finding context")).not.toBeInTheDocument();
    expect(screen.getAllByText("Hyperlocalise")).toHaveLength(1);
  });

  it("says once why no reply came, and asks again", async () => {
    serveFeed(
      [
        comment("asking", {
          agentReply: agentReply({ status: "failed", errorCode: "agent_failed" }),
        }),
      ],
      [comment("asking", { agentReply: agentReply({ status: "queued" }) })],
    );
    const retried = vi.fn();
    server.use(
      http.post(`${issuePath}/comments/asking/agent-reply/retry`, () => {
        retried();
        return HttpResponse.json({ agentReply: agentReply({ status: "queued" }) }, { status: 202 });
      }),
    );
    renderThread();

    expect(await screen.findByText("Couldn't find the context this time.")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Repository settings" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByText("Finding context")).toBeInTheDocument();
    expect(retried).toHaveBeenCalledOnce();
  });

  it("links to the repository settings when no repository is connected", async () => {
    serveFeed([
      comment("asking", {
        agentReply: agentReply({ status: "failed", errorCode: "repository_not_enabled" }),
      }),
    ]);
    renderThread({ canAskAgent: false });

    expect(await screen.findByRole("link", { name: "Repository settings" })).toHaveAttribute(
      "href",
      "/org/acme/projects/project_1/settings?section=repositories",
    );
    expect(screen.queryByRole("button", { name: "Try again" })).not.toBeInTheDocument();
  });
});

describe("what people do to a comment", () => {
  beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
  afterEach(() => server.resetHandlers());
  afterAll(() => server.close());

  it("says on a deleted reply that it is gone, then takes it away", async () => {
    const reply = comment("reply", { parentId: "root", path: "root.reply", depth: 1 });
    serveFeed([comment("root"), { ...reply, canDelete: true }], [comment("root")]);
    server.use(
      http.delete(`${issuePath}/comments/reply`, () => new HttpResponse(null, { status: 204 })),
    );
    renderThread();

    await userEvent.click(await screen.findByRole("button", { name: "More actions" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Delete" }));
    await userEvent.click(
      within(await screen.findByRole("alertdialog")).getByRole("button", { name: /^Delete/ }),
    );

    const mark = await screen.findByText("Comment deleted", { selector: "[data-slot=done-mark]" });
    expect(mark.closest("[data-slot=comment]")).toHaveTextContent("Body of reply");
    expect(screen.queryByRole("button", { name: "More actions" })).not.toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText("Body of reply")).not.toBeInTheDocument(), {
      timeout: 3000,
    });
    expect(screen.getByText("Body of root")).toBeInTheDocument();
  });

  it("says beside an edited comment that it is saved", async () => {
    serveFeed([comment("root", { canEdit: true })]);
    server.use(
      http.patch(`${issuePath}/comments/root`, () =>
        HttpResponse.json({ comment: comment("root") }),
      ),
    );
    renderThread();

    await userEvent.click(await screen.findByRole("button", { name: "More actions" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Edit" }));
    await userEvent.click(await screen.findByRole("button", { name: "Save" }));

    const mark = await screen.findByText("Saved", { selector: "[data-slot=done-mark]" });
    expect(mark.closest("[data-slot=comment]")).toHaveTextContent("Body of root");
  });

  it("opens the reply that someone left, and keeps it when it can't be posted", async () => {
    sessionStorage.setItem("hyperlocalise.issue-comment-draft:user_1:issue_1:root", "Half a reply");
    serveFeed([comment("root")]);
    const sent = vi.fn();
    server.use(
      http.post(`${issuePath}/comments`, async ({ request }) => {
        sent(await request.json());
        return HttpResponse.json({ error: "forbidden", message: "No access" }, { status: 403 });
      }),
    );
    renderThread();

    await userEvent.click(await screen.findByRole("button", { name: "Reply" }));

    expect(await screen.findByText("Couldn't post the comment")).toBeInTheDocument();
    expect(sent).toHaveBeenCalledWith(
      expect.objectContaining({ body: "Half a reply", parentId: "root" }),
    );
    expect(screen.getByText("Half a reply")).toBeInTheDocument();
    sessionStorage.clear();
  });
});
