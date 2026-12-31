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
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import type { ComponentProps } from "react";
import userEvent from "@testing-library/user-event";
import { IntlProvider } from "react-intl";
import { describe, expect, it, vi } from "vite-plus/test";

import type { GoSvcIssueSheetIssue } from "@/lib/go-svc/go-svc-client.types";

import { issueSheetIssuesFixture } from "../../projects/[projectId]/issue-sheet/_components/issue-sheet.fixture";
import { WorkspaceIssueStatusPanel } from "./workspace-issue-status-panel";

const devTools = vi.hoisted(() => ({
  listLinearTeams: vi.fn(),
  createLinearQueryIssue: vi.fn(),
  listJiraProjects: vi.fn(),
  createJiraQueryIssue: vi.fn(),
}));
vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({ client: { devTools }, loading: false }),
}));
vi.mock("./use-issue-source-files", () => ({
  useIssueSourceFilesQuery: () => ({ data: [], isError: false, isLoading: false }),
}));

const issue = {
  ...issueSheetIssuesFixture[0]!,
  translationKeyId: null,
  linkedCommentId: null,
  linkedAgentRunId: null,
} satisfies GoSvcIssueSheetIssue;

function renderPanel(
  changes: Partial<GoSvcIssueSheetIssue> = {},
  props: Partial<ComponentProps<typeof WorkspaceIssueStatusPanel>> = {},
) {
  const onChange = vi.fn();
  const onPriorityChange = vi.fn();
  const queryClient = new QueryClient();
  const panel = (next: Partial<GoSvcIssueSheetIssue>) => (
    <IntlProvider locale="en" messages={{}} onError={() => {}}>
      <QueryClientProvider client={queryClient}>
        <WorkspaceIssueStatusPanel
          organizationSlug="acme"
          projectId="project_1"
          issue={{ ...issue, ...changes, ...next }}
          contentEditorHref={null}
          agentReply={null}
          members={[]}
          membersLoading={false}
          canEdit={false}
          disabled={false}
          onChange={onChange}
          onPriorityChange={onPriorityChange}
          {...props}
        />
      </QueryClientProvider>
    </IntlProvider>
  );
  const { rerender } = render(panel({}));
  const row = (label: string) =>
    screen.getByText(label).closest<HTMLElement>("[data-slot=status-panel-row]")!;
  /** As when the page fetched the query again. */
  const change = (next: Partial<GoSvcIssueSheetIssue>) => rerender(panel(next));
  return { row, onChange, onPriorityChange, change };
}

const NOT_LINKED = { key: null, segmentId: null, translationKeyId: null, sourcePath: null };
const REPLY = { errorCode: null, replyCommentId: null, askedInCommentId: "comment_1" };

describe("the status panel of a query", () => {
  it("says when nobody is assigned and no string is linked", () => {
    const { row } = renderPanel({ assignee: null, assigneeUserId: null, ...NOT_LINKED });
    expect(row("Unassigned")).toBeTruthy();
    expect(row("No string linked").dataset.status).toBe("waiting");
  });

  it("opens the string in the Content Editor from the string's own row", () => {
    const { row } = renderPanel({}, { contentEditorHref: "/editor" });
    const link = within(row(issue.key!)).getByRole("link", { name: "Open in editor" });
    expect(link.getAttribute("href")).toBe("/editor");
    expect(screen.getAllByRole("link", { name: "Open in editor" })).toHaveLength(1);
  });

  it("offers the editor for a query about a whole file", () => {
    const { row } = renderPanel(
      { ...NOT_LINKED, sourcePath: "messages/home.json" },
      { contentEditorHref: "/editor" },
    );
    expect(within(row("home.json")).getByRole("link", { name: "Open in editor" })).toBeTruthy();
  });

  it("asks the agent from the list of people, and shows how it is going", async () => {
    const user = userEvent.setup();
    const onAskAgent = vi.fn();
    renderPanel({}, { canEdit: true, onAskAgent });
    expect(screen.queryByText("Hyperlocalise")).toBeNull();
    await user.click(screen.getByRole("button", { name: /^Select assignee/ }));
    await user.click(await screen.findByRole("option", { name: /Hyperlocalise/ }));
    expect(onAskAgent).toHaveBeenCalledOnce();
    cleanup();

    const working = renderPanel({}, { onAskAgent, agentReply: { ...REPLY, status: "running" } });
    expect(working.row("Hyperlocalise").dataset.status).toBe("working");
    expect(working.row("Hyperlocalise").textContent).toContain("Finding context");
    cleanup();

    const done = renderPanel(
      {},
      { onAskAgent, agentReply: { ...REPLY, status: "done", replyCommentId: "comment_2" } },
    );
    expect(done.row("Hyperlocalise").dataset.status).toBe("passed");
    expect(done.row("Hyperlocalise").textContent).toContain("Replied in the comments");
    cleanup();

    renderPanel({}, { onAskAgent, agentReply: { ...REPLY, status: "failed" } });
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
  });

  it("tells people with the same name apart by their address", async () => {
    const member = (userId: string, displayName: string) => ({
      userId,
      displayName,
      workosUserId: userId,
      firstName: null,
      lastName: null,
      email: `${userId}@example.com`,
      avatarUrl: null,
      isCurrentUser: false,
    });
    renderPanel(
      {},
      {
        canEdit: true,
        members: [member("a", "Sam Lee"), member("b", "Sam Lee"), member("c", "Ana Roy")],
      },
    );
    await userEvent.click(screen.getByRole("button", { name: /^Select assignee/ }));
    expect((await screen.findByRole("option", { name: /Ana Roy/ })).textContent).not.toContain("@");
    expect(screen.getByRole("option", { name: /b@example.com/ })).toBeTruthy();
  });

  it("changes the status with the keyboard alone", async () => {
    const user = userEvent.setup();
    const { onChange } = renderPanel({ status: "open" }, { canEdit: true });
    await user.keyboard("s");
    await waitFor(() =>
      expect(screen.getByRole("combobox", { name: "Change status…" })).toHaveFocus(),
    );
    expect(screen.getByRole("combobox", { name: "Change status…" })).toHaveValue("");
    await user.keyboard("2");
    expect(onChange).toHaveBeenCalledWith({ status: "in_progress" });
  });

  it("searches for a number once something is typed", async () => {
    const user = userEvent.setup();
    const { onPriorityChange } = renderPanel({}, { canEdit: true, priority: "" });
    expect(screen.getByText("Set priority")).toBeTruthy();
    await user.keyboard("p");
    const search = await screen.findByRole("combobox", { name: "Change priority…" });
    await waitFor(() => expect(search).toHaveFocus());
    await user.keyboard("p2");
    expect(search).toHaveValue("p2");
    expect(onPriorityChange).not.toHaveBeenCalled();
    await user.keyboard("{Enter}");
    expect(onPriorityChange).toHaveBeenCalledWith("P2");
  });

  it("leaves the keys alone while the panel is out of sight", async () => {
    renderPanel({}, { canEdit: true, shortcutsEnabled: false });
    await userEvent.keyboard("s");
    expect(screen.queryByRole("combobox")).toBeNull();
  });

  it("offers every field's control to someone who may change them", async () => {
    const { onChange } = renderPanel({ segmentId: "segment_1" }, { canEdit: true, priority: "P1" });
    for (const name of [
      /^Status: /,
      /^Priority: P1/,
      /^Type: /,
      /^Language: /,
      /^Select assignee/,
    ]) {
      expect(screen.getByRole("button", { name })).toBeTruthy();
    }
    expect(screen.getByRole("button", { name: /^Select source file/ })).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Unlink string" }));
    expect(onChange).toHaveBeenCalledWith({ translationKeyId: null, segmentId: null });
  });

  it("offers no controls to someone who may only read", () => {
    renderPanel({ linkUrl: "https://example.com/ticket", linkLabel: "Ticket" });
    expect(screen.getByRole("link", { name: "Ticket" })).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByRole("combobox")).toBeNull();
  });

  it("adds a link, and completes an address without a scheme", async () => {
    const user = userEvent.setup();
    const { onChange } = renderPanel(
      { linkUrl: null, linkLabel: null, linkKind: null },
      { canEdit: true },
    );
    await user.click(screen.getByRole("button", { name: "Add link" }));
    await user.click(await screen.findByRole("button", { name: "Save" }));
    expect(screen.getByText("Enter a web address.")).toBeTruthy();
    expect(onChange).not.toHaveBeenCalled();

    await user.type(screen.getByRole("textbox", { name: "Address" }), "example.com/ticket");
    await user.type(screen.getByRole("textbox", { name: "Name" }), "Ticket");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(onChange).toHaveBeenCalledWith({
      linkUrl: "https://example.com/ticket",
      linkLabel: "Ticket",
      linkKind: "url",
    });
  });

  it("removes a link and leaves what the query was made from", async () => {
    const user = userEvent.setup();
    const { onChange } = renderPanel(
      { linkUrl: "https://example.com", linkLabel: "Ticket", linkKind: "provider_issue" },
      { canEdit: true },
    );
    await user.click(screen.getByRole("button", { name: "Edit link" }));
    await user.click(await screen.findByRole("button", { name: "Remove" }));
    expect(onChange).toHaveBeenCalledWith({ linkUrl: null, linkLabel: null });
  });
});

describe("a query's Linear issue", () => {
  const linearIssue = { identifier: "ENG-7", url: "https://linear.app/i/ENG-7" };
  const sendButton = () => screen.queryByRole("button", { name: "Send to Linear" });

  it("links to the issue instead of offering to make another", () => {
    renderPanel({ status: "open", canSendToIssueTracker: true, linearIssue });
    expect(screen.getByRole("link", { name: "Linear ENG-7" })).toHaveAttribute(
      "href",
      linearIssue.url,
    );
    expect(sendButton()).not.toBeInTheDocument();
  });

  it.each([
    ["the person may not", { status: "open", canSendToIssueTracker: false }],
    ["the query is resolved", { status: "resolved", canSendToIssueTracker: true }],
  ])("does not offer to send when %s", (_, changes) => {
    renderPanel(changes);
    expect(sendButton()).not.toBeInTheDocument();
  });

  it.each([
    [false, "Created"],
    [true, "Already in Linear"],
  ])("sends an open query to the chosen team (sent before: %s)", async (alreadySent, text) => {
    devTools.listLinearTeams.mockResolvedValue({
      teams: [{ id: "t1", key: "ENG", name: "Engineering" }],
    });
    devTools.createLinearQueryIssue.mockResolvedValue({ issue: linearIssue, alreadySent });
    const { change } = renderPanel({
      status: "in_progress",
      canSendToIssueTracker: true,
      linearIssue: null,
    });
    await userEvent.click(sendButton()!);
    await userEvent.click(await screen.findByText("Engineering"));

    await waitFor(() => expect(devTools.createLinearQueryIssue).toHaveBeenCalled());
    change({ linearIssue });
    const link = await screen.findByRole("link", { name: "Linear ENG-7" });
    await waitFor(() => expect(link.closest("li")).toHaveTextContent(text));
    expect(devTools.createLinearQueryIssue).toHaveBeenCalledWith("acme", {
      teamId: "t1",
      projectId: "project_1",
      queryId: issue.id,
    });
    vi.clearAllMocks();
  });

  it("says so when Linear made no issue", async () => {
    devTools.listLinearTeams.mockResolvedValue({
      teams: [{ id: "t1", key: "ENG", name: "Engineering" }],
    });
    devTools.createLinearQueryIssue.mockRejectedValue(new Error("down"));
    renderPanel({ status: "open", canSendToIssueTracker: true });
    await userEvent.click(sendButton()!);
    await userEvent.click(await screen.findByText("Engineering"));
    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't create the Linear issue");
  });
});

describe("a query's Jira issue", () => {
  const jiraIssue = { identifier: "LOC-7", url: "https://acme.atlassian.net/browse/LOC-7" };
  const sendButton = (tracker: string) =>
    screen.queryByRole("button", { name: `Send to ${tracker}` });

  it("links to the issue, and still offers Linear", () => {
    renderPanel({ status: "open", canSendToIssueTracker: true, jiraIssue });
    expect(screen.getByRole("link", { name: "Jira LOC-7" })).toHaveAttribute("href", jiraIssue.url);
    expect(sendButton("Jira")).not.toBeInTheDocument();
    expect(sendButton("Linear")).toBeInTheDocument();
  });

  it("sends an open query to the chosen project", async () => {
    devTools.listJiraProjects.mockResolvedValue({
      projects: [{ siteId: "s1", siteName: "acme", id: "10001", key: "LOC", name: "Localization" }],
    });
    devTools.createJiraQueryIssue.mockResolvedValue({ issue: jiraIssue, alreadySent: false });
    const { change } = renderPanel({ status: "open", canSendToIssueTracker: true });
    await userEvent.click(sendButton("Jira")!);
    await userEvent.click(await screen.findByText("Localization"));

    await waitFor(() => expect(devTools.createJiraQueryIssue).toHaveBeenCalled());
    change({ jiraIssue });
    const link = await screen.findByRole("link", { name: "Jira LOC-7" });
    await waitFor(() => expect(link.closest("li")).toHaveTextContent("Created"));
    expect(devTools.createJiraQueryIssue).toHaveBeenCalledWith("acme", {
      siteId: "s1",
      jiraProjectId: "10001",
      projectId: "project_1",
      queryId: issue.id,
    });
  });
});
