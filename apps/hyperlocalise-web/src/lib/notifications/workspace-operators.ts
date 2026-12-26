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
import { and, inArray } from "drizzle-orm";

import { isWorkspaceOperatorRole } from "@/api/auth/policy";
import { schema, type DatabaseClient } from "@/lib/database/client";
import type { OrganizationMembershipRole } from "@/lib/database/types";
import { isActiveOrganizationMembership } from "@/lib/workos/constants";
import { membershipIsNotVendor } from "@/lib/workos/vendor-membership";

export type Operators = { userId: string; role: OrganizationMembershipRole }[];

/** The people who may manage each workspace's workflows, automations and glossaries. */
export async function listOperatorsByOrganization(
  database: DatabaseClient,
  organizationIds: string[],
): Promise<Map<string, Operators>> {
  const memberships = schema.organizationMemberships;
  const members = await database
    .select({
      organizationId: memberships.organizationId,
      userId: memberships.userId,
      role: memberships.role,
      workosMembershipId: memberships.workosMembershipId,
    })
    .from(memberships)
    .where(and(inArray(memberships.organizationId, organizationIds), membershipIsNotVendor));
  const operators = members.filter(
    ({ role, workosMembershipId }) =>
      isWorkspaceOperatorRole(role) && isActiveOrganizationMembership(workosMembershipId),
  );
  return Map.groupBy(operators, ({ organizationId }) => organizationId);
}

/** Whether an email about these may still go to the person. */
export async function recipientIsOperator(
  { organizationId, recipientUserId }: { organizationId: string; recipientUserId: string },
  database: DatabaseClient,
  { adminOnly = false }: { adminOnly?: boolean } = {},
): Promise<boolean> {
  const operators = await listOperatorsByOrganization(database, [organizationId]);
  return (operators.get(organizationId) ?? []).some(
    ({ userId, role }) => userId === recipientUserId && (!adminOnly || role === "admin"),
  );
}
