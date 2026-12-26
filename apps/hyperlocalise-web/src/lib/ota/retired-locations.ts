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
import { and, desc, eq, inArray, isNull, ne } from "drizzle-orm";

import { db, schema, type DatabaseClient, type DatabaseTransaction } from "@/lib/database/client";
import type { OtaRetiredLocationReason } from "@/lib/database/schema/ota";
import type { OrganizationCdnDestination, OtaDistribution, OtaRelease } from "@/lib/database/types";

import { hostedOtaPublicBaseUrl, otaManifestUrl } from "./urls";

export type OtaRetiredLocation = typeof schema.otaRetiredLocations.$inferSelect;

/** A retired location as the distribution page reads it. */
export type OtaRetiredLocationView = {
  id: string;
  hosted: boolean;
  /** Null for the hosted CDN. */
  destinationName: string | null;
  bucket: string | null;
  publicHash: string;
  manifestUrl: string;
  reason: OtaRetiredLocationReason;
  retiredAt: string;
  /** Null while files may still be there. */
  cleanedAt: string | null;
  /** The saved connection was removed, so only the bucket's owner can delete what is left. */
  connectionRemoved: boolean;
};

export function toRetiredLocationView(row: OtaRetiredLocation): OtaRetiredLocationView {
  return {
    id: row.id,
    hosted: row.hosted,
    destinationName: row.destinationName,
    bucket: row.bucket,
    publicHash: row.publicHash,
    manifestUrl: otaManifestUrl(row.publicBaseUrl, row.publicHash),
    reason: row.reason,
    retiredAt: row.retiredAt.toISOString(),
    cleanedAt: row.cleanedAt?.toISOString() ?? null,
    connectionRemoved: !row.hosted && row.destinationId === null,
  };
}

/** Records that apps should no longer read `distribution` at the address it has in `input`. */
export async function retireOtaLocation(
  input: {
    distribution: Pick<OtaDistribution, "id" | "organizationId" | "destinationId">;
    destination: Pick<OrganizationCdnDestination, "name" | "bucket" | "publicBaseUrl"> | null;
    publicHash: string;
    reason: OtaRetiredLocationReason;
    /** False when nothing was ever published there, so there is nothing to delete. */
    hasFiles: boolean;
    /** The release apps keep getting at this address; set when it moves away. */
    served?: Pick<OtaRelease, "id" | "manifest">;
  },
  tx: DatabaseTransaction,
): Promise<void> {
  const { distribution, destination } = input;
  const now = new Date();
  await tx.insert(schema.otaRetiredLocations).values({
    organizationId: distribution.organizationId,
    distributionId: distribution.id,
    destinationId: distribution.destinationId,
    hosted: distribution.destinationId === null,
    destinationName: destination?.name ?? null,
    bucket: destination?.bucket ?? null,
    publicBaseUrl: destination?.publicBaseUrl ?? hostedOtaPublicBaseUrl(),
    publicHash: input.publicHash,
    ...(distribution.destinationId === null && input.served
      ? { servedReleaseId: input.served.id, servedManifest: input.served.manifest }
      : {}),
    reason: input.reason,
    retiredAt: now,
    cleanedAt: input.hasFiles ? null : now,
  });
}

/** Every former address of these distributions, newest first. */
export async function loadRetiredOtaLocations(
  distributionIds: readonly string[],
  client: DatabaseClient = db,
): Promise<OtaRetiredLocation[]> {
  if (distributionIds.length === 0) {
    return [];
  }
  return client
    .select()
    .from(schema.otaRetiredLocations)
    .where(inArray(schema.otaRetiredLocations.distributionId, [...distributionIds]))
    .orderBy(desc(schema.otaRetiredLocations.retiredAt));
}

/**
 * Retired locations whose files should be gone. A live distribution keeps the ones at its current
 * hash: those are old destinations that apps may still read after a move.
 */
export async function loadLeftoverOtaLocations(
  distribution: Pick<OtaDistribution, "id" | "publicHash" | "revokedAt">,
  client: DatabaseClient = db,
): Promise<OtaRetiredLocation[]> {
  return client
    .select()
    .from(schema.otaRetiredLocations)
    .where(
      and(
        eq(schema.otaRetiredLocations.distributionId, distribution.id),
        isNull(schema.otaRetiredLocations.cleanedAt),
        distribution.revokedAt
          ? undefined
          : ne(schema.otaRetiredLocations.publicHash, distribution.publicHash),
      ),
    );
}
