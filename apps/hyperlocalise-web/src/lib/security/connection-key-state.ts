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

import { schema, type DatabaseClient } from "@/lib/database/client";

/**
 * State of the API key behind a plugin connection. `owner_left`: the key was revoked, and its owner
 * is no longer a member. Removing a member revokes their keys.
 */
export type ConnectionKeyState = "active" | "revoked" | "owner_left";

export async function readConnectionKeyState(
  database: DatabaseClient,
  input: { organizationId: string; apiKeyId: string },
): Promise<ConnectionKeyState> {
  const [apiKey] = await database
    .select({
      revokedAt: schema.organizationApiKeys.revokedAt,
      ownerMembershipId: schema.organizationMemberships.id,
    })
    .from(schema.organizationApiKeys)
    .leftJoin(
      schema.organizationMemberships,
      and(
        eq(schema.organizationMemberships.userId, schema.organizationApiKeys.createdByUserId),
        eq(
          schema.organizationMemberships.organizationId,
          schema.organizationApiKeys.organizationId,
        ),
      ),
    )
    .where(
      and(
        eq(schema.organizationApiKeys.id, input.apiKeyId),
        eq(schema.organizationApiKeys.organizationId, input.organizationId),
      ),
    )
    .limit(1);
  if (!apiKey) {
    return "revoked";
  }
  if (!apiKey.revokedAt) {
    return "active";
  }
  return apiKey.ownerMembershipId ? "revoked" : "owner_left";
}
