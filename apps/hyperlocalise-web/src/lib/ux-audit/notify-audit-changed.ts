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
import { and, count, countDistinct, eq, isNull } from "drizzle-orm";

import { db, schema } from "@/lib/database/client";
import { insertNotifications } from "@/lib/notifications/insert-notifications";
import { issueNotificationEmailService } from "@/lib/projects/issue-sheet/issue-notification-email-service";

/**
 * Puts what a weekly audit found in the Inbox of the person who set it up. An audit that someone
 * started, or in which nothing changed, tells nobody. Safe to repeat.
 */
export async function notifyUxAuditChanged(auditId: string) {
  const { uxAudits, uxAuditMarkets, uxAuditFindings, uxAuditProblems, uxAuditSchedules } = schema;
  const [audit] = await db
    .select({
      organizationId: uxAudits.organizationId,
      siteKey: uxAudits.siteKey,
      recipientUserId: uxAuditSchedules.createdByUserId,
    })
    .from(uxAudits)
    .innerJoin(
      uxAuditSchedules,
      and(
        eq(uxAuditSchedules.organizationId, uxAudits.organizationId),
        eq(uxAuditSchedules.siteKey, uxAudits.siteKey),
      ),
    )
    .where(
      and(
        eq(uxAudits.id, auditId),
        eq(uxAudits.trigger, "weekly"),
        eq(uxAudits.status, "finished"),
      ),
    )
    .limit(1);
  if (!audit?.recipientUserId) return;

  const [found] = await db
    .select({ count: countDistinct(uxAuditFindings.problemId) })
    .from(uxAuditFindings)
    .innerJoin(uxAuditMarkets, eq(uxAuditMarkets.id, uxAuditFindings.auditMarketId))
    .innerJoin(uxAuditProblems, eq(uxAuditProblems.id, uxAuditFindings.problemId))
    .where(
      and(
        eq(uxAuditMarkets.auditId, auditId),
        eq(uxAuditFindings.isNew, true),
        isNull(uxAuditProblems.dismissedAt),
      ),
    );
  const [fixed] = await db
    .select({ count: count() })
    .from(uxAuditProblems)
    .innerJoin(uxAuditMarkets, eq(uxAuditMarkets.id, uxAuditProblems.fixedByMarketId))
    .where(and(eq(uxAuditMarkets.auditId, auditId), isNull(uxAuditProblems.dismissedAt)));
  const newProblemCount = found?.count ?? 0;
  const fixedProblemCount = fixed?.count ?? 0;
  if (newProblemCount + fixedProblemCount === 0) return;

  const notificationIds = await insertNotifications(db, [
    {
      organizationId: audit.organizationId,
      recipientUserId: audit.recipientUserId,
      type: "ux_audit_changed",
      dedupeKey: `ux_audit_changed:${auditId}`,
      payload: { issueTitle: audit.siteKey, newProblemCount, fixedProblemCount },
    },
  ]);
  await issueNotificationEmailService.scheduleImmediateDelivery(notificationIds);
}
