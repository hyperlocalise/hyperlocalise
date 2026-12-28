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
import { and, asc, eq, gte, inArray, isNull, lte, sql, type SQL } from "drizzle-orm";

import {
  createEmailCopy,
  openInboxLabel,
  type EmailCopy,
} from "@/emails/issue-inbox-notifications-copy";
import type { EmailNotificationItem } from "@/emails/issue-inbox-notifications-email";
import {
  arrangeNotifications,
  LANGUAGES_IN_LIST,
  NOTIFICATION_ICONS,
  showsDueDate,
  visibleLanguages,
} from "@/emails/notification-looks";
import { toneOfIcon } from "@/emails/parts/email-icons";
import { sendSlackDirectMessage, type SlackUpdate } from "@/lib/agents/slack/direct-messages";
import { getSlackBotTokenForOrganization } from "@/lib/agents/slack/post-channel-message";
import { slackLanguage } from "@/lib/agents/slack/slack-look";
import { getIntlShape } from "@/lib/app-i18n/intl";
import { db, schema } from "@/lib/database/client";
import { DEFAULT_SLACK_OFF } from "@/lib/database/schema/issue-sheet";
import { createLogger } from "@/lib/log";
import { mapWithConcurrency } from "@/lib/primitives/map-with-concurrency/map-with-concurrency";
import { isErr } from "@/lib/primitives/result/results";
import { membershipIsNotVendor } from "@/lib/workos/vendor-membership";

import {
  emailReader,
  inboxUrl,
  loadNotificationRows,
  partitionByChoice,
  partitionByProjectAccess,
  toEmailItem,
  type NotificationRow,
} from "./issue-notification-rows";

const logger = createLogger("issue-notification-slack-service");

const RECIPIENT_CONCURRENCY = 5;
/** More updates than this go out as several messages. */
const MESSAGE_CAP = 20;
const SWEEP_CAP = 200;
/** The sweep leaves the newest ones to the request that made them. */
const SWEEP_MIN_AGE_MS = 5 * 60 * 1000;
/** After a day a message that Slack kept refusing is old news. */
const SWEEP_MAX_AGE_MS = 24 * 60 * 60 * 1000;

const notifications = schema.issueNotifications;
const connections = schema.userSlackConnections;

/** Unread notifications that were not sent yet, of people who get them in Slack. */
async function findUnsent(where: SQL | undefined, limit?: number) {
  const query = db
    .select({ id: notifications.id, slackUserId: connections.slackUserId })
    .from(notifications)
    .innerJoin(
      connections,
      and(
        eq(connections.userId, notifications.recipientUserId),
        eq(connections.organizationId, notifications.organizationId),
        lte(connections.createdAt, notifications.createdAt),
      ),
    )
    .innerJoin(
      schema.connectors,
      and(
        eq(schema.connectors.organizationId, connections.organizationId),
        eq(schema.connectors.kind, "slack"),
        eq(schema.connectors.enabled, true),
        sql`${schema.connectors.config}->>'teamId' = ${connections.slackTeamId}`,
      ),
    )
    // Someone who left the workspace, or became a vendor there, hears nothing more in its Slack.
    .innerJoin(
      schema.organizationMemberships,
      and(
        eq(schema.organizationMemberships.organizationId, connections.organizationId),
        eq(schema.organizationMemberships.userId, connections.userId),
        membershipIsNotVendor,
      ),
    )
    .where(and(where, isNull(notifications.readAt), isNull(notifications.slackedAt)))
    .orderBy(asc(notifications.createdAt));
  return limit === undefined ? query : query.limit(limit);
}

/** Takes notifications, so that no other run sends them too. Answers the ones it got. */
async function claim(ids: string[]): Promise<Set<string>> {
  if (ids.length === 0) return new Set();
  const claimed = await db
    .update(notifications)
    .set({ slackedAt: new Date() })
    .where(and(inArray(notifications.id, ids), isNull(notifications.slackedAt)))
    .returning({ id: notifications.id });
  return new Set(claimed.map(({ id }) => id));
}

/** The same status, facts and words as in the notification email. */
function toSlackUpdate(item: EmailNotificationItem, copy: EmailCopy): SlackUpdate {
  const { shown, hidden } = visibleLanguages(item, LANGUAGES_IN_LIST);
  const isAboutProject = item.subjectKind === "project" || item.subjectKind === "qa";
  return {
    status: { tone: toneOfIcon(NOTIFICATION_ICONS[item.type]), text: copy.status(item) },
    title: item.issueTitle,
    url: item.actionHref,
    facts: [
      showsDueDate(item) ? copy.dueOn(item.dueAt!) : null,
      ...shown.map((locale) => slackLanguage(locale, copy.locale)),
      hidden > 0 ? copy.more(hidden) : null,
      item.wordCount ? copy.words(item) : null,
      isAboutProject ? null : item.projectName,
    ].filter((fact) => fact != null),
    quote: item.excerpt,
  };
}

export class IssueNotificationSlackService {
  /** Sends new notifications. A failure is logged and left to the sweep, and never thrown. */
  async scheduleDelivery(notificationIds: string[]): Promise<void> {
    if (notificationIds.length === 0) return;
    try {
      await this.deliver(await findUnsent(inArray(notifications.id, notificationIds)));
    } catch (error) {
      logger.warn(
        {
          count: notificationIds.length,
          errorName: error instanceof Error ? error.name : "unknown",
        },
        "slack notification delivery failed",
      );
    }
  }

  /** Sends what Slack refused before, or what no request sent. */
  async runSweep(now = new Date()): Promise<{ slackMessagesSent: number }> {
    const unsent = await findUnsent(
      and(
        gte(notifications.createdAt, new Date(now.getTime() - SWEEP_MAX_AGE_MS)),
        lte(notifications.createdAt, new Date(now.getTime() - SWEEP_MIN_AGE_MS)),
      ),
      SWEEP_CAP,
    );
    return { slackMessagesSent: await this.deliver(unsent) };
  }

  private async deliver(unsent: { id: string; slackUserId: string }[]): Promise<number> {
    if (unsent.length === 0) return 0;
    const slackUserIds = new Map(unsent.map(({ id, slackUserId }) => [id, slackUserId]));
    const rows = await loadNotificationRows([...slackUserIds.keys()], db);
    const { chosen, unwantedIds } = await partitionByChoice(
      rows,
      ({ slackOff = DEFAULT_SLACK_OFF }) => slackOff,
      db,
    );
    const { accessible, inaccessible } = await partitionByProjectAccess(chosen, db);
    // Out of the way of the next sweeps, and not all sent once a group is turned on.
    await claim([...unwantedIds, ...inaccessible.map(({ id }) => id)]);

    const messages = new Map<string, NotificationRow[]>();
    accessible.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
    for (const row of accessible) {
      const person = `${row.organizationId}:${row.recipientUserId}`;
      messages.set(person, [...(messages.get(person) ?? []), row]);
    }
    let sent = 0;
    await mapWithConcurrency([...messages.values()], RECIPIENT_CONCURRENCY, async (own) => {
      for (let start = 0; start < own.length; start += MESSAGE_CAP) {
        const message = own.slice(start, start + MESSAGE_CAP);
        if (await this.send(message, slackUserIds.get(message[0]!.id)!)) sent += 1;
      }
    });
    return sent;
  }

  /** One message with the updates of one person in one workspace. */
  private async send(rows: NotificationRow[], slackUserId: string): Promise<boolean> {
    const { organizationId, organizationSlug, recipientUserId } = rows[0]!;
    const botToken = organizationSlug && (await getSlackBotTokenForOrganization(organizationId));
    if (!organizationSlug || !botToken) return false;

    const claimed = await claim(rows.map(({ id }) => id));
    const own = rows.filter(({ id }) => claimed.has(id));
    if (own.length === 0) return false;

    const reader = emailReader(own[0]!);
    const copy = createEmailCopy(reader);
    const intl = getIntlShape(reader.locale);
    const arranged = arrangeNotifications(
      own.map((row) => toEmailItem(row, organizationSlug, intl)),
      new Date(),
    );
    const items = [...arranged.needsYou, ...arranged.other];
    const only = items.length === 1 ? items[0]! : null;
    const result = await sendSlackDirectMessage({
      botToken,
      slackUserId,
      updates: items.map((item) => toSlackUpdate(item, copy)),
      button: only
        ? { text: copy.openLabel(only), url: only.actionHref }
        : { text: openInboxLabel(intl), url: inboxUrl(organizationSlug) },
    });
    if (!isErr(result)) return true;

    logger.warn(
      { organizationId, recipientUserId, count: own.length, ...result.error },
      "slack notification message failed",
    );
    // Without an answer the message may have arrived, and twice is worse than a gap: the Inbox has it.
    if (result.error.code === "slack_refused") {
      await db
        .update(notifications)
        .set({ slackedAt: null })
        .where(
          inArray(
            notifications.id,
            own.map(({ id }) => id),
          ),
        );
    }
    return false;
  }
}

export const issueNotificationSlackService = new IssueNotificationSlackService();
