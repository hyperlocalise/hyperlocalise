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

import { and, eq, gt, inArray, isNull, or, sql } from "drizzle-orm";

import { db, schema, type DatabaseClient } from "@/lib/database/client";
import { isActiveOrganizationMembership } from "@/lib/workos/constants";
import { membershipIsNotVendor } from "@/lib/workos/vendor-membership";

type ApprovalRequest = typeof schema.visualWorkflowApprovalRequests.$inferSelect;
type Reviewer = Pick<ApprovalRequest, "organizationId" | "reviewerType" | "reviewerId">;

/** The reminder comes when a quarter of the time to decide is left, and at most a day before. */
const REMINDER_SHARE = 0.25;
const REMINDER_MAX_WINDOW = "1 day";

/**
 * The people who may decide a request: the reviewer, or everyone in the reviewing team. Only active
 * members, and never a vendor, who has no Inbox to approve from. The Go service applies the same
 * rule when it lists notifications (`approvalReviewerSQL` in notifications.go).
 */
async function listReviewerUserIds(
  { organizationId, reviewerType, reviewerId }: Reviewer,
  database: DatabaseClient,
): Promise<string[]> {
  const memberships = schema.organizationMemberships;
  const isReviewer =
    reviewerType === "user"
      ? or(sql`${schema.users.id}::text = ${reviewerId}`, eq(schema.users.workosUserId, reviewerId))
      : sql`exists (
          select 1 from ${schema.teamMemberships} rtm
          join ${schema.teams} rt on rt.id = rtm.team_id
          where rtm.team_id::text = ${reviewerId}
            and rtm.user_id = ${schema.users.id}
            and rt.organization_id = ${organizationId}
        )`;
  const members = await database
    .select({ userId: memberships.userId, workosMembershipId: memberships.workosMembershipId })
    .from(memberships)
    .innerJoin(schema.users, eq(schema.users.id, memberships.userId))
    .where(and(eq(memberships.organizationId, organizationId), membershipIsNotVendor, isReviewer));
  return members
    .filter(({ workosMembershipId }) => isActiveOrganizationMembership(workosMembershipId))
    .map(({ userId }) => userId);
}

/**
 * Adds a notification for everyone who may decide the request, in the transaction that makes it, so
 * that neither exists without the other. Returns their ids, to email once it has committed.
 */
export async function addApprovalNotifications(
  request: ApprovalRequest,
  database: DatabaseClient,
): Promise<string[]> {
  const [workflow] = await database
    .select({ name: schema.visualWorkflows.name })
    .from(schema.visualWorkflowRuns)
    .innerJoin(
      schema.visualWorkflows,
      eq(schema.visualWorkflows.id, schema.visualWorkflowRuns.visualWorkflowId),
    )
    .where(eq(schema.visualWorkflowRuns.id, request.runId))
    .limit(1);
  const reviewerIds = await listReviewerUserIds(request, database);
  if (!workflow || reviewerIds.length === 0) return [];

  const inserted = await database
    .insert(schema.issueNotifications)
    .values(
      reviewerIds.map((recipientUserId) => ({
        organizationId: request.organizationId,
        recipientUserId,
        approvalRequestId: request.id,
        type: "approval_requested" as const,
        dedupeKey: `approval:${request.id}`,
        // Not the prompt: it is stored encrypted, and read only by opening the request.
        payload: {
          issueTitle: workflow.name,
          dueAt: request.expiresAt.toISOString(),
          ...(request.interactionId ? { interactionId: request.interactionId } : {}),
        },
      })),
    )
    .onConflictDoNothing({
      target: [schema.issueNotifications.recipientUserId, schema.issueNotifications.dedupeKey],
    })
    .returning({ id: schema.issueNotifications.id });
  return inserted.map(({ id }) => id);
}

/** Once a request is decided, expired or cancelled, it asks nobody any more. */
export async function markApprovalNotificationsRead(
  requestIds: string[],
  now: Date,
  database: DatabaseClient,
): Promise<void> {
  if (requestIds.length === 0) return;
  await database
    .update(schema.issueNotifications)
    .set({ readAt: now })
    .where(
      and(
        inArray(schema.issueNotifications.approvalRequestId, requestIds),
        isNull(schema.issueNotifications.readAt),
      ),
    );
}

/** Whether an email may still ask the recipient: the request waits, and they may decide it. */
export async function recipientMayDecideApproval(
  { approvalRequestId, recipientUserId }: { approvalRequestId: string; recipientUserId: string },
  database: DatabaseClient,
): Promise<boolean> {
  const requests = schema.visualWorkflowApprovalRequests;
  const [request] = await database
    .select()
    .from(requests)
    .where(
      and(
        eq(requests.id, approvalRequestId),
        eq(requests.status, "pending"),
        gt(requests.expiresAt, new Date()),
      ),
    )
    .limit(1);
  if (!request) return false;
  return (await listReviewerUserIds(request, database)).includes(recipientUserId);
}

/**
 * Reminds the people whose approval request is about to expire. The reminder takes the place of the
 * first notice, unread again and at the top of the Inbox, so a request is never listed twice and a
 * second sweep finds nothing to remind of.
 */
export async function runApprovalReminderSweep(
  { now = new Date() }: { now?: Date } = {},
  database: DatabaseClient = db,
): Promise<number> {
  const notifications = schema.issueNotifications;
  const requests = schema.visualWorkflowApprovalRequests;
  const reminded = await database
    .update(notifications)
    .set({ type: "approval_due_soon", readAt: null, emailedAt: null, createdAt: now })
    .from(requests)
    .where(
      and(
        eq(notifications.type, "approval_requested"),
        eq(requests.id, notifications.approvalRequestId),
        eq(requests.status, "pending"),
        gt(requests.expiresAt, now),
        sql`${requests.expiresAt} - least(
          (${requests.expiresAt} - ${requests.createdAt}) * ${REMINDER_SHARE}::float8,
          ${REMINDER_MAX_WINDOW}::interval
        ) <= ${now.toISOString()}::timestamptz`,
      ),
    )
    .returning({ id: notifications.id });
  await emailApprovalNotifications(reminded.map(({ id }) => id));
  return reminded.length;
}

/** Sends to those who chose immediate email. The rest is left to the digest. */
export async function emailApprovalNotifications(notificationIds: string[]): Promise<void> {
  // Loaded when needed: the email service asks this module who may decide a request.
  const { issueNotificationEmailService } =
    await import("@/lib/projects/issue-sheet/issue-notification-email-service");
  await issueNotificationEmailService.scheduleImmediateDelivery(notificationIds);
}
