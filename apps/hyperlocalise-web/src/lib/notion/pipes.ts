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
import { eq } from "drizzle-orm";

import { db, schema } from "@/lib/database/client";
import { getPipesAccountStatus } from "@/lib/pipes/accounts";

import { NOTION_PIPES_SLUG } from "./constants";

/** Whose Notion account an automation uses: the person who saves it, else its author. */
export async function resolveNotionPipesWorkosUserId(input: {
  workosUserId?: string | null;
  localUserId?: string | null;
}): Promise<string | null> {
  const explicit = input.workosUserId?.trim();
  if (explicit || !input.localUserId) {
    return explicit || null;
  }
  const [user] = await db
    .select({ workosUserId: schema.users.workosUserId })
    .from(schema.users)
    .where(eq(schema.users.id, input.localUserId))
    .limit(1);
  return user?.workosUserId ?? null;
}

export async function getNotionPipesConnectionStatus(input: {
  localOrganizationId: string;
  workosUserId: string;
}) {
  return getPipesAccountStatus({ provider: NOTION_PIPES_SLUG, ...input });
}
