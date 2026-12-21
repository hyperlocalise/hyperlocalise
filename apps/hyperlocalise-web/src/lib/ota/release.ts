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
import { and, desc, eq } from "drizzle-orm";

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
import {
  otaContentIdentity,
  otaReleasePreviewId,
  prepareOtaRelease,
  type OtaReviewBlocker,
} from "./release-review";
import { otaSnapshotContents, type OtaSnapshotError } from "./snapshot";
import type { OtaObjectStore } from "./store";
import { hostedOtaPublicBaseUrl, otaContentUrl, otaManifestUrl } from "./urls";
import { otaDistributionWriter, type OtaDistributionWriterError } from "./writer";

const logger = createLogger("ota-release");

export type OtaPublishError =
  | OtaDistributionWriterError
  | OtaSnapshotError
  | { code: "hosted_cdn_not_configured" }
  | { code: "destination_credentials_invalid" }
  | { code: "publish_failed"; message: string }
  | { code: OtaReviewBlocker }
  /** The content changed after the reviewer saw it. */
  | { code: "preview_stale"; previewId: string }
  /** Locales that have strings live and would ship empty files, unacknowledged. */
  | { code: "emptied_locales"; locales: string[] };

/** Where a release goes: Hyperlocalise's CDN, or a workspace's own bucket. */
export type OtaReleaseDestination = { kind: "hosted" } | { kind: "custom"; name: string | null };

export type OtaResolvedTarget = {
  store: OtaObjectStore | null;
  publicBaseUrl: string;
  destination: OtaReleaseDestination;
};

/** What a reviewer needs to confirm a release is live, and to hand it to the app team. */
export type OtaReleaseReceipt = {
  releaseId: string;
  sequence: number;
  releasedAt: string;
  /** The manifest's `timestamp`; apps compare it to pick up a new release. */
  timestamp: number;
  /** The review id this release delivers; see `otaReleasePreviewId`. */
  previewId: string;
  destination: OtaReleaseDestination;
  publicHash: string;
  manifestUrl: string;
  /** One file apps download, to open as a check. Null when the release ships no files. */
  exampleContentUrl: string | null;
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
      destination: { kind: "hosted" },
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
    destination: { kind: "custom", name: destination.name },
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

/** The release apps get now: the latest successful one. */
async function loadLiveRelease(distributionId: string): Promise<OtaRelease | null> {
  const [row] = await db
    .select()
    .from(schema.otaReleases)
    .where(
      and(
        eq(schema.otaReleases.distributionId, distributionId),
        eq(schema.otaReleases.status, "success"),
      ),
    )
    .orderBy(desc(schema.otaReleases.sequence))
    .limit(1);
  return row ?? null;
}

function firstContentPath(manifest: OtaRelease["manifest"]): string | null {
  for (const locale of manifest.languages) {
    const [path] = manifest.content[locale] ?? [];
    if (path) {
      return path;
    }
  }
  return null;
}

export function otaReleaseReceipt(input: {
  distribution: Pick<OtaDistribution, "publicHash" | "destinationId">;
  release: OtaRelease;
  publicBaseUrl: string;
  destination: OtaReleaseDestination;
}): OtaReleaseReceipt {
  const { distribution, release, publicBaseUrl } = input;
  const contentPath = firstContentPath(release.manifest);
  return {
    releaseId: release.id,
    sequence: release.sequence,
    releasedAt: release.releasedAt.toISOString(),
    timestamp: release.manifest.timestamp,
    previewId: otaReleasePreviewId(
      otaContentIdentity(release.manifest, release.contents),
      distribution.destinationId,
    ),
    destination: input.destination,
    publicHash: distribution.publicHash,
    manifestUrl: otaManifestUrl(publicBaseUrl, distribution.publicHash),
    exampleContentUrl: contentPath
      ? otaContentUrl(publicBaseUrl, distribution.publicHash, contentPath)
      : null,
  };
}

/**
 * The receipt of the release apps get now, or null while the distribution is unpublished. The
 * release dialog reads it to settle a publish whose answer never came back.
 */
export async function loadOtaLiveReleaseReceipt(
  distribution: OtaDistribution,
): Promise<OtaReleaseReceipt | null> {
  const release = await loadLiveRelease(distribution.id);
  if (!release) {
    return null;
  }
  if (!distribution.destinationId) {
    return otaReleaseReceipt({
      distribution,
      release,
      publicBaseUrl: hostedOtaPublicBaseUrl(),
      destination: { kind: "hosted" },
    });
  }
  const destination = await getCdnDestination({
    organizationId: distribution.organizationId,
    destinationId: distribution.destinationId,
  });
  return otaReleaseReceipt({
    distribution,
    release,
    publicBaseUrl: destination?.publicBaseUrl ?? hostedOtaPublicBaseUrl(),
    destination: { kind: "custom", name: destination?.name ?? null },
  });
}

export type OtaPublishedRelease = {
  release: OtaRelease;
  manifestUrl: string;
  /** Null when nothing was written this time: the reviewed content was already live. */
  cachePurge: OtaCachePurgeStatus | null;
  receipt: OtaReleaseReceipt;
  /**
   * The reviewed content was live before this request wrote anything: a second click, a retry
   * after a lost answer, or another member publishing the same review.
   */
  alreadyPublished: boolean;
};

export async function publishOtaDistributionRelease(input: {
  distributionId: string;
  actorUserId: string;
  /**
   * The review's `previewId`. When set, publishing fails if the content, settings or destination
   * changed since, and publishing a review that is already live returns that release.
   */
  expectedPreviewId?: string;
  /** Publish even though some locales that have strings live would ship empty files. */
  acknowledgeEmptiedLocales?: boolean;
}): Promise<Result<OtaPublishedRelease, OtaPublishError>> {
  const distribution = await loadDistribution(input.distributionId);
  if (!distribution) {
    return err({ code: "distribution_not_found" });
  }
  if (distribution.revokedAt) {
    return err({ code: "revoked" });
  }

  const target = await resolveOtaPublishTarget(distribution);
  if (!target.ok) {
    return target;
  }
  const { store, publicBaseUrl, destination } = target.value;
  const alreadyLive = (release: OtaRelease): OtaPublishedRelease => {
    const receipt = otaReleaseReceipt({ distribution, release, publicBaseUrl, destination });
    return {
      release,
      manifestUrl: receipt.manifestUrl,
      cachePurge: null,
      receipt,
      alreadyPublished: true,
    };
  };

  const prepared = await prepareOtaRelease(distribution);
  if (!prepared.ok) {
    return prepared;
  }
  const { snapshot, review } = prepared.value;
  // Stale first: if the content moved on since the review (say every string lost approval),
  // the reviewer must see the new comparison, which shows any blocker, before anything else.
  if (input.expectedPreviewId !== undefined && input.expectedPreviewId !== review.previewId) {
    return err({ code: "preview_stale", previewId: review.previewId });
  }
  // The reviewed content is what apps get already: this is a repeat of a publish that landed.
  if (input.expectedPreviewId !== undefined && review.blockers.includes("no_changes")) {
    const live = await loadLiveRelease(distribution.id);
    if (live) {
      return ok(alreadyLive(live));
    }
  }
  // Guards against destructive exports: nothing selected, nothing to ship, nothing new.
  const [blocker] = review.blockers;
  if (blocker) {
    return err({ code: blocker });
  }
  const emptied = review.locales.filter((locale) => locale.emptied).map((locale) => locale.locale);
  if (emptied.length > 0 && !input.acknowledgeEmptiedLocales) {
    return err({ code: "emptied_locales", locales: emptied });
  }

  if (store) {
    try {
      await publishOtaSnapshot({
        store,
        hash: distribution.publicHash,
        format: distribution.format,
        snapshot,
      });
    } catch (error) {
      logger.error("ota_publish_failed", {
        distributionId: distribution.id,
        error: serializeErrorForLog(error),
      });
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
    // Only a reviewed publish holds the line: two clicks on one review must not both land.
    expectedLiveReleaseId:
      input.expectedPreviewId === undefined ? undefined : (review.baseline?.releaseId ?? null),
  });
  if (!released.ok) {
    // On `destination_changed`, settings moved this draft while its files were being written.
    // The files stay where they were: object keys are only `{hash}/...`, so another destination
    // on the same bucket may already hold a newer successful release at this prefix, and deleting
    // it here would take that release's files away. Nothing references the leftovers: the draft
    // was never released at the old destination, so no release row or manifest URL points there.
    if (released.error.code === "live_release_changed") {
      // Another publish went live while this one wrote its files. When it delivered the same
      // review, this request's files are the same too; otherwise the reviewer must look again.
      const live = await loadLiveRelease(distribution.id);
      const receipt = live
        ? otaReleaseReceipt({ distribution, release: live, publicBaseUrl, destination })
        : null;
      if (live && receipt?.previewId === review.previewId) {
        return ok(alreadyLive(live));
      }
      const fresh = await prepareOtaRelease(distribution);
      return err({
        code: "preview_stale",
        previewId: fresh.ok ? fresh.value.review.previewId : review.previewId,
      });
    }
    return released;
  }

  const cachePurge = await invalidateHostedPrefix(distribution, [distribution.publicHash]);
  const receipt = otaReleaseReceipt({
    distribution,
    release: released.value,
    publicBaseUrl,
    destination,
  });
  return ok({
    release: released.value,
    manifestUrl: receipt.manifestUrl,
    cachePurge,
    receipt,
    alreadyPublished: false,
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
