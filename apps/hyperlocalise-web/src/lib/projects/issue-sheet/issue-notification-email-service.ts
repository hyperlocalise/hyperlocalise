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
import type { IntlShape } from "@formatjs/intl";
import { and, asc, eq, inArray, isNotNull, isNull, lte, min, or } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { render } from "@react-email/render";

import { VENDOR_TASK_UPDATES_HASH, vendorHomePath } from "@/api/auth/vendor-access";
import { brandLogomarkSrc } from "@/lib/brand/brand-assets";
import { db, schema, type DatabaseClient } from "@/lib/database/client";
import type {
  IssueNotificationType,
  UserNotificationEmailFormat,
} from "@/lib/database/schema/issue-sheet";
import type { UserHourCycle } from "@/lib/database/schema/user-preferences";
import { env } from "@/lib/env";
import { createLogger } from "@/lib/log";
import { lastDailyDigestAt, NOTIFICATIONS_SENT_AT_ONCE } from "@/lib/notifications/daily-digest";
import { letsNotificationThrough } from "@/lib/notifications/notification-choices";
import { userNotificationPreferencesService } from "@/lib/notifications/user-notification-preferences-service";
import { vendorTeamMemberSql } from "@/lib/workos/vendor-membership";
import { mapWithConcurrency } from "@/lib/primitives/map-with-concurrency/map-with-concurrency";
import { err, ok, type Result } from "@/lib/primitives/result/results";
import type {
  IssueNotificationEmailEventData,
  IssueNotificationEmailQueue,
} from "@/lib/workflow/types";
import {
  IssueInboxNotificationsEmail,
  issueInboxNotificationsPlainText,
  type EmailNotificationItem,
  type EmailNotificationSubjectKind,
} from "@/emails/issue-inbox-notifications-email";
import {
  createEmailCopy,
  DEFAULT_EMAIL_READER,
  emailSubjectLabel,
  openInboxLabel,
  openMyJobsLabel,
  unknownActorName,
  type EmailReader,
} from "@/emails/issue-inbox-notifications-copy";
import { getIntlShape } from "@/lib/app-i18n/intl";
import { normalizeAppLocale } from "@/lib/app-i18n/locales";
import { createIssueNotificationEmailQueue } from "@/workflows/adapters";

import { AGENT_DISPLAY_NAME } from "./issue-comment-agent";
import { findAvailableTask } from "@/lib/projects/jobs/task-audience";
import { recipientIsOperator } from "@/lib/notifications/workspace-operators";
import { recipientMayDecideApproval } from "@/lib/visual-workflows/human-approval-notifications";

import { taskNotificationPath } from "./task-notification-path";
import { userHasIssueProjectAccess } from "./issue-sheet-assignee";

const logger = createLogger("issue-notification-email-service");
const recipientUsers = alias(schema.users, "issue_notification_recipient_users");
const actorUsers = alias(schema.users, "issue_notification_actor_users");

const DIGEST_MIN_AGE_MS = 5 * 60 * 1000;
const DIGEST_BATCH_CAP = 50;
/** More than this in one day goes out with the next run of the cron. */
const DAILY_DIGEST_CAP = 200;
const DIGEST_USER_CONCURRENCY = 5;

type EmailEnqueueError = {
  code: "email_not_configured" | "enqueue_failed" | "skipped";
  message: string;
};

type NotificationEmailRow = {
  id: string;
  organizationId: string;
  organizationSlug: string | null;
  /** Null for what belongs to the workspace: glossaries, approval requests, failed runs, webhooks and AI credit. */
  projectId: string | null;
  glossaryId: string | null;
  approvalRequestId: string | null;
  issueId: string | null;
  jobId: string | null;
  translationCommentId: string | null;
  type: IssueNotificationType;
  payload: {
    issueTitle: string;
    projectId?: string;
    glossaryId?: string;
    commentExcerpt?: string;
    declineReason?: string;
    actorKind?: "agent";
    queryId?: string;
    translationKeyId?: string;
    targetLocale?: string | null;
    errorsChange?: number;
    stringCount?: number;
    proposalCount?: number;
    openJobCount?: number;
    /** `guideline_source_failed`: the guideline. */
    guidelineDocumentId?: string;
    visualWorkflowId?: string;
    dueAt?: string | null;
    previousDueAt?: string | null;
    urgent?: boolean;
    urgentFiles?: { id: string; path: string }[];
    threadCommentId?: string;
  };
  recipientUserId: string;
  recipientEmail: string;
  recipientIsVendor: boolean;
  /** From the recipient's Preferences. Null for someone who never opened them. */
  recipientLocale: string | null;
  recipientTimeZone: string | null;
  recipientHourCycle: UserHourCycle | null;
  readAt: Date | null;
  emailedAt: Date | null;
  createdAt: Date;
  actorFirstName: string | null;
  actorLastName: string | null;
  actorEmail: string | null;
  actorAvatarUrl: string | null;
};

function publicAppOrigin(): string {
  return env.HYPERLOCALISE_PUBLIC_APP_URL ?? "http://localhost:3000";
}

function brandLogoUrl(): string {
  return `${publicAppOrigin()}${brandLogomarkSrc}`;
}

function inboxUrl(organizationSlug: string): string {
  return `${publicAppOrigin()}/org/${encodeURIComponent(organizationSlug)}/inbox`;
}

function notificationUrl(organizationSlug: string, notificationId: string): string {
  return `${inboxUrl(organizationSlug)}/notifications/${encodeURIComponent(notificationId)}`;
}

/** Where a vendor starts: the Inbox is closed to them (`api/auth/vendor-access.ts`). */
function vendorHomeUrl(organizationSlug: string): string {
  return `${publicAppOrigin()}${vendorHomePath(encodeURIComponent(organizationSlug))}`;
}

/** What a notification opens. A vendor goes to the task or its editor, among the few pages they have. */
function actionUrl(row: NotificationEmailRow, organizationSlug: string): string {
  if (!row.recipientIsVendor) {
    return notificationUrl(organizationSlug, row.id);
  }
  if (!row.jobId || !row.projectId) {
    return vendorHomeUrl(organizationSlug);
  }
  return `${publicAppOrigin()}${taskNotificationPath({
    organizationSlug,
    projectId: row.projectId,
    jobId: row.jobId,
    type: row.type,
    payload: row.payload,
  })}`;
}

function unsubscribeUrl(organizationSlug: string): string {
  return `${publicAppOrigin()}/org/${encodeURIComponent(organizationSlug)}/settings/account#notifications`;
}

function formatActorName(
  row: {
    actorFirstName: string | null;
    actorLastName: string | null;
    actorEmail: string | null;
  },
  intl: IntlShape,
): string {
  const name = [row.actorFirstName, row.actorLastName].filter(Boolean).join(" ");
  return name || row.actorEmail || unknownActorName(intl);
}

/** The time zone of someone's Preferences, or UTC when there is none that this server knows. */
function knownTimeZone(value: string | null): string {
  if (!value) return DEFAULT_EMAIL_READER.timeZone;
  try {
    return new Intl.DateTimeFormat("en", { timeZone: value }).resolvedOptions().timeZone;
  } catch {
    return DEFAULT_EMAIL_READER.timeZone;
  }
}

function emailReader(row: NotificationEmailRow): EmailReader {
  return {
    locale: normalizeAppLocale(row.recipientLocale ?? "") ?? DEFAULT_EMAIL_READER.locale,
    timeZone: knownTimeZone(row.recipientTimeZone),
    hourCycle: row.recipientHourCycle ?? DEFAULT_EMAIL_READER.hourCycle,
  };
}

function actorInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0]![0] ?? ""}${parts[1]![0] ?? ""}`.toUpperCase();
  }
  return name.slice(0, 2).toUpperCase() || "?";
}

function issueLabel(issueId: string): string {
  return issueId.replaceAll("-", "").slice(0, 8).toUpperCase();
}

function subjectKind(row: NotificationEmailRow): EmailNotificationSubjectKind {
  if (row.issueId) return "issue";
  if (row.jobId) return "job";
  if (row.translationCommentId) return "string";
  if (row.glossaryId) return "glossary";
  if (row.approvalRequestId) return "approval";
  if (row.type === "source_changed") return "strings";
  if (row.type === "run_failed") return "run";
  if (row.type === "guideline_source_failed") return "guideline";
  if (row.type === "project_due_soon" || row.type === "project_overdue") return "project";
  if (row.type === "ai_credit_low" || row.type === "ai_credit_used_up") return "aiCredit";
  if (row.type === "webhook_stopped") return "webhook";
  if (row.type === "content_sync_failed") return "contentSync";
  return "qa";
}

function subjectLabel(
  row: NotificationEmailRow,
  kind: EmailNotificationSubjectKind,
  intl: IntlShape,
): string {
  if (row.type === "query_answered") return emailSubjectLabel(intl, "query");
  if (kind === "issue") return issueLabel(row.issueId!);
  if (kind === "run" && row.payload.visualWorkflowId) return emailSubjectLabel(intl, "workflow");
  return emailSubjectLabel(intl, kind);
}

function subjectGroupKey(row: NotificationEmailRow, kind: EmailNotificationSubjectKind): string {
  if (row.type === "query_answered") return `query:${row.payload.queryId ?? row.id}`;
  switch (kind) {
    case "issue":
      return row.issueId!;
    case "job":
      return `job:${row.jobId}`;
    case "string":
      return `string:${row.payload.threadCommentId ?? row.translationCommentId}`;
    case "strings":
      return `strings:${row.id}`;
    case "qa":
      return `qa:${row.id}`;
    case "glossary":
      return `glossary:${row.id}`;
    case "approval":
      return `approval:${row.approvalRequestId}`;
    case "run":
      return `run:${row.id}`;
    case "guideline":
      return `guideline:${row.id}`;
    case "project":
    case "aiCredit":
    case "webhook":
    case "contentSync":
      return `${kind}:${row.id}`;
  }
}

function toEmailItem(
  row: NotificationEmailRow,
  organizationSlug: string,
  intl: IntlShape,
): EmailNotificationItem {
  // A vendor reads the names of the people who write to them, never their email addresses.
  const actor = row.recipientIsVendor ? { ...row, actorEmail: null } : row;
  const actorName =
    row.payload.actorKind === "agent" ? AGENT_DISPLAY_NAME : formatActorName(actor, intl);
  const kind = subjectKind(row);
  return {
    id: row.id,
    type: row.type,
    subjectKind: kind,
    groupKey: subjectGroupKey(row, kind),
    issueId: row.issueId,
    issueTitle: row.payload.issueTitle,
    issueLabel: subjectLabel(row, kind, intl),
    actorName,
    actorAvatarUrl: row.actorAvatarUrl,
    actorInitials: actorInitials(actorName),
    actionHref: actionUrl(row, organizationSlug),
    excerpt: row.payload.commentExcerpt ?? row.payload.declineReason ?? null,
    errorsChange: row.payload.errorsChange ?? null,
    stringCount: row.payload.stringCount ?? null,
    proposalCount: row.payload.proposalCount ?? null,
    openJobCount: row.payload.openJobCount ?? null,
    dueAt: row.payload.dueAt ?? null,
    previousDueAt: row.payload.previousDueAt ?? null,
    urgentFiles: row.payload.urgent ? [] : row.payload.urgentFiles?.map((file) => file.path),
  };
}

export class IssueNotificationEmailService {
  constructor(
    private readonly database: typeof db = db,
    private readonly emailQueue: IssueNotificationEmailQueue = createIssueNotificationEmailQueue(),
  ) {}

  /**
   * Prepare immediate emails and push them onto the Vercel Workflow queue.
   * Awaited so serverless requests do not finish before enqueue completes.
   */
  async scheduleImmediateDelivery(notificationIds: string[]): Promise<void> {
    if (notificationIds.length === 0) {
      return;
    }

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
    const rows = await this.loadNotificationRows(notificationIds, database);
    const open = rows.filter((row) => row.readAt == null && row.emailedAt == null);
    if (open.length === 0) {
      return;
    }

    // Preferences first: most people do not want immediate email, and their rows should not
    // cost a project access check each (the digest tick handles them).
    const openByRecipient = new Map<string, NotificationEmailRow[]>();
    for (const row of open) {
      const list = openByRecipient.get(row.recipientUserId) ?? [];
      list.push(row);
      openByRecipient.set(row.recipientUserId, list);
    }
    const wanted: NotificationEmailRow[] = [];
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

    const { accessible, inaccessible } = await this.partitionByProjectAccess(chosen, database);
    await this.suppressEmail(
      inaccessible.map((row) => row.id),
      "without project access",
      database,
    );
    if (accessible.length === 0) {
      return;
    }

    const byRecipient = new Map<string, NotificationEmailRow[]>();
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

      const rows = await this.loadNotificationRows(ids, database);
      const open = await this.keepChosen(
        rows.filter((row) => row.readAt == null && row.emailedAt == null),
        database,
      );
      if (open.length === 0) {
        return;
      }

      const { accessible, inaccessible } = await this.partitionByProjectAccess(open, database);
      await this.suppressEmail(
        inaccessible.map((row) => row.id),
        "without project access",
        database,
      );
      if (accessible.length === 0) {
        return;
      }

      // One digest email per organization — never mix tenant content or inbox URLs.
      const byOrganization = new Map<string, NotificationEmailRow[]>();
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
    rows: NotificationEmailRow[],
    database: DatabaseClient,
  ): Promise<NotificationEmailRow[]> {
    const chosen: NotificationEmailRow[] = [];
    const unwantedIds: string[] = [];
    const recipientUserIds = [...new Set(rows.map((row) => row.recipientUserId))];
    await mapWithConcurrency(recipientUserIds, DIGEST_USER_CONCURRENCY, async (userId) => {
      const own = rows.filter((row) => row.recipientUserId === userId);
      const projectIds = own.flatMap(({ projectId }) => (projectId ? [projectId] : []));
      const { emailOff = [] } = await userNotificationPreferencesService.getForUser(
        userId,
        database,
      );
      const levels = await userNotificationPreferencesService.getProjectLevels(
        userId,
        [...new Set(projectIds)],
        database,
      );
      for (const row of own) {
        const projectLevel = row.projectId ? levels.get(row.projectId) : null;
        if (letsNotificationThrough(row.type, { off: emailOff, projectLevel })) chosen.push(row);
        else unwantedIds.push(row.id);
      }
    });
    await this.suppressEmail(unwantedIds, "turned off by their readers", database);
    return chosen;
  }

  /**
   * Inbox list/get hide notifications for projects the recipient cannot access.
   * Email must apply the same gate — otherwise mention/watch rows leak issue titles
   * and comment excerpts across team boundaries, and inaccessible rows can stall digest.
   */
  private async partitionByProjectAccess(
    rows: NotificationEmailRow[],
    database: DatabaseClient,
  ): Promise<{ accessible: NotificationEmailRow[]; inaccessible: NotificationEmailRow[] }> {
    const accessible: NotificationEmailRow[] = [];
    const inaccessible: NotificationEmailRow[] = [];

    await mapWithConcurrency(rows, DIGEST_USER_CONCURRENCY, async (row) => {
      // A task's owner hears about it whatever the project's team, vendors included.
      const hasAccess =
        (row.jobId !== null && (await recipientOwnsJob(row, database))) ||
        (row.type === "job_available" && (await recipientMayClaimJob(row, database))) ||
        (row.glossaryId !== null && (await recipientProposesToGlossary(row, database))) ||
        (row.approvalRequestId !== null &&
          (await recipientMayDecideApproval(
            { approvalRequestId: row.approvalRequestId, recipientUserId: row.recipientUserId },
            database,
          ))) ||
        ((row.type === "run_failed" ||
          row.type === "glossary_proposals_waiting" ||
          row.type === "guideline_source_failed") &&
          (await recipientIsOperator(row, database))) ||
        ((row.type === "ai_credit_low" ||
          row.type === "ai_credit_used_up" ||
          row.type === "webhook_stopped") &&
          (await recipientIsOperator(row, database, { adminOnly: true }))) ||
        (row.projectId !== null &&
          (await userHasIssueProjectAccess({
            organizationId: row.organizationId,
            projectId: row.projectId,
            userId: row.recipientUserId,
            database,
          })));
      if (hasAccess) {
        accessible.push(row);
      } else {
        inaccessible.push(row);
      }
    });

    return { accessible, inaccessible };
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

  private async loadNotificationRows(
    notificationIds: string[],
    database: DatabaseClient,
  ): Promise<NotificationEmailRow[]> {
    if (notificationIds.length === 0) {
      return [];
    }

    const rows = await database
      .select({
        id: schema.issueNotifications.id,
        organizationId: schema.issueNotifications.organizationId,
        organizationSlug: schema.organizations.slug,
        projectId: schema.issueNotifications.projectId,
        glossaryId: schema.issueNotifications.glossaryId,
        approvalRequestId: schema.issueNotifications.approvalRequestId,
        issueId: schema.issueNotifications.issueId,
        jobId: schema.issueNotifications.jobId,
        translationCommentId: schema.issueNotifications.translationCommentId,
        type: schema.issueNotifications.type,
        payload: schema.issueNotifications.payload,
        recipientUserId: schema.issueNotifications.recipientUserId,
        recipientEmail: recipientUsers.email,
        recipientIsVendor: vendorTeamMemberSql(
          schema.issueNotifications.recipientUserId,
          schema.issueNotifications.organizationId,
        ),
        recipientLocale: schema.userPreferences.locale,
        recipientTimeZone: schema.userPreferences.timezone,
        recipientHourCycle: schema.userPreferences.hourCycle,
        readAt: schema.issueNotifications.readAt,
        emailedAt: schema.issueNotifications.emailedAt,
        createdAt: schema.issueNotifications.createdAt,
        actorFirstName: actorUsers.firstName,
        actorLastName: actorUsers.lastName,
        actorEmail: actorUsers.email,
        actorAvatarUrl: actorUsers.avatarUrl,
      })
      .from(schema.issueNotifications)
      .innerJoin(
        schema.organizations,
        eq(schema.issueNotifications.organizationId, schema.organizations.id),
      )
      .innerJoin(recipientUsers, eq(schema.issueNotifications.recipientUserId, recipientUsers.id))
      .leftJoin(
        schema.userPreferences,
        eq(schema.userPreferences.userId, schema.issueNotifications.recipientUserId),
      )
      .leftJoin(actorUsers, eq(schema.issueNotifications.actorUserId, actorUsers.id))
      .where(inArray(schema.issueNotifications.id, notificationIds));

    return rows.map((row) => ({
      ...row,
      type: row.type,
      actorFirstName: row.actorFirstName ?? null,
      actorLastName: row.actorLastName ?? null,
      actorEmail: row.actorEmail ?? null,
      actorAvatarUrl: row.actorAvatarUrl ?? null,
    }));
  }

  private async enqueueEmailForRows(
    rows: NotificationEmailRow[],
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
    const items = sendable.map((row) => toEmailItem(row, organizationSlug, intl));
    const isVendor = sendable[0]!.recipientIsVendor;
    const emailProps = {
      notifications: items,
      reader,
      inboxUrl: isVendor ? vendorHomeUrl(organizationSlug) : inboxUrl(organizationSlug),
      inboxLabel: isVendor ? openMyJobsLabel(intl) : openInboxLabel(intl),
      unsubscribeUrl: isVendor
        ? `${vendorHomeUrl(organizationSlug)}${VENDOR_TASK_UPDATES_HASH}`
        : unsubscribeUrl(organizationSlug),
      brandLogoUrl: brandLogoUrl(),
    };

    try {
      const html = await render(IssueInboxNotificationsEmail(emailProps));
      const text = issueInboxNotificationsPlainText(emailProps);
      const event: IssueNotificationEmailEventData = {
        kind: "issue_notification_email",
        recipientUserId: rows[0]!.recipientUserId,
        emailFormat,
        to: recipientEmail,
        subject: createEmailCopy(reader).subject(items),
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

async function recipientOwnsJob(
  row: Pick<NotificationEmailRow, "jobId" | "organizationId" | "recipientUserId">,
  database: DatabaseClient,
): Promise<boolean> {
  const [job] = await database
    .select({ id: schema.jobs.id })
    .from(schema.jobs)
    .where(
      and(
        eq(schema.jobs.id, row.jobId!),
        eq(schema.jobs.organizationId, row.organizationId),
        eq(schema.jobs.ownerUserId, row.recipientUserId),
      ),
    )
    .limit(1);
  return Boolean(job);
}

/** Whether the task still waits for someone to claim it and the recipient is one who may. */
async function recipientMayClaimJob(
  row: Pick<NotificationEmailRow, "jobId" | "organizationId" | "recipientUserId">,
  database: DatabaseClient,
): Promise<boolean> {
  if (row.jobId === null) return false;
  const task = await findAvailableTask({
    organizationId: row.organizationId,
    userId: row.recipientUserId,
    jobId: row.jobId,
    database,
  });
  return task !== null;
}

/**
 * Whether the recipient is still a member who can see the glossary: it is shared with the
 * organization, or belongs to one of their teams. Someone who reached a team glossary only
 * through a project still gets the notification in the inbox.
 */
async function recipientProposesToGlossary(
  row: Pick<NotificationEmailRow, "glossaryId" | "organizationId" | "recipientUserId">,
  database: DatabaseClient,
): Promise<boolean> {
  const [glossary] = await database
    .select({ id: schema.glossaries.id })
    .from(schema.glossaries)
    .innerJoin(
      schema.organizationMemberships,
      and(
        eq(schema.organizationMemberships.organizationId, schema.glossaries.organizationId),
        eq(schema.organizationMemberships.userId, row.recipientUserId),
      ),
    )
    .leftJoin(
      schema.teamMemberships,
      and(
        eq(schema.teamMemberships.teamId, schema.glossaries.teamId),
        eq(schema.teamMemberships.userId, row.recipientUserId),
      ),
    )
    .where(
      and(
        eq(schema.glossaries.id, row.glossaryId!),
        eq(schema.glossaries.organizationId, row.organizationId),
        or(eq(schema.glossaries.controlLevel, "org"), isNotNull(schema.teamMemberships.id)),
      ),
    )
    .limit(1);
  return Boolean(glossary);
}

export const issueNotificationEmailService = new IssueNotificationEmailService();

/** Exported for tests — digest age gate. */
export const ISSUE_NOTIFICATION_DIGEST_MIN_AGE_MS = DIGEST_MIN_AGE_MS;
