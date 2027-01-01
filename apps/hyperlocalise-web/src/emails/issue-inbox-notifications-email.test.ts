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

import { createEmailCopy } from "./issue-inbox-notifications-copy";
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
    notifications,
    workspaceName: "Northwind",
    inboxUrl: "https://app.example/org/acme/inbox",
    inboxLabel: "Open your Inbox",
    unsubscribeUrl: "https://app.example/org/acme/settings/account#notifications",
    imagesUrl: "https://app.example/images/email",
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

    expect(html).toContain("1 new QA error");
    expect(html).not.toContain("1 new QA errors");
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

      expect(html).toContain("Sent back by Riley Reviewer");
      expect(html).toContain("Open the string");
      expect(html).toContain("Use the formal greeting.");
    },
  );

  it.each(["comment", "comment_resolved", "mentioned"] as const)(
    "names the string of a %s that is about its reader's task",
    async (type) => {
      const item = qaItem({ type, subjectKind: "job", issueTitle: "checkout.cta" });
      const html = await render(IssueInboxNotificationsEmail(props([item])));

      expect(html).toContain("Open the string");
      expect(html).not.toContain("the query");
    },
  );

  it.each(["comment", "mentioned"] as const)("names the job of a %s on it", async (type) => {
    const item = qaItem({
      type,
      subjectKind: "job",
      isJobComment: true,
      issueTitle: "Translate checkout.json",
    });
    const html = await render(IssueInboxNotificationsEmail(props([item])));

    expect(html).toContain("Open the job");
    expect(html).not.toContain("the string");
    expect(html).not.toContain("the query");
  });

  it.each([
    [1, "The source text of an approved string changed."],
    [12, "The source text of 12 approved strings changed."],
  ])("counts %d strings whose source text changed", async (stringCount, summary) => {
    const item = qaItem({ type: "source_changed", subjectKind: "strings", stringCount });
    expect(await render(IssueInboxNotificationsEmail(props([item])))).toContain(summary);
  });

  it.each([
    [1, "1 term to review"],
    [4, "4 terms to review"],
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
    [
      { type: "auto_topup_failed", autoTopupFailure: "monthly_limit" },
      "Auto top-up reached its monthly limit",
    ],
    [{ type: "auto_topup_failed" }, "Couldn't buy more AI credit."],
    [
      { type: "plan_change_requested", planFeatureId: "queries-board", actorName: "Lena Fischer" },
      "Lena Fischer asks for Queries. Open Billing to change your plan.",
    ],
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
    expect(html).toContain("Riley Reviewer answered your query");
    expect(html).toContain("Read the answer");
    expect(html).toContain("Yes, on the home page.");
    expect(issueInboxNotificationsPlainText(props([item]))).toContain(
      "Query Is this a greeting?\n- Riley Reviewer answered your query\n",
    );
  });
});

describe("issue inbox notifications email declined tasks", () => {
  const declined = qaItem({
    type: "job_declined",
    issueLabel: "Job",
    issueTitle: "Proofread the cart",
    actorName: "Ana Ruiz",
    errorsChange: null,
  });

  it("says who declined and why", () => {
    const text = issueInboxNotificationsPlainText(
      props([{ ...declined, excerpt: "On holiday until Monday" }]),
    );
    expect(text).toContain("Proofread the cart");
    expect(text).toContain("Ana Ruiz declined this job: On holiday until Monday");
  });

  it("asks for someone else when no reason was given", () => {
    expect(issueInboxNotificationsPlainText(props([declined]))).toContain(
      "Ana Ruiz declined this job. Give it to someone else.",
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

describe("issue inbox notifications email subject and reader", () => {
  const task = qaItem({
    type: "job_assigned",
    subjectKind: "job",
    issueTitle: "Proofread the cart",
  });
  const subjectOf = (...items: EmailNotificationItem[]) => createEmailCopy().subject(items);

  it("names what one notification is about, and counts several", () => {
    expect(subjectOf(task)).toBe("New job for you: Proofread the cart");
    expect(
      subjectOf(qaItem({ type: "sent_back", issueTitle: "checkout.cta", actorName: "Riley" })),
    ).toBe("Riley sent a string back to you: checkout.cta");
    expect(subjectOf(task, qaItem({}))).toBe("2 updates");
  });

  it("keeps a long title of several lines to one short line, without cutting a character in two", () => {
    const subject = subjectOf({ ...task, issueTitle: `Is this\r\na greeting? ${"👩‍👩‍👧".repeat(90)}` });
    expect(subject).toMatch(/^New job for you: Is this a greeting\? (👩‍👩‍👧)+…$/u);
  });

  it("does not read braces or tags in a title as part of the message", () => {
    expect(subjectOf({ ...task, issueTitle: "{count} <b>items</b>" })).toBe(
      "New job for you: {count} <b>items</b>",
    );
  });

  it("says how many words a new task is and when it is due, as far as is known", async () => {
    const dueAt = "2026-12-28T17:00:00Z";
    const sized = { ...task, wordCount: 1240, dueAt };
    expect(issueInboxNotificationsPlainText(props([sized]))).toContain(
      "- You were given a new job.\n  1,240 words, due Dec 28, 5:00 PM UTC\n",
    );
    const { detail } = createEmailCopy();
    expect(detail({ ...task, wordCount: 1 })).toBe("1 word");
    expect(detail({ ...task, dueAt })).toBe("Due Dec 28, 5:00 PM UTC");
    expect(detail(task)).toBeNull();
    expect(detail({ ...sized, type: "job_completed" })).toBeNull();
  });

  it("writes dates in the reader's language, time zone and clock", async () => {
    const item = qaItem({ type: "job_due_changed", dueAt: "2026-12-28T17:00:00Z" });
    const email = {
      ...props([item]),
      reader: { locale: "de-DE", timeZone: "Europe/Berlin", hourCycle: "h23" },
    } as const;
    expect(issueInboxNotificationsPlainText(email)).toContain("28. Dez., 18:00 MEZ");
    expect(await render(IssueInboxNotificationsEmail(email))).toContain('lang="de-DE"');
  });
});

describe("issue inbox notifications email facts", () => {
  const now = new Date("2026-12-28T09:00:00Z");
  const job = qaItem({
    type: "job_assigned",
    subjectKind: "job",
    groupKey: "job:1",
    issueTitle: "Proofread the cart",
    projectName: "Online shop",
    targetLocales: ["fr-FR"],
    wordCount: 1240,
    dueAt: "2026-12-29T16:00:00Z",
    actorName: "Mina Chen",
  });
  const htmlOf = async (
    items: EmailNotificationItem[],
    more: Partial<IssueInboxNotificationsEmailProps> = {},
  ) =>
    (await render(IssueInboxNotificationsEmail({ ...props(items), now, ...more })))
      .replaceAll("\u202f", " ")
      .replaceAll("<!-- -->", "");

  it("gives one job its language, project, words, due date and sender", async () => {
    const html = await htmlOf([job], {
      reader: { locale: "en", timeZone: "Europe/Paris", hourCycle: "h12" },
    });
    for (const words of [
      "New job",
      "/flags/fr.png",
      "French (France)",
      "Online shop",
      "1,240",
      "Tomorrow, Dec 29, 5:00 PM<",
      "Mina Chen",
      "Open the job",
      "because the job was given to you",
    ]) {
      expect(html).toContain(words);
    }
    expect(html).toContain(`href="${job.actionHref}"`);
  });

  it("names the zone of a date only for a reader who never picked one", async () => {
    expect(await htmlOf([job])).toContain("Tomorrow, Dec 29, 4:00 PM UTC");
  });

  it("counts the languages after the fourth, and shows letters where there is no flag", async () => {
    const targetLocales = ["ar", "de-DE", "es-ES", "ja-JP", "fr-FR", "it-IT"];
    const html = await htmlOf([{ ...job, targetLocales }]);
    expect(html).toContain(">AR</span>");
    expect(html).toContain("2 more");
    expect(html).not.toContain("Italian");
  });

  it("does not claim to know who sent a job from nobody in particular", async () => {
    expect(await htmlOf([{ ...job, actorName: "Someone" }])).not.toContain("Someone");
  });

  it("puts what needs the reader first, the late one on top, and says so in the subject", async () => {
    const at = (id: string, more: Partial<EmailNotificationItem>) =>
      qaItem({ id, groupKey: id, subjectKind: "job", ...more });
    const items = [
      at("done", { type: "job_completed", issueTitle: "Finished job" }),
      at("back", { type: "sent_back", issueTitle: "checkout.cta" }),
      at("late", { type: "job_overdue", issueTitle: "Late job", dueAt: "2026-12-27T16:00:00Z" }),
    ];
    const html = await htmlOf(items);
    const order = ["2 things need you, 1 is late", "Late job", "checkout.cta", "Finished job"];
    const places = order.map((words) => html.lastIndexOf(words));
    expect(places).toEqual(places.toSorted((a, b) => a - b));
    expect(places).not.toContain(-1);
    expect(createEmailCopy().subject(items, now)).toBe(order[0]);
  });

  it("keeps only the newest update about when a job is due", async () => {
    const due = { subjectKind: "job", groupKey: "job:1", dueAt: "2026-12-27T16:00:00Z" } as const;
    const html = await htmlOf([
      qaItem({ id: "soon", type: "job_due_soon", ...due }),
      qaItem({ id: "over", type: "job_overdue", ...due }),
    ]);
    expect(html).toContain("Overdue");
    expect(html).not.toContain("Due soon");
  });
});
