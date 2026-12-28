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

import { getIntlShape } from "@/lib/app-i18n/intl";
import type { NotificationEmailText } from "@/lib/notifications/notification-email-texts";

import { createEmailCopy, DEFAULT_EMAIL_READER } from "./issue-inbox-notifications-copy";
import {
  IssueInboxNotificationsEmail,
  issueInboxNotificationsPlainText,
} from "./issue-inbox-notifications-email";
import { sampleNotifications, withOwnText } from "./own-email-text";

const copy = createEmailCopy(DEFAULT_EMAIL_READER);
const samples = sampleNotifications("job_assigned", getIntlShape("en"), {
  actionHref: "https://app.example/org/acme/inbox",
  now: new Date("2026-12-24T03:00:00Z"),
});

function emailOf(text: NotificationEmailText | null, count: 1 | 2) {
  const notifications = samples.slice(0, count).map((item) =>
    withOwnText(item, {
      text,
      copy,
      recipient: "Maya",
      project: "Online shop",
      workspace: "Northwind",
    }),
  );
  return {
    subject: copy.subject(notifications),
    props: {
      notifications,
      workspaceName: "Northwind",
      inboxUrl: "https://app.example/org/acme/inbox",
      inboxLabel: "Open your Inbox",
      unsubscribeUrl: "https://app.example/unsubscribe",
      imagesUrl: "https://app.example/images/email",
    },
  };
}

describe("a workspace's own words in a notification email", () => {
  it("fills in the subject and the message, and keeps the details, button and unsubscribe link", async () => {
    const { subject, props } = emailOf(
      { subject: "{{ title }} is yours", message: "Hi {{recipient}},\nit is due {{due}}." },
      1,
    );
    expect(subject).toBe("Checkout page is yours");
    const text = issueInboxNotificationsPlainText(props);
    expect(text).toMatch(/Hi Maya,\nit is due .*Dec/);
    expect(text).toContain("1,240 words");
    const html = await render(IssueInboxNotificationsEmail(props));
    expect(html).toContain("Hi Maya,");
    expect(html).toContain("https://app.example/unsubscribe");
  });

  it.each([
    [1240, "1,240 words"],
    [1, "1 word"],
    [0, "0 words"],
    // An image, or a job of another TMS.
    [null, "no word count"],
  ])("fills in a word count of %s as %s", (wordCount, words) => {
    const own = withOwnText(
      { ...samples[0], wordCount },
      {
        text: { subject: "{{title}}: {{words}}", message: "" },
        copy,
        recipient: "Maya",
        project: null,
        workspace: "Northwind",
      },
    );
    expect(own.ownText?.subject).toBe(`Checkout page: ${words}`);
  });

  it("writes the word count in the reader's language", () => {
    const german = createEmailCopy({ ...DEFAULT_EMAIL_READER, locale: "de-DE" });
    expect(german.words(samples[0])).toBe("1.240 Wörter");
  });

  it("keeps our words for a text that is left blank", () => {
    const ours = emailOf(null, 1);
    const own = emailOf({ subject: " ", message: "Please confirm." }, 1);
    expect(own.subject).toBe(ours.subject);
    expect(issueInboxNotificationsPlainText(own.props)).toContain("Please confirm.");
  });

  it("keeps our subject for a grouped email, and says the same message once", () => {
    const { subject, props } = emailOf({ subject: "Yours", message: "Please confirm." }, 2);
    expect(subject).toBe(emailOf(null, 2).subject);
    expect(issueInboxNotificationsPlainText(props).split("Please confirm.")).toHaveLength(2);
  });

  it("shows a message that differs above each update", () => {
    const { props } = emailOf({ subject: "", message: "Start with {{title}}." }, 2);
    const text = issueInboxNotificationsPlainText(props);
    expect(text).toContain("Start with Checkout page.");
    expect(text).toContain("Start with Help center.");
  });

  it("shows tags as text, and never reads a value as another variable", async () => {
    const [item] = samples;
    const own = withOwnText(
      { ...item, issueTitle: "{{workspace}} <b>x</b>" },
      {
        text: { subject: "", message: "<img src=x> {{title}}" },
        copy,
        recipient: "Maya",
        project: null,
        workspace: "Northwind",
      },
    );
    const { props } = emailOf(null, 1);
    const html = await render(IssueInboxNotificationsEmail({ ...props, notifications: [own] }));
    expect(html).not.toContain("<img src=x>");
    expect(html).not.toContain("<b>x</b>");
    expect(own.ownText?.message).toBe("<img src=x> {{workspace}} <b>x</b>");
  });
});
