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

import { db, schema, type DatabaseClient } from "@/lib/database/client";

import { isStoryblokRegion } from "./constants";
import type { StoryblokConnectionSummary } from "./types";

type StoryblokConnectionRow = typeof schema.storyblokConnections.$inferSelect;

function serializeConnection(connection: StoryblokConnectionRow): StoryblokConnectionSummary {
  return {
    id: connection.id,
    organizationId: connection.organizationId,
    displayName: connection.displayName,
    spaceId: connection.spaceId,
    region: isStoryblokRegion(connection.region) ? connection.region : "eu",
    folderSlugs: connection.folderSlugs ?? [],
    pipesWorkosUserId: connection.pipesWorkosUserId,
    enabled: connection.enabled,
    validationStatus: connection.validationStatus as StoryblokConnectionSummary["validationStatus"],
    validationMessage: connection.validationMessage,
    lastValidatedAt: connection.lastValidatedAt?.toISOString() ?? null,
    maskedTokenSuffix: connection.maskedTokenSuffix,
  };
}

export async function getStoryblokConnection(input: {
  organizationId: string;
  connectionId: string;
  db?: DatabaseClient;
}): Promise<StoryblokConnectionSummary | null> {
  const database = input.db ?? db;
  const [connection] = await database
    .select()
    .from(schema.storyblokConnections)
    .where(
      and(
        eq(schema.storyblokConnections.organizationId, input.organizationId),
        eq(schema.storyblokConnections.id, input.connectionId),
      ),
    )
    .limit(1);

  return connection ? serializeConnection(connection) : null;
}
