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
import { and, eq } from "drizzle-orm";

import { isWorkspaceOperatorRole } from "@/api/auth/policy";
import { schema, type DatabaseClient } from "@/lib/database/client";
import { isActiveOrganizationMembership } from "@/lib/workos/constants";
import { membershipIsNotVendor } from "@/lib/workos/vendor-membership";

/** The people who may manage the workspace's workflows, automations and glossaries. */
export async function listOperators(database: DatabaseClient, organizationId: string) {
  const memberships = schema.organizationMemberships;
  const members = await database
    .select({
      userId: memberships.userId,
      role: memberships.role,
      workosMembershipId: memberships.workosMembershipId,
    })
    .from(memberships)
    .where(and(eq(memberships.organizationId, organizationId), membershipIsNotVendor));
  return members.filter(
    ({ role, workosMembershipId }) =>
      isWorkspaceOperatorRole(role) && isActiveOrganizationMembership(workosMembershipId),
  );
}

/** Whether an email about these may still go to the person. */
export async function recipientIsOperator(
  { organizationId, recipientUserId }: { organizationId: string; recipientUserId: string },
  database: DatabaseClient,
): Promise<boolean> {
  const operators = await listOperators(database, organizationId);
  return operators.some(({ userId }) => userId === recipientUserId);
}
