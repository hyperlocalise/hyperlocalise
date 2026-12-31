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
import { and, eq, lte, notLike, sql } from "drizzle-orm";

import type { AutoTopupFailure } from "@/lib/billing/auto-topup-failure";
import { schema, type DatabaseClient } from "@/lib/database/client";
import { issueNotificationEmailService } from "@/lib/projects/issue-sheet/issue-notification-email-service";

import { insertNotifications } from "./insert-notifications";
import { listOperatorsByOrganization } from "./workspace-operators";

/** Between the dedupe key of a notice and its id, once a later top-up worked. */
const SETTLED = ":settled:";

/**
 * Tells the admins, who manage billing, that no AI credit was bought. Autumn tries again while the
 * balance is low, so each reason is told once a day, and a reached limit once a month, until one works.
 */
export async function notifyAutoTopupFailed(
  database: DatabaseClient,
  input: { organizationId: string; failure: AutoTopupFailure; occurredAt: Date },
): Promise<number> {
  const { organizationId, failure, occurredAt } = input;
  const [organization] = await database
    .select({ name: schema.organizations.name })
    .from(schema.organizations)
    .where(eq(schema.organizations.id, organizationId));
  if (!organization) return 0;
  const period = occurredAt
    .toISOString()
    .slice(0, failure === "monthly_limit" ? "2027-01".length : "2027-01-15".length);
  const operators = await listOperatorsByOrganization(database, [organizationId]);
  const notificationIds = await insertNotifications(
    database,
    (operators.get(organizationId) ?? [])
      .filter(({ role }) => role === "admin")
      .map(({ userId }) => ({
        organizationId,
        recipientUserId: userId,
        type: "auto_topup_failed" as const,
        dedupeKey: `auto_topup_failed:${organizationId}:${failure}:${period}`,
        payload: { issueTitle: organization.name, errorCode: failure },
        createdAt: occurredAt,
      })),
  );
  await issueNotificationEmailService.scheduleImmediateDelivery(notificationIds);
  return notificationIds.length;
}

/**
 * A top-up worked, so the notices of earlier failures no longer hold. They give up their dedupe key
 * too, also when someone had read them, so that a new failure in the same period is told again.
 */
export async function settleAutoTopupFailures(
  database: DatabaseClient,
  { organizationId, occurredAt }: { organizationId: string; occurredAt: Date },
): Promise<void> {
  const notifications = schema.issueNotifications;
  await database
    .update(notifications)
    .set({
      readAt: sql`coalesce(${notifications.readAt}, now())`,
      dedupeKey: sql`${notifications.dedupeKey} || ${SETTLED} || ${notifications.id}`,
    })
    .where(
      and(
        eq(notifications.organizationId, organizationId),
        eq(notifications.type, "auto_topup_failed"),
        notLike(notifications.dedupeKey, `%${SETTLED}%`),
        lte(notifications.createdAt, occurredAt),
      ),
    );
}
