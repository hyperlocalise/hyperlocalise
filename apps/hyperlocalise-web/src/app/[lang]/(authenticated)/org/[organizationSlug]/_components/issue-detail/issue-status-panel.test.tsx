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

import { cleanup, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { IntlProvider } from "react-intl";
import { describe, expect, it, vi } from "vite-plus/test";

import type { GoSvcIssueSheetIssue } from "@/lib/go-svc/go-svc-client.types";

import { issueSheetIssuesFixture } from "../../projects/[projectId]/issue-sheet/_components/issue-sheet.fixture";
import { IssueStatusPanel } from "./issue-status-panel";
import type { IssueCommentAgentReply } from "./use-issue-comments";
import type { IssueRelationship } from "./use-issue-relationships-query";

vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));

const issue = {
  ...issueSheetIssuesFixture[0]!,
  translationKeyId: null,
  linkedCommentId: null,
  linkedAgentRunId: null,
} satisfies GoSvcIssueSheetIssue;

function relationship(
  id: string,
  presentedKind: IssueRelationship["presentedKind"],
  status: string,
): IssueRelationship {
  return {
    id,
    presentedKind,
    otherIssue: { issueId: `issue_${id}`, projectId: "project_1", title: `Query ${id}`, status },
    createdAt: "2026-06-07T12:00:00.000Z",
  };
}

function renderPanel(
  changes: Partial<GoSvcIssueSheetIssue> = {},
  relationships: IssueRelationship[] = [],
  canEdit = false,
  contentEditorHref: string | null = null,
  agentReply: IssueCommentAgentReply | null = null,
) {
  render(
    <IntlProvider locale="en" messages={{}} onError={() => {}}>
      <IssueStatusPanel
        organizationSlug="acme"
        issue={{ ...issue, ...changes }}
        contentEditorHref={contentEditorHref}
        externalLink={null}
        relationships={relationships}
        agentReply={agentReply}
        members={[]}
        membersLoading={false}
        canEdit={canEdit}
        disabled={false}
        onChange={() => {}}
      />
    </IntlProvider>,
  );
  return (label: string) =>
    screen.getByText(label).closest<HTMLElement>("[data-slot=status-panel-row]")!;
}

describe("the status panel of a query", () => {
  it("lists only the open queries that block this one", () => {
    const row = renderPanel({}, [
      relationship("a", "blocked_by", "open"),
      relationship("b", "blocked_by", "resolved"),
      relationship("c", "related", "open"),
    ]);

    expect(row("Relationships").textContent).toContain("Blocked by 1");
    const links = within(row("Relationships")).getAllByRole("link");
    expect(links.map((link) => link.textContent)).toEqual(["Query a"]);
  });

  it("only counts relationships when nothing blocks the query", () => {
    const row = renderPanel({}, [relationship("b", "blocked_by", "resolved")]);
    expect(row("Relationships").dataset.status).toBe("finished");
    expect(within(row("Relationships")).queryByRole("link")).toBeNull();
  });

  it("settles the assignee once the query is closed", () => {
    const row = renderPanel({ status: "resolved" });
    expect(row("Assignee").dataset.status).toBe("finished");
  });

  it("says when nobody is assigned and no string is linked", () => {
    const row = renderPanel({
      assignee: null,
      assigneeUserId: null,
      key: null,
      segmentId: null,
      translationKeyId: null,
    });
    expect(within(row("Assignee")).getByRole("img", { name: "Nobody is assigned" })).toBeTruthy();
    expect(row("No string linked").dataset.status).toBe("waiting");
  });

  it("opens the string in the Content Editor from the string's own row", () => {
    const row = renderPanel({}, [], false, "/editor");
    const link = within(row(issue.key!)).getByRole("link", { name: "Open in editor" });
    expect(link.getAttribute("href")).toBe("/editor");
  });

  it("offers the editor for a query about a whole file", () => {
    const row = renderPanel(
      { key: null, segmentId: null, translationKeyId: null, sourcePath: "messages/home.json" },
      [],
      false,
      "/editor",
    );
    expect(within(row("home.json")).getByRole("link", { name: "Open in editor" })).toBeTruthy();
  });

  it("shows the agent only when someone asked it, and settles once it replied", () => {
    renderPanel();
    expect(screen.queryByText("Agent")).toBeNull();
    cleanup();

    const reply = { errorCode: null, replyCommentId: null };
    let row = renderPanel({}, [], false, null, { ...reply, status: "running" });
    expect(row("Agent").dataset.status).toBe("working");
    expect(row("Agent").textContent).toContain("Finding context");
    cleanup();

    row = renderPanel({}, [], false, null, {
      ...reply,
      status: "done",
      replyCommentId: "comment_2",
    });
    expect(row("Agent").dataset.status).toBe("finished");
    expect(within(row("Agent")).getByRole("img", { name: "Replied in the comments" })).toBeTruthy();
  });

  it("offers the status and assignee controls to someone who may change them", () => {
    renderPanel({}, [], true);
    expect(screen.getByRole("combobox", { name: "Status" })).toBeTruthy();
    expect(screen.getByRole("button", { name: /assignee/i })).toBeTruthy();
  });
});
