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
import { and, eq, inArray, isNotNull, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import { vendorHomePath } from "@/api/auth/vendor-access";
import {
  DEFAULT_EMAIL_READER,
  emailSubjectLabel,
  unknownActorName,
  type EmailReader,
} from "@/emails/issue-inbox-notifications-copy";
import type {
  EmailNotificationItem,
  EmailNotificationSubjectKind,
} from "@/emails/issue-inbox-notifications-email";
import { normalizeAppLocale } from "@/lib/app-i18n/locales";
import { schema, type DatabaseClient } from "@/lib/database/client";
import type { IssueNotificationType, NotificationGroup } from "@/lib/database/schema/issue-sheet";
import type { UserHourCycle } from "@/lib/database/schema/user-preferences";
import { env } from "@/lib/env";
import { letsNotificationThrough } from "@/lib/notifications/notification-choices";
import {
  userNotificationPreferencesService,
  type UserNotificationPreferences,
} from "@/lib/notifications/user-notification-preferences-service";
import { recipientIsOperator } from "@/lib/notifications/workspace-operators";
import { mapWithConcurrency } from "@/lib/primitives/map-with-concurrency/map-with-concurrency";
import { findAvailableTask } from "@/lib/projects/jobs/task-audience";
import { recipientMayDecideApproval } from "@/lib/visual-workflows/human-approval-notifications";
import { vendorTeamMemberSql } from "@/lib/workos/vendor-membership";

import { AGENT_DISPLAY_NAME } from "./issue-comment-agent";
import { userHasIssueProjectAccess } from "./issue-sheet-assignee";
import { isJobComment } from "@/packages/inbox/following-updates/inbox-updates";

import { taskNotificationPath } from "./task-notification-path";

/**
 * What every way of sending notifications out of the app shares: reading them, who may still see
 * them, who wants them, and their words. By email: `issue-notification-email-service.ts`. By
 * Slack: `issue-notification-slack-service.ts`.
 */

const recipientUsers = alias(schema.users, "issue_notification_recipient_users");
const actorUsers = alias(schema.users, "issue_notification_actor_users");

const ACCESS_CONCURRENCY = 5;

export type NotificationRow = {
  id: string;
  organizationId: string;
  organizationSlug: string | null;
  organizationName: string;
  /** Null for what belongs to the workspace: glossaries, approval requests, failed runs, webhooks, AI credit, top-ups and plan requests. */
  projectId: string | null;
  projectName: string | null;
  glossaryId: string | null;
  approvalRequestId: string | null;
  issueId: string | null;
  jobId: string | null;
  /** The languages of the job, when it is about one. */
  jobLocales: string[] | null;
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
    externalStringId?: string;
    targetLocale?: string | null;
    targetLocales?: string[];
    errorsChange?: number;
    stringCount?: number;
    proposalCount?: number;
    openJobCount?: number;
    planFeatureId?: string;
    /** Why it failed, for `auto_topup_failed`. */
    errorCode?: string | null;
    wordCount?: number;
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
  recipientFirstName: string | null;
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

export function publicAppOrigin(): string {
  return env.HYPERLOCALISE_PUBLIC_APP_URL ?? "http://localhost:3000";
}

export function inboxUrl(organizationSlug: string): string {
  return `${publicAppOrigin()}/org/${encodeURIComponent(organizationSlug)}/inbox`;
}

function notificationUrl(organizationSlug: string, notificationId: string): string {
  return `${inboxUrl(organizationSlug)}/notifications/${encodeURIComponent(notificationId)}`;
}

/** Where a vendor starts: the Inbox is closed to them (`api/auth/vendor-access.ts`). */
export function vendorHomeUrl(organizationSlug: string): string {
  return `${publicAppOrigin()}${vendorHomePath(encodeURIComponent(organizationSlug))}`;
}

/** What a notification opens. A vendor goes to the task or its editor, among the few pages they have. */
function actionUrl(row: NotificationRow, organizationSlug: string): string {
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
export function knownTimeZone(value: string | null): string {
  if (!value) return DEFAULT_EMAIL_READER.timeZone;
  try {
    return new Intl.DateTimeFormat("en", { timeZone: value }).resolvedOptions().timeZone;
  } catch {
    return DEFAULT_EMAIL_READER.timeZone;
  }
}

export function emailReader(row: NotificationRow): EmailReader {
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

function subjectKind(row: NotificationRow): EmailNotificationSubjectKind {
  if (row.issueId) return "issue";
  if (row.jobId) return "job";
  if (row.translationCommentId) return "string";
  if (row.glossaryId) return "glossary";
  if (row.approvalRequestId) return "approval";
  if (row.type === "source_changed") return "strings";
  if (row.type === "run_failed") return "run";
  if (row.type === "guideline_source_failed") return "guideline";
  if (row.type === "project_due_soon" || row.type === "project_overdue") return "project";
  if (
    row.type === "ai_credit_low" ||
    row.type === "ai_credit_used_up" ||
    row.type === "auto_topup_failed"
  ) {
    return "aiCredit";
  }
  if (row.type === "plan_change_requested") return "plan";
  if (row.type === "webhook_stopped") return "webhook";
  if (row.type === "content_sync_failed") return "contentSync";
  return "qa";
}

function subjectLabel(
  row: NotificationRow,
  kind: EmailNotificationSubjectKind,
  intl: IntlShape,
): string {
  if (row.type === "query_answered") return emailSubjectLabel(intl, "query");
  if (kind === "issue") return issueLabel(row.issueId!);
  if (kind === "run" && row.payload.visualWorkflowId) return emailSubjectLabel(intl, "workflow");
  return emailSubjectLabel(intl, kind);
}

function subjectGroupKey(row: NotificationRow, kind: EmailNotificationSubjectKind): string {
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
    case "plan":
    case "webhook":
    case "contentSync":
      return `${kind}:${row.id}`;
  }
}

/** The language of the string it is about, else those of the job. */
function languagesOf({ payload, jobLocales }: NotificationRow): string[] {
  if (payload.targetLocale) return [payload.targetLocale];
  return payload.targetLocales ?? jobLocales ?? [];
}

export function toEmailItem(
  row: NotificationRow,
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
    isJobComment: isJobComment(row),
    groupKey: subjectGroupKey(row, kind),
    issueId: row.issueId,
    issueTitle: row.payload.issueTitle,
    issueLabel: subjectLabel(row, kind, intl),
    actorName,
    actorAvatarUrl: row.actorAvatarUrl,
    actorInitials: actorInitials(actorName),
    actionHref: actionUrl(row, organizationSlug),
    projectName: row.projectName,
    targetLocales: languagesOf(row),
    excerpt: row.payload.commentExcerpt ?? row.payload.declineReason ?? null,
    errorsChange: row.payload.errorsChange ?? null,
    stringCount: row.payload.stringCount ?? null,
    proposalCount: row.payload.proposalCount ?? null,
    openJobCount: row.payload.openJobCount ?? null,
    planFeatureId: row.payload.planFeatureId ?? null,
    autoTopupFailure: row.type === "auto_topup_failed" ? (row.payload.errorCode ?? null) : null,
    wordCount: row.payload.wordCount ?? null,
    dueAt: row.payload.dueAt ?? null,
    previousDueAt: row.payload.previousDueAt ?? null,
    urgentFiles: row.payload.urgent ? [] : row.payload.urgentFiles?.map((file) => file.path),
  };
}

export async function loadNotificationRows(
  notificationIds: string[],
  database: DatabaseClient,
): Promise<NotificationRow[]> {
  if (notificationIds.length === 0) {
    return [];
  }

  const rows = await database
    .select({
      id: schema.issueNotifications.id,
      organizationId: schema.issueNotifications.organizationId,
      organizationSlug: schema.organizations.slug,
      organizationName: schema.organizations.name,
      projectId: schema.issueNotifications.projectId,
      projectName: schema.projects.name,
      glossaryId: schema.issueNotifications.glossaryId,
      approvalRequestId: schema.issueNotifications.approvalRequestId,
      issueId: schema.issueNotifications.issueId,
      jobId: schema.issueNotifications.jobId,
      jobLocales: sql<
        string[] | null
      >`case when jsonb_typeof(${schema.jobs.inputPayload} -> 'targetLocales') = 'array' then ${schema.jobs.inputPayload} -> 'targetLocales' end`,
      translationCommentId: schema.issueNotifications.translationCommentId,
      type: schema.issueNotifications.type,
      payload: schema.issueNotifications.payload,
      recipientUserId: schema.issueNotifications.recipientUserId,
      recipientEmail: recipientUsers.email,
      recipientFirstName: recipientUsers.firstName,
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
    .leftJoin(schema.projects, eq(schema.projects.id, schema.issueNotifications.projectId))
    .leftJoin(schema.jobs, eq(schema.jobs.id, schema.issueNotifications.jobId))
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

/** Splits notifications by what their readers chose for one channel, by group and by project. */
export async function partitionByChoice(
  rows: NotificationRow[],
  offFor: (preferences: UserNotificationPreferences) => readonly NotificationGroup[],
  database: DatabaseClient,
): Promise<{ chosen: NotificationRow[]; unwantedIds: string[] }> {
  const chosen: NotificationRow[] = [];
  const unwantedIds: string[] = [];
  const recipientUserIds = [...new Set(rows.map((row) => row.recipientUserId))];
  await mapWithConcurrency(recipientUserIds, ACCESS_CONCURRENCY, async (userId) => {
    const own = rows.filter((row) => row.recipientUserId === userId);
    const projectIds = own.flatMap(({ projectId }) => (projectId ? [projectId] : []));
    const off = offFor(await userNotificationPreferencesService.getForUser(userId, database));
    const levels = await userNotificationPreferencesService.getProjectLevels(
      userId,
      [...new Set(projectIds)],
      database,
    );
    for (const row of own) {
      const projectLevel = row.projectId ? levels.get(row.projectId) : null;
      if (letsNotificationThrough(row.type, { off, projectLevel })) chosen.push(row);
      else unwantedIds.push(row.id);
    }
  });
  return { chosen, unwantedIds };
}

/**
 * Inbox list/get hide notifications for projects the recipient cannot access.
 * What is sent must apply the same gate — otherwise mention/watch rows leak issue titles
 * and comment excerpts across team boundaries, and inaccessible rows can stall digest.
 */
export async function partitionByProjectAccess(
  rows: NotificationRow[],
  database: DatabaseClient,
): Promise<{ accessible: NotificationRow[]; inaccessible: NotificationRow[] }> {
  const accessible: NotificationRow[] = [];
  const inaccessible: NotificationRow[] = [];

  await mapWithConcurrency(rows, ACCESS_CONCURRENCY, async (row) => {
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
        row.type === "auto_topup_failed" ||
        row.type === "plan_change_requested" ||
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

async function recipientOwnsJob(
  row: Pick<NotificationRow, "jobId" | "organizationId" | "recipientUserId">,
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
  row: Pick<NotificationRow, "jobId" | "organizationId" | "recipientUserId">,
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
  row: Pick<NotificationRow, "glossaryId" | "organizationId" | "recipientUserId">,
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
