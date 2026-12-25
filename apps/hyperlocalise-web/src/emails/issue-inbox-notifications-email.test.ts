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
import { render } from "@react-email/render";
import { describe, expect, it } from "vite-plus/test";

import {
  IssueInboxNotificationsEmail,
  issueInboxNotificationsPlainText,
  type EmailNotificationItem,
  type IssueInboxNotificationsEmailProps,
} from "./issue-inbox-notifications-email";

function qaItem(overrides: Partial<EmailNotificationItem>): EmailNotificationItem {
  return {
    id: "notification-1",
    type: "qa_errors_increased",
    issueId: null,
    issueTitle: "Checkout",
    issueLabel: "QA",
    actorName: "Someone",
    actorInitials: "SO",
    actionHref: "https://app.example/org/acme/inbox/notifications/notification-1",
    errorsChange: 3,
    ...overrides,
  };
}

function props(notifications: EmailNotificationItem[]): IssueInboxNotificationsEmailProps {
  return {
    unreadCount: notifications.length,
    notifications,
    inboxUrl: "https://app.example/org/acme/inbox",
    unsubscribeUrl: "https://app.example/org/acme/settings/account#notifications",
    brandLogoUrl: "https://app.example/logo.png",
  };
}

describe("issue inbox notifications email QA alerts", () => {
  it("summarises QA alerts per project without an actor", () => {
    const text = issueInboxNotificationsPlainText(
      props([
        qaItem({}),
        qaItem({
          id: "notification-2",
          type: "qa_scan_failed",
          issueTitle: "Marketing site",
          errorsChange: null,
        }),
      ]),
    );

    expect(text).toContain("QA Checkout\n- 3 new QA errors since the previous scan");
    expect(text).toContain(
      "QA Marketing site\n- QA scan failed. Results may be out of date until a scan completes.",
    );
    expect(text).not.toContain("Someone");
  });

  it("uses the singular for one new error and links the alert in HTML", async () => {
    const item = qaItem({ errorsChange: 1 });
    const html = await render(IssueInboxNotificationsEmail(props([item])));

    expect(html).toContain("1 new QA error since the previous scan");
    expect(html).toContain(item.actionHref);
  });
});

describe("issue inbox notifications email strings sent back", () => {
  // Someone in a vendor team is told about their task, which is the only way they open the string.
  it.each(["string", "job"] as const)(
    "names the string when it is about a %s",
    async (subjectKind) => {
      const item = qaItem({
        type: "sent_back",
        subjectKind,
        issueTitle: "checkout.cta",
        actorName: "Riley Reviewer",
        excerpt: "Use the formal greeting.",
      });
      const html = await render(IssueInboxNotificationsEmail(props([item])));

      expect(html).toContain("the string");
      expect(html).not.toContain("the issue");
      expect(html).toContain("Use the formal greeting.");
    },
  );

  it.each(["comment", "mentioned"] as const)(
    "names the string of a %s that is about its reader's task",
    async (type) => {
      const item = qaItem({ type, subjectKind: "job", issueTitle: "checkout.cta" });
      const html = await render(IssueInboxNotificationsEmail(props([item])));

      expect(html).toContain("the string");
      expect(html).not.toContain("the issue");
    },
  );

  it.each([
    [1, "The source text of an approved string changed."],
    [12, "The source text of 12 approved strings changed."],
  ])("counts %d strings whose source text changed", async (stringCount, summary) => {
    const item = qaItem({ type: "source_changed", subjectKind: "strings", stringCount });
    expect(await render(IssueInboxNotificationsEmail(props([item])))).toContain(summary);
  });

  it.each([
    [1, "1 proposed term waits for your review."],
    [4, "4 proposed terms wait for your review."],
  ])("counts %d glossary terms to review", async (proposalCount, summary) => {
    const item = qaItem({
      type: "glossary_proposals_waiting",
      subjectKind: "glossary",
      proposalCount,
    });
    expect(await render(IssueInboxNotificationsEmail(props([item])))).toContain(summary);
  });

  it("says that a run failed", async () => {
    const item = qaItem({ type: "run_failed", subjectKind: "run", issueLabel: "Workflow" });
    expect(await render(IssueInboxNotificationsEmail(props([item])))).toContain(
      "The latest run failed.",
    );
  });

  it.each([
    [
      { type: "project_due_soon", dueAt: "2026-12-28T17:00:00Z", openJobCount: 12 },
      "This project is due Dec 28, 5:00 PM UTC, and 12 jobs are still open.",
    ],
    [
      { type: "project_overdue", dueAt: "2026-12-21T17:00:00Z", openJobCount: 1 },
      "This project was due Dec 21, 5:00 PM UTC, and 1 job is still open.",
    ],
    [{ type: "ai_credit_low" }, "Less than 20% of this workspace's AI credit is left"],
    [{ type: "ai_credit_used_up" }, "This workspace has used all of its AI credit"],
    [{ type: "webhook_stopped" }, "this webhook was switched off"],
    [{ type: "content_sync_failed" }, "The latest sync failed"],
  ] as const)("says what happened for %j", (item, words) => {
    // Intl puts a narrow no-break space before "PM".
    const text = issueInboxNotificationsPlainText(props([qaItem(item)])).replaceAll("\u202f", " ");
    expect(text).toContain(words);
    expect(text).not.toContain("Someone");
  });

  it("says a query was answered, with the answer", async () => {
    const item = qaItem({
      type: "query_answered",
      subjectKind: "job",
      issueLabel: "Query",
      issueTitle: "Is this a greeting?",
      actorName: "Riley Reviewer",
      excerpt: "Yes, on the home page.",
    });
    const html = await render(IssueInboxNotificationsEmail(props([item])));
    expect(html).toContain("answered your query");
    expect(html).not.toContain("the issue");
    expect(html).toContain("Yes, on the home page.");
    expect(issueInboxNotificationsPlainText(props([item]))).toContain(
      "Query Is this a greeting?\n- Riley Reviewer answered your query\n",
    );
  });
});

describe("issue inbox notifications email declined tasks", () => {
  const declined = qaItem({
    type: "job_declined",
    issueLabel: "Task",
    issueTitle: "Proofread the cart",
    actorName: "Ana Ruiz",
    errorsChange: null,
  });

  it("says who declined and why", () => {
    const text = issueInboxNotificationsPlainText(
      props([{ ...declined, excerpt: "On holiday until Monday" }]),
    );
    expect(text).toContain("Proofread the cart");
    expect(text).toContain("Ana Ruiz declined this task: On holiday until Monday");
  });

  it("asks for someone else when no reason was given", () => {
    expect(issueInboxNotificationsPlainText(props([declined]))).toContain(
      "Ana Ruiz declined this task. Give it to someone else.",
    );
  });
});

describe("issue inbox notifications email approval requests", () => {
  it("names the workflow and says until when it waits", () => {
    const approval = qaItem({
      type: "approval_requested",
      subjectKind: "approval",
      issueLabel: "Approval",
      issueTitle: "Publish the spring campaign",
      dueAt: "2026-12-25T17:00:00Z",
      errorsChange: null,
    });
    const text = issueInboxNotificationsPlainText(props([approval]));
    expect(text).toContain(
      "Approval Publish the spring campaign\n- This workflow is waiting for your approval. Decide by Dec 25, 5:00 PM UTC",
    );
    expect(
      issueInboxNotificationsPlainText(props([{ ...approval, type: "approval_due_soon" }])),
    ).toContain("This workflow is still waiting for your approval.");
  });
});
