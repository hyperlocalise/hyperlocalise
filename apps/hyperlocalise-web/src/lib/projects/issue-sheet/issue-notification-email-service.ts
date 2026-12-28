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
import { and, asc, eq, inArray, isNull, lte, min } from "drizzle-orm";
import { render } from "@react-email/render";

import { VENDOR_TASK_UPDATES_HASH } from "@/api/auth/vendor-access";
import { EMAIL_IMAGES_PATH } from "@/lib/brand/brand-assets";
import { db, schema, type DatabaseClient } from "@/lib/database/client";
import type { UserNotificationEmailFormat } from "@/lib/database/schema/issue-sheet";
import { env } from "@/lib/env";
import { createLogger } from "@/lib/log";
import { lastDailyDigestAt, NOTIFICATIONS_SENT_AT_ONCE } from "@/lib/notifications/daily-digest";
import { emailTextFor } from "@/lib/notifications/notification-email-texts";
import { loadNotificationEmailTexts } from "@/lib/notifications/load-notification-email-texts";
import { userNotificationPreferencesService } from "@/lib/notifications/user-notification-preferences-service";
import { mapWithConcurrency } from "@/lib/primitives/map-with-concurrency/map-with-concurrency";
import { err, ok, type Result } from "@/lib/primitives/result/results";
import type {
  IssueNotificationEmailEventData,
  IssueNotificationEmailQueue,
} from "@/lib/workflow/types";
import {
  IssueInboxNotificationsEmail,
  issueInboxNotificationsPlainText,
} from "@/emails/issue-inbox-notifications-email";
import {
  createEmailCopy,
  openInboxLabel,
  openMyJobsLabel,
} from "@/emails/issue-inbox-notifications-copy";
import { withOwnText } from "@/emails/own-email-text";
import { getIntlShape } from "@/lib/app-i18n/intl";
import { createIssueNotificationEmailQueue } from "@/workflows/adapters";

import {
  emailReader,
  inboxUrl,
  knownTimeZone,
  loadNotificationRows,
  partitionByChoice,
  partitionByProjectAccess,
  publicAppOrigin,
  toEmailItem,
  vendorHomeUrl,
  type NotificationRow,
} from "./issue-notification-rows";
import { issueNotificationSlackService } from "./issue-notification-slack-service";

const logger = createLogger("issue-notification-email-service");

const DIGEST_MIN_AGE_MS = 5 * 60 * 1000;
const DIGEST_BATCH_CAP = 50;
/** More than this in one day goes out with the next run of the cron. */
const DAILY_DIGEST_CAP = 200;
const DIGEST_USER_CONCURRENCY = 5;

type EmailEnqueueError = {
  code: "email_not_configured" | "enqueue_failed" | "skipped";
  message: string;
};

export function emailImagesUrl(): string {
  return `${publicAppOrigin()}${EMAIL_IMAGES_PATH}`;
}

export function unsubscribeUrl(organizationSlug: string): string {
  return `${publicAppOrigin()}/org/${encodeURIComponent(organizationSlug)}/settings/account#notifications`;
}

export class IssueNotificationEmailService {
  constructor(
    private readonly database: typeof db = db,
    private readonly emailQueue: IssueNotificationEmailQueue = createIssueNotificationEmailQueue(),
  ) {}

  /**
   * Sends the Slack messages, prepares immediate emails and pushes them onto the Vercel Workflow
   * queue. Awaited so serverless requests do not finish before enqueue completes.
   */
  async scheduleImmediateDelivery(notificationIds: string[]): Promise<void> {
    if (notificationIds.length === 0) {
      return;
    }

    await Promise.all([
      this.scheduleImmediateEmail(notificationIds),
      issueNotificationSlackService.scheduleDelivery(notificationIds),
    ]);
  }

  private async scheduleImmediateEmail(notificationIds: string[]): Promise<void> {
    try {
      await this.deliverImmediate(notificationIds);
    } catch (error) {
      logger.warn(
        {
          count: notificationIds.length,
          errorName: error instanceof Error ? error.name : "unknown",
          errorMessage: error instanceof Error ? error.message : "unknown",
        },
        "immediate issue notification email enqueue failed",
      );
    }
  }

  async deliverImmediate(
    notificationIds: string[],
    database: DatabaseClient = this.database,
  ): Promise<void> {
    const rows = await loadNotificationRows(notificationIds, database);
    const open = rows.filter((row) => row.readAt == null && row.emailedAt == null);
    if (open.length === 0) {
      return;
    }

    // Preferences first: most people do not want immediate email, and their rows should not
    // cost a project access check each (the digest tick handles them).
    const openByRecipient = new Map<string, NotificationRow[]>();
    for (const row of open) {
      const list = openByRecipient.get(row.recipientUserId) ?? [];
      list.push(row);
      openByRecipient.set(row.recipientUserId, list);
    }
    const wanted: NotificationRow[] = [];
    const formats = new Map<string, UserNotificationEmailFormat>();
    await mapWithConcurrency(
      [...openByRecipient.entries()],
      DIGEST_USER_CONCURRENCY,
      async ([recipientUserId, recipientRows]) => {
        const prefs = await userNotificationPreferencesService.getForUser(
          recipientUserId,
          database,
        );
        if (!prefs.emailEnabled) return;
        const now = recipientRows.filter(
          ({ type }) =>
            prefs.emailFormat === "immediate" ||
            (prefs.emailFormat === "daily" && NOTIFICATIONS_SENT_AT_ONCE.has(type)),
        );
        wanted.push(...now);
        formats.set(recipientUserId, prefs.emailFormat);
      },
    );
    const chosen = await this.keepChosen(wanted, database);
    if (chosen.length === 0) {
      return;
    }

    const { accessible, inaccessible } = await partitionByProjectAccess(chosen, database);
    await this.suppressEmail(
      inaccessible.map((row) => row.id),
      "without project access",
      database,
    );
    if (accessible.length === 0) {
      return;
    }

    const byRecipient = new Map<string, NotificationRow[]>();
    for (const row of accessible) {
      const list = byRecipient.get(row.recipientUserId) ?? [];
      list.push(row);
      byRecipient.set(row.recipientUserId, list);
    }

    await mapWithConcurrency(
      [...byRecipient.entries()],
      DIGEST_USER_CONCURRENCY,
      async ([recipientUserId, recipientRows]) => {
        for (const row of recipientRows) {
          const format = formats.get(recipientUserId) ?? "immediate";
          const result = await this.enqueueEmailForRows([row], format, database);
          if (!result.ok) {
            logger.warn(
              {
                recipientUserId,
                notificationId: row.id,
                code: result.error.code,
                message: result.error.message,
              },
              "immediate issue notification email enqueue skipped",
            );
          }
        }
      },
    );
  }

  /** What the daily emails that are due now hold, by reader. */
  private async findDailyDigests(
    now: Date,
    database: DatabaseClient,
  ): Promise<Map<string, string[]>> {
    const notifications = schema.issueNotifications;
    const open = and(isNull(notifications.readAt), isNull(notifications.emailedAt));
    const readers = await database
      .select({
        userId: notifications.recipientUserId,
        timeZone: schema.userPreferences.timezone,
        oldest: min(notifications.createdAt),
      })
      .from(notifications)
      .innerJoin(
        schema.userNotificationPreferences,
        eq(schema.userNotificationPreferences.userId, notifications.recipientUserId),
      )
      .leftJoin(
        schema.userPreferences,
        eq(schema.userPreferences.userId, notifications.recipientUserId),
      )
      .where(
        and(
          open,
          eq(schema.userNotificationPreferences.emailEnabled, true),
          eq(schema.userNotificationPreferences.emailFormat, "daily"),
        ),
      )
      .groupBy(notifications.recipientUserId, schema.userPreferences.timezone);

    const digests = new Map<string, string[]>();
    await mapWithConcurrency(readers, DIGEST_USER_CONCURRENCY, async (reader) => {
      const until = lastDailyDigestAt(now, knownTimeZone(reader.timeZone));
      if (!reader.oldest || reader.oldest > until) return;
      const rows = await database
        .select({ id: notifications.id })
        .from(notifications)
        .where(
          and(
            open,
            eq(notifications.recipientUserId, reader.userId),
            lte(notifications.createdAt, until),
          ),
        )
        .orderBy(asc(notifications.createdAt))
        .limit(DAILY_DIGEST_CAP);
      digests.set(
        reader.userId,
        rows.map(({ id }) => id),
      );
    });
    return digests;
  }

  async runDigestTick(
    database: DatabaseClient = this.database,
    now = new Date(),
  ): Promise<{
    recipientsProcessed: number;
    /** People whose digest hit an error. Their notifications wait for the next run. */
    recipientsFailed: number;
    emailsEnqueued: number;
    notificationsQueued: number;
  }> {
    const cutoff = new Date(now.getTime() - DIGEST_MIN_AGE_MS);
    const candidateRows = await database
      .select({
        id: schema.issueNotifications.id,
        recipientUserId: schema.issueNotifications.recipientUserId,
      })
      .from(schema.issueNotifications)
      .innerJoin(
        schema.userNotificationPreferences,
        eq(schema.userNotificationPreferences.userId, schema.issueNotifications.recipientUserId),
      )
      .where(
        and(
          isNull(schema.issueNotifications.readAt),
          isNull(schema.issueNotifications.emailedAt),
          lte(schema.issueNotifications.createdAt, cutoff),
          eq(schema.userNotificationPreferences.emailEnabled, true),
          eq(schema.userNotificationPreferences.emailFormat, "digest"),
        ),
      )
      .orderBy(asc(schema.issueNotifications.createdAt))
      .limit(500);

    const byRecipient = new Map<string, string[]>();
    for (const row of candidateRows) {
      const list = byRecipient.get(row.recipientUserId) ?? [];
      if (list.length < DIGEST_BATCH_CAP) {
        list.push(row.id);
      }
      byRecipient.set(row.recipientUserId, list);
    }

    // Each person has one format, so nobody is in both lists.
    const daily = await this.findDailyDigests(now, database);
    const digests = [
      ...[...byRecipient].map(([userId, ids]) => ({ userId, ids, format: "digest" as const })),
      ...[...daily].map(([userId, ids]) => ({ userId, ids, format: "daily" as const })),
    ];

    let recipientsFailed = 0;
    let emailsEnqueued = 0;
    let notificationsQueued = 0;

    const sendDigest = async ({ userId, ids, format }: (typeof digests)[number]) => {
      const prefs = await userNotificationPreferencesService.getForUser(userId, database);
      if (!prefs.emailEnabled || prefs.emailFormat !== format) {
        return;
      }

      const rows = await loadNotificationRows(ids, database);
      const open = await this.keepChosen(
        rows.filter((row) => row.readAt == null && row.emailedAt == null),
        database,
      );
      if (open.length === 0) {
        return;
      }

      const { accessible, inaccessible } = await partitionByProjectAccess(open, database);
      await this.suppressEmail(
        inaccessible.map((row) => row.id),
        "without project access",
        database,
      );
      if (accessible.length === 0) {
        return;
      }

      // One digest email per organization — never mix tenant content or inbox URLs.
      const byOrganization = new Map<string, NotificationRow[]>();
      for (const row of accessible) {
        const list = byOrganization.get(row.organizationId) ?? [];
        list.push(row);
        byOrganization.set(row.organizationId, list);
      }

      for (const orgRows of byOrganization.values()) {
        const result = await this.enqueueEmailForRows(orgRows, format, database);
        if (result.ok) {
          emailsEnqueued += 1;
          notificationsQueued += orgRows.length;
        } else {
          logger.warn(
            {
              notificationCount: orgRows.length,
              code: result.error.code,
              message: result.error.message,
            },
            "digest issue notification email enqueue skipped",
          );
        }
      }
    };

    // An error for one person does not stop the digests of the others.
    await mapWithConcurrency(digests, DIGEST_USER_CONCURRENCY, async (digest) => {
      try {
        await sendDigest(digest);
      } catch (error) {
        recipientsFailed += 1;
        logger.error(
          {
            recipientUserId: digest.userId,
            errorName: error instanceof Error ? error.name : "unknown",
          },
          "digest for one recipient failed",
        );
      }
    });

    return {
      recipientsProcessed: digests.length,
      recipientsFailed,
      emailsEnqueued,
      notificationsQueued,
    };
  }

  /**
   * The notifications whose reader wants them by email, by group and by project. The others are
   * marked as emailed: they don't fill the next digests, and don't all arrive once someone turns
   * their group on again.
   */
  private async keepChosen(
    rows: NotificationRow[],
    database: DatabaseClient,
  ): Promise<NotificationRow[]> {
    const { chosen, unwantedIds } = await partitionByChoice(
      rows,
      ({ emailOff = [] }) => emailOff,
      database,
    );
    await this.suppressEmail(unwantedIds, "turned off by their readers", database);
    return chosen;
  }

  /**
   * Mark rows that must not be emailed as emailed so digest candidates advance. Without this, up to
   * DIGEST_BATCH_CAP of them can occupy every tick forever and starve
   * deliverable notifications for that user.
   */
  private async suppressEmail(
    notificationIds: string[],
    reason: string,
    database: DatabaseClient,
  ): Promise<void> {
    if (notificationIds.length === 0) {
      return;
    }

    await database
      .update(schema.issueNotifications)
      .set({ emailedAt: new Date() })
      .where(
        and(
          inArray(schema.issueNotifications.id, notificationIds),
          isNull(schema.issueNotifications.readAt),
          isNull(schema.issueNotifications.emailedAt),
        ),
      );

    logger.info({ count: notificationIds.length, reason }, "suppressed issue notification email");
  }

  private async enqueueEmailForRows(
    rows: NotificationRow[],
    emailFormat: UserNotificationEmailFormat,
    database: DatabaseClient,
  ): Promise<Result<{ ids: string[] }, EmailEnqueueError>> {
    if (rows.length === 0) {
      return err({ code: "skipped", message: "No notifications to enqueue." });
    }

    if (!env.RESEND_API_KEY || !env.RESEND_FROM_ADDRESS) {
      return err({
        code: "email_not_configured",
        message: "Email delivery is not configured for this environment.",
      });
    }

    const organizationIds = new Set(rows.map((row) => row.organizationId));
    if (organizationIds.size !== 1) {
      return err({
        code: "skipped",
        message: "Notifications for multiple organizations cannot share one email.",
      });
    }

    const organizationSlug = rows[0]!.organizationSlug;
    if (!organizationSlug) {
      return err({ code: "skipped", message: "Organization slug is missing." });
    }

    const recipientUserIds = new Set(rows.map((row) => row.recipientUserId));
    if (recipientUserIds.size !== 1) {
      return err({
        code: "skipped",
        message: "Notifications for multiple recipients cannot share one email.",
      });
    }

    const recipientEmail = rows[0]!.recipientEmail;
    if (!recipientEmail) {
      return err({ code: "skipped", message: "Recipient email is missing." });
    }

    const ids = rows.map((row) => row.id);
    const fresh = await database
      .select({
        id: schema.issueNotifications.id,
        readAt: schema.issueNotifications.readAt,
        emailedAt: schema.issueNotifications.emailedAt,
      })
      .from(schema.issueNotifications)
      .where(inArray(schema.issueNotifications.id, ids));

    const stillOpen = new Set(
      fresh.filter((row) => row.readAt == null && row.emailedAt == null).map((row) => row.id),
    );
    const sendable = rows.filter((row) => stillOpen.has(row.id));
    if (sendable.length === 0) {
      return err({ code: "skipped", message: "Notifications already read or emailed." });
    }

    const reader = emailReader(sendable[0]!);
    const intl = getIntlShape(reader.locale);
    const copy = createEmailCopy(reader);
    const ownTexts = await loadNotificationEmailTexts(
      {
        organizationId: rows[0]!.organizationId,
        types: [...new Set(sendable.map((row) => row.type))],
        locale: reader.locale,
      },
      database,
    );
    const items = sendable.map((row) =>
      withOwnText(toEmailItem(row, organizationSlug, intl), {
        text: emailTextFor(ownTexts, row.type, reader.locale),
        copy,
        recipient: row.recipientFirstName?.trim() || row.recipientEmail,
        project: row.projectName,
        workspace: row.organizationName,
      }),
    );
    const isVendor = sendable[0]!.recipientIsVendor;
    const now = new Date();
    const emailProps = {
      notifications: items,
      workspaceName: rows[0]!.organizationName,
      daily: emailFormat === "daily" && items.length > 1,
      now,
      reader,
      inboxUrl: isVendor ? vendorHomeUrl(organizationSlug) : inboxUrl(organizationSlug),
      inboxLabel: isVendor ? openMyJobsLabel(intl) : openInboxLabel(intl),
      unsubscribeUrl: isVendor
        ? `${vendorHomeUrl(organizationSlug)}${VENDOR_TASK_UPDATES_HASH}`
        : unsubscribeUrl(organizationSlug),
      imagesUrl: emailImagesUrl(),
    };

    try {
      const html = await render(IssueInboxNotificationsEmail(emailProps));
      const text = issueInboxNotificationsPlainText(emailProps);
      const event: IssueNotificationEmailEventData = {
        kind: "issue_notification_email",
        recipientUserId: rows[0]!.recipientUserId,
        emailFormat,
        to: recipientEmail,
        subject: copy.subject(items, now),
        html,
        text,
        notificationIds: sendable.map((row) => row.id),
      };

      const enqueued = await this.emailQueue.enqueue(event);
      return ok(enqueued);
    } catch (error) {
      return err({
        code: "enqueue_failed",
        message: error instanceof Error ? error.message : "Email enqueue failed.",
      });
    }
  }
}

export const issueNotificationEmailService = new IssueNotificationEmailService();

/** Exported for tests — digest age gate. */
export const ISSUE_NOTIFICATION_DIGEST_MIN_AGE_MS = DIGEST_MIN_AGE_MS;
