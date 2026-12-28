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
import { eq } from "drizzle-orm";
import { Resend } from "resend";

import {
  createEmailCopy,
  DEFAULT_EMAIL_READER,
  openInboxLabel,
  type EmailReader,
} from "@/emails/issue-inbox-notifications-copy";
import {
  IssueInboxNotificationsEmail,
  issueInboxNotificationsPlainText,
} from "@/emails/issue-inbox-notifications-email";
import { sampleNotifications, sampleProjectName, withOwnText } from "@/emails/own-email-text";
import { getIntlShape } from "@/lib/app-i18n/intl";
import { normalizeAppLocale } from "@/lib/app-i18n/locales";
import { db, schema } from "@/lib/database/client";
import type { IssueNotificationType } from "@/lib/database/schema/issue-sheet";
import { env } from "@/lib/env";
import { err, ok, type Result } from "@/lib/primitives/result/results";
import {
  emailImagesUrl,
  unsubscribeUrl,
} from "@/lib/projects/issue-sheet/issue-notification-email-service";
import { inboxUrl, knownTimeZone } from "@/lib/projects/issue-sheet/issue-notification-rows";

import {
  EVERY_LANGUAGE,
  type NotificationEmailLocale,
  type NotificationEmailText,
} from "./notification-email-texts";

type Draft = NotificationEmailText & {
  type: IssueNotificationType;
  locale: NotificationEmailLocale;
};
type Manager = { userId: string; email: string };
type Workspace = { slug: string; name: string };

/** A draft as the email it becomes, about made-up work and addressed to the person writing it. */
export async function renderSampleNotificationEmail({
  draft,
  layout,
  manager,
  workspace,
  now = new Date(),
}: {
  draft: Draft;
  layout: "single" | "grouped";
  manager: Manager;
  workspace: Workspace;
  now?: Date;
}) {
  const [person] = await db
    .select({
      firstName: schema.users.firstName,
      locale: schema.userPreferences.locale,
      timeZone: schema.userPreferences.timezone,
      hourCycle: schema.userPreferences.hourCycle,
    })
    .from(schema.users)
    .leftJoin(schema.userPreferences, eq(schema.userPreferences.userId, schema.users.id))
    .where(eq(schema.users.id, manager.userId))
    .limit(1);
  const reader: EmailReader = {
    locale:
      draft.locale === EVERY_LANGUAGE
        ? (normalizeAppLocale(person?.locale ?? "") ?? DEFAULT_EMAIL_READER.locale)
        : draft.locale,
    timeZone: knownTimeZone(person?.timeZone ?? null),
    hourCycle: person?.hourCycle ?? DEFAULT_EMAIL_READER.hourCycle,
  };
  const intl = getIntlShape(reader.locale);
  const copy = createEmailCopy(reader);
  const inbox = inboxUrl(workspace.slug);
  const samples = sampleNotifications(draft.type, intl, { actionHref: inbox, now });
  const shown = layout === "single" ? samples.slice(0, 1) : samples;
  const props = {
    notifications: shown.map((item) =>
      withOwnText(item, {
        text: draft,
        copy,
        recipient: person?.firstName?.trim() || manager.email,
        project: sampleProjectName(intl),
        workspace: workspace.name,
      }),
    ),
    workspaceName: workspace.name,
    now,
    reader,
    inboxUrl: inbox,
    inboxLabel: openInboxLabel(intl),
    unsubscribeUrl: unsubscribeUrl(workspace.slug),
    imagesUrl: emailImagesUrl(),
  };
  return {
    subject: copy.subject(props.notifications, now),
    /** Our own subject, for a field that is left blank. */
    standardSubject: copy.subject(samples.slice(0, 1)),
    html: await render(IssueInboxNotificationsEmail(props)),
    text: issueInboxNotificationsPlainText(props),
  };
}

type SendError = { code: "email_not_configured" | "email_not_sent" };

/** Sends a draft to the person writing it, and to nobody else. */
export async function sendTestNotificationEmail(input: {
  draft: Draft;
  manager: Manager;
  workspace: Workspace;
}): Promise<Result<{ to: string }, SendError>> {
  if (!env.RESEND_API_KEY || !env.RESEND_FROM_ADDRESS) return err({ code: "email_not_configured" });
  const { subject, html, text } = await renderSampleNotificationEmail({
    ...input,
    layout: "single",
  });
  try {
    const { error } = await new Resend(env.RESEND_API_KEY).emails.send({
      from: env.RESEND_FROM_NAME
        ? `${env.RESEND_FROM_NAME} <${env.RESEND_FROM_ADDRESS}>`
        : env.RESEND_FROM_ADDRESS,
      to: [input.manager.email],
      subject,
      html,
      text,
    });
    return error ? err({ code: "email_not_sent" }) : ok({ to: input.manager.email });
  } catch {
    return err({ code: "email_not_sent" });
  }
}
