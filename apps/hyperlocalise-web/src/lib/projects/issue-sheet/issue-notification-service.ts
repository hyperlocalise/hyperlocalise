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
import { and, count, desc, eq, inArray, isNull, sql, type SQL } from "drizzle-orm";

import { buildAccessibleProjectsWhere } from "@/api/auth/team-access";
import type { ApiAuthContext } from "@/api/auth/workos";
import { db, schema, type DatabaseClient } from "@/lib/database/client";
import type {
  IssueNotificationPayload,
  IssueNotificationType,
} from "@/lib/database/schema/issue-sheet";
import { stripMarkdown } from "@/lib/markdown/strip-markdown";
import { isActiveOrganizationMembership } from "@/lib/workos/constants";
import { ProjectServiceBase } from "@/lib/projects/project-service-base";

import { findOwnedFileTaskOfString } from "@/lib/projects/jobs/task-access";

import { userHasIssueProjectAccess } from "./issue-sheet-assignee";
import { issueSubscriptionService } from "./issue-subscription-service";
import { priorityColumns, priorityValues, type IssuePriority } from "./issue-list-query";

export const ISSUE_NOTIFICATION_ASSIGNED = "assigned" as const;
export const ISSUE_NOTIFICATION_MENTIONED = "mentioned" as const;
export const ISSUE_NOTIFICATION_COMMENT = "comment" as const;
export const ISSUE_NOTIFICATION_QUERY_ANSWERED = "query_answered" as const;
export const ISSUE_NOTIFICATION_STATUS_CHANGED = "status_changed" as const;
export const ISSUE_NOTIFICATION_ASSIGNEE_CHANGED = "assignee_changed" as const;
export const ISSUE_NOTIFICATION_QA_ERRORS_INCREASED = "qa_errors_increased" as const;
export const ISSUE_NOTIFICATION_QA_SCAN_FAILED = "qa_scan_failed" as const;

const STATUS_DEDUPE_WINDOW_MS = 5 * 60 * 1000;
const COMMENT_EXCERPT_MAX_LENGTH = 160;

export type IssueNotificationActor = {
  userId: string;
  displayName: string;
  email: string | null;
  avatarUrl: string | null;
};

export type IssueNotification = {
  id: string;
  organizationId: string;
  projectId: string;
  issueId: string | null;
  qaRunId: string | null;
  jobId: string | null;
  translationCommentId: string | null;
  priority: IssuePriority | null;
  type: IssueNotificationType;
  payload: IssueNotificationPayload;
  actor: IssueNotificationActor | null;
  readAt: string | null;
  createdAt: string;
};

export type IssueNotificationListResult = {
  notifications: IssueNotification[];
  total: number;
};

type IssueContext = {
  id: string;
  organizationId: string;
  projectId: string;
  title: string;
  assigneeUserId: string | null;
  reporterUserId: string | null;
};

function normalizeIssuePriority(value: string | null): IssuePriority | null {
  return value === "P0" || value === "P1" || value === "P2" ? value : null;
}

function timeBucket(now = new Date(), windowMs = STATUS_DEDUPE_WINDOW_MS): number {
  return Math.floor(now.getTime() / windowMs);
}

function commentExcerpt(body: string): string {
  const trimmed = stripMarkdown(body);
  if (trimmed.length <= COMMENT_EXCERPT_MAX_LENGTH) {
    return trimmed;
  }
  return `${trimmed.slice(0, COMMENT_EXCERPT_MAX_LENGTH - 1)}…`;
}

function formatActorDisplayName(row: {
  firstName: string | null;
  lastName: string | null;
  email: string | null;
}): string {
  const name = [row.firstName, row.lastName].filter(Boolean).join(" ");
  return name || row.email || "Unknown";
}

function mapNotificationRow(row: {
  id: string;
  organizationId: string;
  projectId: string;
  issueId: string | null;
  qaRunId: string | null;
  jobId: string | null;
  translationCommentId: string | null;
  priority: string | null;
  type: string;
  payload: IssueNotificationPayload;
  readAt: Date | null;
  createdAt: Date;
  actorUserId: string | null;
  actorFirstName: string | null;
  actorLastName: string | null;
  actorEmail: string | null;
  actorAvatarUrl: string | null;
}): IssueNotification {
  return {
    id: row.id,
    organizationId: row.organizationId,
    projectId: row.projectId,
    issueId: row.issueId,
    qaRunId: row.qaRunId,
    jobId: row.jobId,
    translationCommentId: row.translationCommentId,
    priority: normalizeIssuePriority(row.priority),
    type: row.type as IssueNotificationType,
    payload: row.payload,
    actor: row.actorUserId
      ? {
          userId: row.actorUserId,
          displayName: formatActorDisplayName({
            firstName: row.actorFirstName,
            lastName: row.actorLastName,
            email: row.actorEmail,
          }),
          email: row.actorEmail,
          avatarUrl: row.actorAvatarUrl,
        }
      : null,
    readAt: row.readAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

export class IssueNotificationService extends ProjectServiceBase {
  constructor(database: typeof db = db) {
    super(database, "issue-notification-service");
  }

  async resolveWatchers(
    issueId: string,
    database: DatabaseClient = this.database,
  ): Promise<Set<string>> {
    return issueSubscriptionService.resolveWatchers(issueId, database);
  }

  /** @deprecated Use resolveWatchers — subscriptions are persisted explicitly. */
  async resolveImplicitWatchers(
    issueId: string,
    database: DatabaseClient = this.database,
  ): Promise<Set<string>> {
    return this.resolveWatchers(issueId, database);
  }

  private async loadIssueContext(
    input: { organizationId: string; projectId: string; issueId: string },
    database: DatabaseClient = this.database,
  ): Promise<IssueContext | null> {
    const [issue] = await database
      .select({
        id: schema.issueSheetIssues.id,
        organizationId: schema.issueSheetIssues.organizationId,
        projectId: schema.issueSheetIssues.projectId,
        title: schema.issueSheetIssues.title,
        assigneeUserId: schema.issueSheetIssues.assigneeUserId,
        reporterUserId: schema.issueSheetIssues.reporterUserId,
      })
      .from(schema.issueSheetIssues)
      .where(
        and(
          eq(schema.issueSheetIssues.id, input.issueId),
          eq(schema.issueSheetIssues.organizationId, input.organizationId),
          eq(schema.issueSheetIssues.projectId, input.projectId),
        ),
      )
      .limit(1);

    return issue ?? null;
  }

  private async upsertNotifications(
    rows: Array<{
      organizationId: string;
      projectId: string;
      recipientUserId: string;
      actorUserId: string | null;
      issueId: string | null;
      qaRunId?: string | null;
      jobId?: string | null;
      type: IssueNotificationType;
      dedupeKey: string;
      payload: IssueNotificationPayload;
    }>,
    database: DatabaseClient = this.database,
  ): Promise<string[]> {
    if (rows.length === 0) {
      return [];
    }

    const now = new Date();
    const upserted = await database
      .insert(schema.issueNotifications)
      .values(
        rows.map((row) => ({
          ...row,
          createdAt: now,
          readAt: null,
          emailedAt: null,
        })),
      )
      .onConflictDoUpdate({
        target: [schema.issueNotifications.recipientUserId, schema.issueNotifications.dedupeKey],
        set: {
          type: sql`excluded.type`,
          actorUserId: sql`excluded.actor_user_id`,
          payload: sql`excluded.payload`,
          readAt: null,
          emailedAt: null,
          createdAt: now,
        },
      })
      .returning({ id: schema.issueNotifications.id });

    const notificationIds = upserted.map((row) => row.id);
    const { issueNotificationEmailService } = await import("./issue-notification-email-service");
    await issueNotificationEmailService.scheduleImmediateDelivery(notificationIds);
    return notificationIds;
  }

  private async notifyRecipients(input: {
    organizationId: string;
    projectId: string;
    issueId: string;
    /** Null when the Hyperlocalise agent did it. */
    actorUserId: string | null;
    issueTitle: string;
    recipientUserIds: Iterable<string>;
    type: IssueNotificationType;
    dedupeKeyFor: (recipientUserId: string) => string;
    payloadExtra?: Omit<IssueNotificationPayload, "issueTitle" | "projectId">;
    database?: DatabaseClient;
  }): Promise<void> {
    const database = input.database ?? this.database;
    const candidateUserIds = [...new Set(input.recipientUserIds)].filter(
      (userId) => userId !== input.actorUserId,
    );
    if (candidateUserIds.length === 0) {
      return;
    }

    // Match Inbox list/get scoping: never fan out to users who cannot access the project.
    // Mentions allow any org member in the API, but email + Inbox must not leak team-scoped issues.
    const recipients: string[] = [];
    for (const userId of candidateUserIds) {
      const hasAccess = await userHasIssueProjectAccess({
        organizationId: input.organizationId,
        projectId: input.projectId,
        userId,
        database,
      });
      if (hasAccess) {
        recipients.push(userId);
      }
    }
    if (recipients.length === 0) {
      return;
    }

    const payloadBase: IssueNotificationPayload = {
      issueTitle: input.issueTitle,
      projectId: input.projectId,
      ...input.payloadExtra,
    };

    await this.upsertNotifications(
      recipients.map((recipientUserId) => ({
        organizationId: input.organizationId,
        projectId: input.projectId,
        recipientUserId,
        actorUserId: input.actorUserId,
        issueId: input.issueId,
        type: input.type,
        dedupeKey: input.dedupeKeyFor(recipientUserId),
        payload: payloadBase,
      })),
      database,
    );
  }

  async notifyAssigned(input: {
    organizationId: string;
    projectId: string;
    issueId: string;
    actorUserId: string;
    assigneeUserId: string;
    issueTitle?: string;
    database?: DatabaseClient;
  }): Promise<void> {
    const database = input.database ?? this.database;
    const issue =
      input.issueTitle != null
        ? {
            title: input.issueTitle,
            id: input.issueId,
            organizationId: input.organizationId,
            projectId: input.projectId,
          }
        : await this.loadIssueContext(input, database);
    if (!issue) {
      return;
    }

    await this.notifyRecipients({
      organizationId: input.organizationId,
      projectId: input.projectId,
      issueId: input.issueId,
      actorUserId: input.actorUserId,
      issueTitle: issue.title,
      recipientUserIds: [input.assigneeUserId],
      type: ISSUE_NOTIFICATION_ASSIGNED,
      dedupeKeyFor: () => `assigned:${input.issueId}:${input.assigneeUserId}`,
      payloadExtra: {
        nextAssigneeUserId: input.assigneeUserId,
      },
      database,
    });
  }

  async notifyAssigneeChanged(input: {
    organizationId: string;
    projectId: string;
    issueId: string;
    actorUserId: string;
    previousAssigneeUserId: string | null;
    nextAssigneeUserId: string | null;
    database?: DatabaseClient;
  }): Promise<void> {
    const database = input.database ?? this.database;
    const issue = await this.loadIssueContext(input, database);
    if (!issue) {
      return;
    }

    if (input.nextAssigneeUserId) {
      await this.notifyAssigned({
        organizationId: input.organizationId,
        projectId: input.projectId,
        issueId: input.issueId,
        actorUserId: input.actorUserId,
        assigneeUserId: input.nextAssigneeUserId,
        issueTitle: issue.title,
        database,
      });
    }

    const watchers = await this.resolveWatchers(input.issueId, database);
    if (input.previousAssigneeUserId) {
      watchers.add(input.previousAssigneeUserId);
    }
    if (input.nextAssigneeUserId) {
      watchers.delete(input.nextAssigneeUserId);
    }

    const bucket = timeBucket();
    await this.notifyRecipients({
      organizationId: input.organizationId,
      projectId: input.projectId,
      issueId: input.issueId,
      actorUserId: input.actorUserId,
      issueTitle: issue.title,
      recipientUserIds: watchers,
      type: ISSUE_NOTIFICATION_ASSIGNEE_CHANGED,
      dedupeKeyFor: () =>
        `assignee_changed:${input.issueId}:${input.previousAssigneeUserId ?? "none"}:${input.nextAssigneeUserId ?? "none"}:${bucket}`,
      payloadExtra: {
        previousAssigneeUserId: input.previousAssigneeUserId,
        nextAssigneeUserId: input.nextAssigneeUserId,
      },
      database,
    });
  }

  async notifyStatusChanged(input: {
    organizationId: string;
    projectId: string;
    issueId: string;
    actorUserId: string;
    previousStatus: string;
    nextStatus: string;
    database?: DatabaseClient;
  }): Promise<void> {
    const database = input.database ?? this.database;
    const issue = await this.loadIssueContext(input, database);
    if (!issue) {
      return;
    }

    const watchers = await this.resolveWatchers(input.issueId, database);
    const bucket = timeBucket();

    await this.notifyRecipients({
      organizationId: input.organizationId,
      projectId: input.projectId,
      issueId: input.issueId,
      actorUserId: input.actorUserId,
      issueTitle: issue.title,
      recipientUserIds: watchers,
      type: ISSUE_NOTIFICATION_STATUS_CHANGED,
      dedupeKeyFor: () => `status:${input.issueId}:${input.nextStatus}:${bucket}`,
      payloadExtra: {
        previousStatus: input.previousStatus,
        nextStatus: input.nextStatus,
      },
      database,
    });
  }

  async notifyMentions(input: {
    organizationId: string;
    projectId: string;
    issueId: string;
    actorUserId: string;
    commentId: string;
    commentBody: string;
    mentionedUserIds: string[];
    database?: DatabaseClient;
  }): Promise<void> {
    const database = input.database ?? this.database;
    const issue = await this.loadIssueContext(input, database);
    if (!issue) {
      return;
    }

    const mentioned = [...new Set(input.mentionedUserIds)];
    if (mentioned.length === 0) {
      return;
    }

    const excerpt = commentExcerpt(input.commentBody);

    await this.notifyRecipients({
      organizationId: input.organizationId,
      projectId: input.projectId,
      issueId: input.issueId,
      actorUserId: input.actorUserId,
      issueTitle: issue.title,
      recipientUserIds: mentioned,
      type: ISSUE_NOTIFICATION_MENTIONED,
      dedupeKeyFor: (recipientUserId) => `mentioned:${input.commentId}:${recipientUserId}`,
      payloadExtra: {
        commentId: input.commentId,
        commentExcerpt: excerpt,
      },
      database,
    });
  }

  async notifyCommentCreated(input: {
    organizationId: string;
    projectId: string;
    issueId: string;
    actorUserId: string;
    commentId: string;
    commentBody: string;
    mentionedUserIds: string[];
    database?: DatabaseClient;
  }): Promise<void> {
    const database = input.database ?? this.database;
    const issue = await this.loadIssueContext(input, database);
    if (!issue) {
      return;
    }

    const excerpt = commentExcerpt(input.commentBody);
    const mentioned = [...new Set(input.mentionedUserIds)];

    await this.notifyMentions({
      organizationId: input.organizationId,
      projectId: input.projectId,
      issueId: input.issueId,
      actorUserId: input.actorUserId,
      commentId: input.commentId,
      commentBody: input.commentBody,
      mentionedUserIds: mentioned,
      database,
    });

    const watchers = await this.resolveWatchers(input.issueId, database);
    const mentionedSet = new Set(mentioned);
    const commentRecipients = [...watchers].filter((userId) => !mentionedSet.has(userId));

    await this.notifyRecipients({
      organizationId: input.organizationId,
      projectId: input.projectId,
      issueId: input.issueId,
      actorUserId: input.actorUserId,
      issueTitle: issue.title,
      recipientUserIds: commentRecipients,
      type: ISSUE_NOTIFICATION_COMMENT,
      dedupeKeyFor: (recipientUserId) => `comment:${input.commentId}:${recipientUserId}`,
      payloadExtra: {
        commentId: input.commentId,
        commentExcerpt: excerpt,
      },
      database,
    });
    await this.notifyReporterThroughTask({ ...input, database });
  }

  /**
   * Tells the person who asked a query about a string that it was answered, when they cannot open
   * the project: a vendor, or someone given a task outside their teams. They read the answer on
   * the string, in the editor of their open task, so the notification is about that task, and
   * nobody is told once the task has ended.
   *
   * The Go service tells them of people's answers (`notifyReporterThroughTask` in
   * internal/queries/notify.go). Keep them in step.
   */
  private async notifyReporterThroughTask(input: {
    organizationId: string;
    projectId: string;
    issueId: string;
    /** Null when the Hyperlocalise agent answered. */
    actorUserId: string | null;
    commentId: string;
    commentBody: string;
    database?: DatabaseClient;
  }): Promise<void> {
    const database = input.database ?? this.database;
    const issues = schema.issueSheetIssues;
    const members = schema.organizationMemberships;
    const [query] = await database
      .select({
        title: issues.title,
        reporterUserId: members.userId,
        workosMembershipId: members.workosMembershipId,
        translationKeyId: issues.translationKeyId,
        targetLocale: issues.targetLocale,
      })
      .from(issues)
      .innerJoin(
        members,
        and(
          eq(members.organizationId, issues.organizationId),
          eq(members.userId, issues.reporterUserId),
        ),
      )
      .where(
        and(
          eq(issues.id, input.issueId),
          eq(issues.organizationId, input.organizationId),
          eq(issues.projectId, input.projectId),
        ),
      )
      .limit(1);
    if (
      !query?.translationKeyId ||
      !query.targetLocale ||
      !isActiveOrganizationMembership(query.workosMembershipId) ||
      query.reporterUserId === input.actorUserId
    ) {
      return;
    }
    const { reporterUserId, translationKeyId, targetLocale } = query;
    const scope = {
      organizationId: input.organizationId,
      projectId: input.projectId,
      userId: reporterUserId,
      database,
    };
    if (await userHasIssueProjectAccess(scope)) {
      return;
    }
    const jobId = await findOwnedFileTaskOfString({ ...scope, translationKeyId, targetLocale });
    if (!jobId) {
      return;
    }
    await this.upsertNotifications(
      [
        {
          organizationId: input.organizationId,
          projectId: input.projectId,
          recipientUserId: reporterUserId,
          actorUserId: input.actorUserId,
          issueId: null,
          jobId,
          type: ISSUE_NOTIFICATION_QUERY_ANSWERED,
          dedupeKey: `query_answered:${input.commentId}:${reporterUserId}`,
          payload: {
            issueTitle: query.title,
            projectId: input.projectId,
            queryId: input.issueId,
            commentId: input.commentId,
            commentExcerpt: commentExcerpt(input.commentBody),
            translationKeyId,
            targetLocale,
            ...(input.actorUserId ? {} : { actorKind: "agent" as const }),
          },
        },
      ],
      database,
    );
  }

  /**
   * Tells the person who mentioned the Hyperlocalise agent that it has replied, and whoever asked
   * the query through their task that it was answered.
   */
  async notifyAgentReplied(input: {
    organizationId: string;
    projectId: string;
    issueId: string;
    commentId: string;
    commentBody: string;
    recipientUserId: string;
  }): Promise<void> {
    const issue = await this.loadIssueContext(input);
    if (!issue) {
      return;
    }
    await this.notifyRecipients({
      organizationId: input.organizationId,
      projectId: input.projectId,
      issueId: input.issueId,
      actorUserId: null,
      issueTitle: issue.title,
      recipientUserIds: [input.recipientUserId],
      type: ISSUE_NOTIFICATION_COMMENT,
      dedupeKeyFor: (recipientUserId) => `comment:${input.commentId}:${recipientUserId}`,
      payloadExtra: {
        commentId: input.commentId,
        commentExcerpt: commentExcerpt(input.commentBody),
        actorKind: "agent",
      },
    });
    await this.notifyReporterThroughTask({ ...input, actorUserId: null });
  }

  /**
   * Job notifications. Callers pass only recipients who can access the project, or the task
   * (its owner, or someone who may claim it: `task-access.ts`, `task-audience.ts`). A dedupe key
   * already used is skipped rather than re-raised, so replaying a job change event or a reminder
   * sweep never marks a read notification unread again.
   */
  async notifyJob(input: {
    organizationId: string;
    projectId: string;
    jobId: string;
    actorUserId: string | null;
    recipientUserIds: Iterable<string>;
    type: Extract<
      IssueNotificationType,
      | "job_assigned"
      | "job_ready_for_review"
      | "job_opened"
      | "job_available"
      | "job_unclaimed"
      | "job_completed"
      | "job_cancelled"
      | "job_due_soon"
      | "job_overdue"
      | "job_due_changed"
      | "job_marked_urgent"
      | "job_late"
      | "job_failed"
    >;
    dedupeKeyFor: (recipientUserId: string) => string;
    payload: IssueNotificationPayload;
    /**
     * Leave email to the caller, which sends one batch for many notifications
     * (`issueNotificationEmailService.scheduleImmediateDelivery`).
     */
    deferEmail?: boolean;
    database?: DatabaseClient;
  }): Promise<string[]> {
    const database = input.database ?? this.database;
    const recipients = [...new Set(input.recipientUserIds)].filter(
      (userId) => userId !== input.actorUserId,
    );
    if (recipients.length === 0) {
      return [];
    }

    const inserted = await database
      .insert(schema.issueNotifications)
      .values(
        recipients.map((recipientUserId) => ({
          organizationId: input.organizationId,
          projectId: input.projectId,
          recipientUserId,
          actorUserId: input.actorUserId,
          jobId: input.jobId,
          type: input.type,
          dedupeKey: input.dedupeKeyFor(recipientUserId),
          payload: input.payload,
        })),
      )
      .onConflictDoNothing({
        target: [schema.issueNotifications.recipientUserId, schema.issueNotifications.dedupeKey],
      })
      .returning({ id: schema.issueNotifications.id });

    const notificationIds = inserted.map((row) => row.id);
    if (!input.deferEmail) {
      const { issueNotificationEmailService } = await import("./issue-notification-email-service");
      await issueNotificationEmailService.scheduleImmediateDelivery(notificationIds);
    }
    return notificationIds;
  }

  /**
   * Tells one person that approved strings are in review again because their source text changed.
   * `jobId` is the task they reach the strings through, null for someone who can open the project.
   */
  async notifySourceChanged(input: {
    organizationId: string;
    projectId: string;
    jobId: string | null;
    recipientUserId: string;
    dedupeKey: string;
    payload: IssueNotificationPayload;
    database?: DatabaseClient;
  }): Promise<string[]> {
    const { payload, dedupeKey, organizationId, projectId, jobId, recipientUserId } = input;
    const inserted = await (input.database ?? this.database)
      .insert(schema.issueNotifications)
      .values({
        organizationId,
        projectId,
        jobId,
        recipientUserId,
        type: "source_changed",
        dedupeKey,
        payload,
      })
      .onConflictDoNothing({
        target: [schema.issueNotifications.recipientUserId, schema.issueNotifications.dedupeKey],
      })
      .returning({ id: schema.issueNotifications.id });
    return inserted.map((row) => row.id);
  }

  /** Callers must pass only recipients who can access the project. */
  async notifyQaRun(input: {
    organizationId: string;
    projectId: string;
    qaRunId: string;
    type: typeof ISSUE_NOTIFICATION_QA_ERRORS_INCREASED | typeof ISSUE_NOTIFICATION_QA_SCAN_FAILED;
    recipientUserIds: Iterable<string>;
    payload: IssueNotificationPayload;
    database?: DatabaseClient;
  }): Promise<void> {
    await this.upsertNotifications(
      [...new Set(input.recipientUserIds)].map((recipientUserId) => ({
        organizationId: input.organizationId,
        projectId: input.projectId,
        recipientUserId,
        actorUserId: null,
        issueId: null,
        qaRunId: input.qaRunId,
        type: input.type,
        dedupeKey: `${input.type}:${input.qaRunId}`,
        payload: input.payload,
      })),
      input.database ?? this.database,
    );
  }

  private async recipientScopeWhere(auth: ApiAuthContext): Promise<{
    recipientWhere: SQL;
    accessibleProjectsWhere: SQL;
  }> {
    const accessibleProjectsWhere = await buildAccessibleProjectsWhere(auth);
    return {
      recipientWhere: and(
        eq(schema.issueNotifications.organizationId, auth.organization.localOrganizationId),
        eq(schema.issueNotifications.recipientUserId, auth.user.localUserId),
      )!,
      accessibleProjectsWhere,
    };
  }

  async list(
    auth: ApiAuthContext,
    query: { unreadOnly?: boolean; limit?: number; offset?: number },
  ): Promise<IssueNotificationListResult> {
    const limit = query.limit ?? 50;
    const offset = query.offset ?? 0;
    const { recipientWhere, accessibleProjectsWhere } = await this.recipientScopeWhere(auth);
    const filters: SQL[] = [recipientWhere, accessibleProjectsWhere];
    if (query.unreadOnly) {
      filters.push(isNull(schema.issueNotifications.readAt));
    }
    const where = and(...filters)!;

    const [totalRow] = await this.database
      .select({ total: count() })
      .from(schema.issueNotifications)
      .innerJoin(schema.projects, eq(schema.issueNotifications.projectId, schema.projects.id))
      .where(where);

    const rows = await this.database
      .select({
        id: schema.issueNotifications.id,
        organizationId: schema.issueNotifications.organizationId,
        // The joined project's id: this list has no glossary notifications, which have none.
        projectId: schema.projects.id,
        issueId: schema.issueNotifications.issueId,
        qaRunId: schema.issueNotifications.qaRunId,
        jobId: schema.issueNotifications.jobId,
        translationCommentId: schema.issueNotifications.translationCommentId,
        priority: sql<string | null>`${priorityValues.value} #>> '{}'`,
        type: schema.issueNotifications.type,
        payload: schema.issueNotifications.payload,
        readAt: schema.issueNotifications.readAt,
        createdAt: schema.issueNotifications.createdAt,
        actorUserId: schema.issueNotifications.actorUserId,
        actorFirstName: schema.users.firstName,
        actorLastName: schema.users.lastName,
        actorEmail: schema.users.email,
        actorAvatarUrl: schema.users.avatarUrl,
      })
      .from(schema.issueNotifications)
      .innerJoin(schema.projects, eq(schema.issueNotifications.projectId, schema.projects.id))
      .leftJoin(
        priorityColumns,
        and(
          eq(priorityColumns.organizationId, schema.issueNotifications.organizationId),
          eq(priorityColumns.projectId, schema.issueNotifications.projectId),
          eq(priorityColumns.key, "priority"),
        ),
      )
      .leftJoin(
        priorityValues,
        and(
          eq(priorityValues.issueId, schema.issueNotifications.issueId),
          eq(priorityValues.columnId, priorityColumns.id),
        ),
      )
      .leftJoin(schema.users, eq(schema.issueNotifications.actorUserId, schema.users.id))
      .where(where)
      .orderBy(desc(schema.issueNotifications.createdAt), desc(schema.issueNotifications.id))
      .limit(limit)
      .offset(offset);

    return {
      notifications: rows.map(mapNotificationRow),
      total: totalRow?.total ?? 0,
    };
  }

  async unreadCount(auth: ApiAuthContext): Promise<number> {
    const { recipientWhere, accessibleProjectsWhere } = await this.recipientScopeWhere(auth);
    const [row] = await this.database
      .select({ total: count() })
      .from(schema.issueNotifications)
      .innerJoin(schema.projects, eq(schema.issueNotifications.projectId, schema.projects.id))
      .where(
        and(recipientWhere, accessibleProjectsWhere, isNull(schema.issueNotifications.readAt)),
      );

    return row?.total ?? 0;
  }

  async getById(auth: ApiAuthContext, notificationId: string): Promise<IssueNotification | null> {
    const { recipientWhere, accessibleProjectsWhere } = await this.recipientScopeWhere(auth);
    const [row] = await this.database
      .select({
        id: schema.issueNotifications.id,
        organizationId: schema.issueNotifications.organizationId,
        // The joined project's id: this list has no glossary notifications, which have none.
        projectId: schema.projects.id,
        issueId: schema.issueNotifications.issueId,
        qaRunId: schema.issueNotifications.qaRunId,
        jobId: schema.issueNotifications.jobId,
        translationCommentId: schema.issueNotifications.translationCommentId,
        priority: sql<string | null>`${priorityValues.value} #>> '{}'`,
        type: schema.issueNotifications.type,
        payload: schema.issueNotifications.payload,
        readAt: schema.issueNotifications.readAt,
        createdAt: schema.issueNotifications.createdAt,
        actorUserId: schema.issueNotifications.actorUserId,
        actorFirstName: schema.users.firstName,
        actorLastName: schema.users.lastName,
        actorEmail: schema.users.email,
        actorAvatarUrl: schema.users.avatarUrl,
      })
      .from(schema.issueNotifications)
      .innerJoin(schema.projects, eq(schema.issueNotifications.projectId, schema.projects.id))
      .leftJoin(
        priorityColumns,
        and(
          eq(priorityColumns.organizationId, schema.issueNotifications.organizationId),
          eq(priorityColumns.projectId, schema.issueNotifications.projectId),
          eq(priorityColumns.key, "priority"),
        ),
      )
      .leftJoin(
        priorityValues,
        and(
          eq(priorityValues.issueId, schema.issueNotifications.issueId),
          eq(priorityValues.columnId, priorityColumns.id),
        ),
      )
      .leftJoin(schema.users, eq(schema.issueNotifications.actorUserId, schema.users.id))
      .where(
        and(
          recipientWhere,
          accessibleProjectsWhere,
          eq(schema.issueNotifications.id, notificationId),
        ),
      )
      .limit(1);

    return row ? mapNotificationRow(row) : null;
  }

  async markRead(
    auth: ApiAuthContext,
    notificationId: string,
  ): Promise<"marked" | "already_read" | "not_found"> {
    const existing = await this.getById(auth, notificationId);
    if (!existing) {
      return "not_found";
    }
    if (existing.readAt) {
      return "already_read";
    }

    await this.database
      .update(schema.issueNotifications)
      .set({ readAt: new Date() })
      .where(eq(schema.issueNotifications.id, existing.id));

    return "marked";
  }

  async markAllRead(auth: ApiAuthContext): Promise<number> {
    const { recipientWhere, accessibleProjectsWhere } = await this.recipientScopeWhere(auth);
    const accessibleIds = await this.database
      .select({ id: schema.issueNotifications.id })
      .from(schema.issueNotifications)
      .innerJoin(schema.projects, eq(schema.issueNotifications.projectId, schema.projects.id))
      .where(
        and(recipientWhere, accessibleProjectsWhere, isNull(schema.issueNotifications.readAt)),
      );

    if (accessibleIds.length === 0) {
      return 0;
    }

    const ids = accessibleIds.map((row) => row.id);
    const updated = await this.database
      .update(schema.issueNotifications)
      .set({ readAt: new Date() })
      .where(
        and(
          eq(schema.issueNotifications.recipientUserId, auth.user.localUserId),
          inArray(schema.issueNotifications.id, ids),
        ),
      )
      .returning({ id: schema.issueNotifications.id });

    return updated.length;
  }

  async safeFanOut(label: string, work: () => Promise<void>): Promise<void> {
    try {
      await work();
    } catch (error) {
      this.log.warn(
        {
          label,
          errorName: error instanceof Error ? error.name : "unknown",
        },
        "issue notification fan-out failed",
      );
    }
  }
}

export const issueNotificationService = new IssueNotificationService();
