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
import { desc, eq } from "drizzle-orm";

import { db, schema } from "@/lib/database/client";
import type { OtaDistribution, OtaRelease } from "@/lib/database/types";
import { createLogger, serializeErrorForLog } from "@/lib/log";
import { err, isErr, ok, type Result } from "@/lib/primitives/result/results";

import {
  cdnDestinationToS3Location,
  decryptCdnDestinationSecret,
  getCdnDestination,
} from "./destinations";
import {
  copyOtaPrefix,
  deleteOtaPrefix,
  manifestArtifactPointer,
  publishOtaSnapshot,
} from "./publisher";
import {
  createS3OtaObjectStore,
  hostedOtaS3Location,
  invalidateOtaCloudFront,
  type OtaCachePurgeStatus,
  type OtaS3Location,
} from "./s3-store";
import { buildOtaReleaseSnapshot, otaSnapshotContents, type OtaSnapshotError } from "./snapshot";
import type { OtaObjectStore } from "./store";
import { hostedOtaPublicBaseUrl, otaManifestUrl } from "./urls";
import { otaDistributionWriter, type OtaDistributionWriterError } from "./writer";

const logger = createLogger("ota-release");

export type OtaPublishError =
  | OtaDistributionWriterError
  | OtaSnapshotError
  | { code: "hosted_cdn_not_configured" }
  | { code: "destination_credentials_invalid" }
  | { code: "publish_failed"; message: string };

export type OtaResolvedTarget = {
  store: OtaObjectStore | null;
  publicBaseUrl: string;
};

let hostedStoreOverride: OtaObjectStore | null = null;
let objectStoreFactoryForTests: ((location: OtaS3Location) => OtaObjectStore) | null = null;

export function setHostedOtaObjectStoreForTests(store: OtaObjectStore | null) {
  hostedStoreOverride = store;
}

export function setOtaObjectStoreFactoryForTests(
  factory: ((location: OtaS3Location) => OtaObjectStore) | null,
) {
  objectStoreFactoryForTests = factory;
}

function objectStoreFor(location: OtaS3Location): OtaObjectStore {
  return objectStoreFactoryForTests?.(location) ?? createS3OtaObjectStore(location);
}

export function hostedOtaObjectStore(): OtaObjectStore | null {
  if (hostedStoreOverride) {
    return hostedStoreOverride;
  }
  const location = hostedOtaS3Location();
  if (!location) {
    return null;
  }
  return objectStoreFor(location);
}

async function invalidateHostedPrefix(
  distribution: OtaDistribution,
  hashes: readonly string[],
): Promise<OtaCachePurgeStatus> {
  if (distribution.destinationId) {
    return "customer_cdn";
  }
  return invalidateOtaCloudFront(hashes);
}

export async function resolveOtaPublishTarget(
  distribution: OtaDistribution,
): Promise<Result<OtaResolvedTarget, OtaPublishError>> {
  if (!distribution.destinationId) {
    return ok({
      store: hostedOtaObjectStore(),
      publicBaseUrl: hostedOtaPublicBaseUrl(),
    });
  }

  const destination = await getCdnDestination({
    organizationId: distribution.organizationId,
    destinationId: distribution.destinationId,
  });
  if (!destination) {
    return err({ code: "destination_not_found" });
  }
  const secret = decryptCdnDestinationSecret(destination);
  if (isErr(secret)) {
    return err({ code: "destination_credentials_invalid" });
  }
  return ok({
    store: objectStoreFor(cdnDestinationToS3Location(destination, secret.value)),
    publicBaseUrl: destination.publicBaseUrl,
  });
}

async function loadDistribution(distributionId: string): Promise<OtaDistribution | null> {
  const [row] = await db
    .select()
    .from(schema.otaDistributions)
    .where(eq(schema.otaDistributions.id, distributionId))
    .limit(1);
  return row ?? null;
}

async function loadLatestRelease(distributionId: string): Promise<OtaRelease | null> {
  const [row] = await db
    .select()
    .from(schema.otaReleases)
    .where(eq(schema.otaReleases.distributionId, distributionId))
    .orderBy(desc(schema.otaReleases.sequence))
    .limit(1);
  return row ?? null;
}

export async function publishOtaDistributionRelease(input: {
  distributionId: string;
  actorUserId: string;
}): Promise<
  Result<
    { release: OtaRelease; manifestUrl: string; cachePurge: OtaCachePurgeStatus },
    OtaPublishError
  >
> {
  const distribution = await loadDistribution(input.distributionId);
  if (!distribution) {
    return err({ code: "distribution_not_found" });
  }
  if (distribution.revokedAt) {
    return err({ code: "revoked" });
  }

  const [project] = await db
    .select({
      sourceLocale: schema.projects.sourceLocale,
      approvedTranslationsOnSourceChange: schema.projects.approvedTranslationsOnSourceChange,
    })
    .from(schema.projects)
    .where(eq(schema.projects.id, distribution.projectId))
    .limit(1);

  let publicBaseUrl = hostedOtaPublicBaseUrl();
  let store: OtaObjectStore | null = null;
  if (distribution.destinationId) {
    const target = await resolveOtaPublishTarget(distribution);
    if (!target.ok) {
      return target;
    }
    publicBaseUrl = target.value.publicBaseUrl;
    store = target.value.store;
  } else {
    store = hostedOtaObjectStore();
  }

  const snapshotResult = await buildOtaReleaseSnapshot({
    organizationId: distribution.organizationId,
    projectId: distribution.projectId,
    fileIds: distribution.fileIds,
    locales: distribution.locales,
    format: distribution.format,
    sourceLocale: project?.sourceLocale ?? null,
    approvedTranslationsOnSourceChange:
      project?.approvedTranslationsOnSourceChange ?? "needs_review",
    branchName: distribution.branchName,
  });
  if (!snapshotResult.ok) {
    return snapshotResult;
  }
  const snapshot = snapshotResult.value;

  if (store) {
    try {
      await publishOtaSnapshot({
        store,
        hash: distribution.publicHash,
        format: distribution.format,
        snapshot,
      });
    } catch (error) {
      logger.error("ota_publish_failed", { error: serializeErrorForLog(error) });
      return err({ code: "publish_failed", message: "Could not write the CDN snapshot." });
    }
  }

  const released = await otaDistributionWriter.release({
    distributionId: distribution.id,
    actorUserId: input.actorUserId,
    artifactPointer: store ? manifestArtifactPointer(distribution.publicHash) : null,
    manifest: snapshot.manifest,
    contents: otaSnapshotContents(snapshot),
    expectedDestinationId: distribution.destinationId,
  });
  if (!released.ok) {
    // On `destination_changed`, settings moved this draft while its files were being written.
    // The files stay where they were: object keys are only `{hash}/...`, so another destination
    // on the same bucket may already hold a newer successful release at this prefix, and deleting
    // it here would take that release's files away. Nothing references the leftovers: the draft
    // was never released at the old destination, so no release row or manifest URL points there.
    return released;
  }

  const cachePurge = await invalidateHostedPrefix(distribution, [distribution.publicHash]);
  return ok({
    release: released.value,
    manifestUrl: otaManifestUrl(publicBaseUrl, distribution.publicHash),
    cachePurge,
  });
}

export async function rotateOtaDistributionHash(input: {
  distributionId: string;
  actorUserId: string;
}): Promise<
  Result<
    { distribution: OtaDistribution; previousHash: string; cachePurge: OtaCachePurgeStatus },
    OtaPublishError
  >
> {
  const existing = await loadDistribution(input.distributionId);
  if (!existing) {
    return err({ code: "distribution_not_found" });
  }
  if (existing.revokedAt) {
    return err({ code: "revoked" });
  }

  const store = await resolveOtaPublishTarget(existing);
  if (!store.ok) {
    return store;
  }

  const latest = await loadLatestRelease(existing.id);
  const rotated = await otaDistributionWriter.rotate({
    distributionId: existing.id,
    actorUserId: input.actorUserId,
  });
  if (!rotated.ok) {
    return rotated;
  }

  if (latest?.status === "success" && store.value.store) {
    try {
      const copied = await copyOtaPrefix(
        store.value.store,
        rotated.value.previousHash,
        rotated.value.distribution.publicHash,
      );
      if (copied === 0) {
        throw new Error("empty_ota_prefix");
      }
    } catch (error) {
      try {
        await deleteOtaPrefix(store.value.store, rotated.value.distribution.publicHash);
      } catch (cleanupError) {
        logger.error("ota_rotate_rollback_delete_failed", {
          error: serializeErrorForLog(cleanupError),
        });
      }
      await db
        .update(schema.otaDistributions)
        .set({
          publicHash: rotated.value.previousHash,
          updatedByUserId: input.actorUserId,
          updatedAt: new Date(),
        })
        .where(eq(schema.otaDistributions.id, existing.id));
      logger.error("ota_rotate_copy_failed", { error: serializeErrorForLog(error) });
      return err({
        code: "publish_failed",
        message: "Could not copy the published snapshot to the new hash.",
      });
    }
  }

  if (store.value.store) {
    try {
      await deleteOtaPrefix(store.value.store, rotated.value.previousHash);
    } catch (error) {
      logger.error("ota_rotate_delete_failed", { error: serializeErrorForLog(error) });
    }
  }
  const cachePurge = await invalidateHostedPrefix(existing, [
    rotated.value.previousHash,
    rotated.value.distribution.publicHash,
  ]);
  return ok({ ...rotated.value, cachePurge });
}

export async function revokeOtaDistributionAndPurge(input: {
  distributionId: string;
  actorUserId: string;
}): Promise<
  Result<
    // `cachePurge` is null when nothing was published to purge (already revoked, or no store).
    { distribution: OtaDistribution; cachePurge: OtaCachePurgeStatus | null },
    OtaPublishError
  >
> {
  const existing = await loadDistribution(input.distributionId);
  if (!existing) {
    return err({ code: "distribution_not_found" });
  }

  const target = existing.revokedAt ? null : await resolveOtaPublishTarget(existing);
  if (target && !target.ok && target.error.code !== "hosted_cdn_not_configured") {
    return target;
  }

  const revoked = await otaDistributionWriter.revoke({
    distributionId: existing.id,
    actorUserId: input.actorUserId,
  });
  if (!revoked.ok) {
    return revoked;
  }

  let cachePurge: OtaCachePurgeStatus | null = null;
  if (target?.ok && target.value.store) {
    try {
      await deleteOtaPrefix(target.value.store, existing.publicHash);
    } catch (error) {
      logger.error("ota_revoke_delete_failed", { error: serializeErrorForLog(error) });
    }
    cachePurge = await invalidateHostedPrefix(existing, [existing.publicHash]);
  }

  return ok({ distribution: revoked.value, cachePurge });
}
