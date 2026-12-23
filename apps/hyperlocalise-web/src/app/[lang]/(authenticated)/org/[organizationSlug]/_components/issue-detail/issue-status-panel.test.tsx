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
import { cleanup, render, screen, within } from "@testing-library/react";
import type { ComponentProps } from "react";
import userEvent from "@testing-library/user-event";
import { IntlProvider } from "react-intl";
import { describe, expect, it, vi } from "vite-plus/test";

import type { GoSvcIssueSheetIssue } from "@/lib/go-svc/go-svc-client.types";

import { issueSheetIssuesFixture } from "../../projects/[projectId]/issue-sheet/_components/issue-sheet.fixture";
import { IssueStatusPanel } from "./issue-status-panel";

vi.mock("@/lib/go-svc/use-go-svc-client", () => ({
  useGoSvcClient: () => ({ client: {}, loading: false }),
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
  props: Partial<ComponentProps<typeof IssueStatusPanel>> = {},
) {
  const onChange = vi.fn();
  render(
    <IntlProvider locale="en" messages={{}} onError={() => {}}>
      <QueryClientProvider client={new QueryClient()}>
        <IssueStatusPanel
          organizationSlug="acme"
          projectId="project_1"
          issue={{ ...issue, ...changes }}
          contentEditorHref={null}
          agentReply={null}
          members={[]}
          membersLoading={false}
          canEdit={false}
          disabled={false}
          onChange={onChange}
          {...props}
        />
      </QueryClientProvider>
    </IntlProvider>,
  );
  const row = (label: string) =>
    screen.getByText(label).closest<HTMLElement>("[data-slot=status-panel-row]")!;
  return { row, onChange };
}

const NOT_LINKED = { key: null, segmentId: null, translationKeyId: null, sourcePath: null };
const REPLY = { errorCode: null, replyCommentId: null, askedInCommentId: "comment_1" };

describe("the status panel of a query", () => {
  it("settles the assignee once the query is closed", () => {
    const { row } = renderPanel({ status: "resolved" });
    expect(row("Assignee").dataset.status).toBe("finished");
  });

  it("says when nobody is assigned and no string is linked", () => {
    const { row } = renderPanel({ assignee: null, assigneeUserId: null, ...NOT_LINKED });
    expect(within(row("Assignee")).getByRole("img", { name: "Nobody is assigned" })).toBeTruthy();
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

  it("shows the agent only when someone asked it or may ask it", async () => {
    const user = userEvent.setup();
    renderPanel();
    expect(screen.queryByText("Agent")).toBeNull();
    cleanup();

    const onAskAgent = vi.fn();
    renderPanel({}, { onAskAgent });
    await user.click(screen.getByRole("button", { name: "Ask for context" }));
    expect(onAskAgent).toHaveBeenCalledOnce();
    cleanup();

    const working = renderPanel({}, { onAskAgent, agentReply: { ...REPLY, status: "running" } });
    expect(working.row("Agent").dataset.status).toBe("working");
    expect(working.row("Agent").textContent).toContain("Finding context");
    expect(within(working.row("Agent")).queryByRole("button")).toBeNull();
    cleanup();

    const done = renderPanel(
      {},
      { onAskAgent, agentReply: { ...REPLY, status: "done", replyCommentId: "comment_2" } },
    );
    expect(done.row("Agent").dataset.status).toBe("finished");
    expect(
      within(done.row("Agent")).getByRole("img", { name: "Replied in the comments" }),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "Ask again" })).toBeTruthy();
    cleanup();

    renderPanel({}, { onAskAgent, agentReply: { ...REPLY, status: "failed" } });
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
  });

  it("offers every row's control to someone who may change them", async () => {
    const { onChange } = renderPanel({ segmentId: "segment_1" }, { canEdit: true });
    expect(screen.getByRole("combobox", { name: "Status" })).toBeTruthy();
    expect(screen.getByRole("button", { name: /assignee/i })).toBeTruthy();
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
