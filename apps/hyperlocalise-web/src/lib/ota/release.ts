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

import { db, schema, type DatabaseClient, type DatabaseTransaction } from "@/lib/database/client";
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
  deleteOtaStaging,
  manifestArtifactPointer,
  publishOtaSnapshot,
  restoreOtaRelease,
  stageOtaSnapshot,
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
  otaDestinationFingerprint,
  otaReleasePreviewId,
  prepareOtaRelease,
  type OtaDestinationSettings,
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
  /** The workspace destination row; absent for the hosted CDN. */
  destinationSettings?: OtaDestinationSettings;
  /** See `otaDestinationFingerprint`. */
  fingerprint: string;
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
  /** Pass the open transaction when there is one, so the read does not take another connection. */
  client: DatabaseClient = db,
): Promise<Result<OtaResolvedTarget, OtaPublishError>> {
  if (!distribution.destinationId) {
    return ok({
      store: hostedOtaObjectStore(),
      publicBaseUrl: hostedOtaPublicBaseUrl(),
      destination: { kind: "hosted" },
      fingerprint: otaDestinationFingerprint(null, null),
    });
  }

  const destination = await getCdnDestination(
    {
      organizationId: distribution.organizationId,
      destinationId: distribution.destinationId,
    },
    client,
  );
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
    destinationSettings: destination,
    fingerprint: otaDestinationFingerprint(distribution.destinationId, destination),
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

/** Locks the distribution row until `tx` ends. Publish, rotate and revoke all take this lock. */
async function lockDistribution(
  distributionId: string,
  tx: DatabaseTransaction,
): Promise<OtaDistribution | null> {
  const [row] = await tx
    .select()
    .from(schema.otaDistributions)
    .where(eq(schema.otaDistributions.id, distributionId))
    .for("update")
    .limit(1);
  return row ?? null;
}

/** The release apps get now: the latest successful one. */
async function loadLiveRelease(
  distributionId: string,
  client: DatabaseClient = db,
): Promise<OtaRelease | null> {
  const [row] = await client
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

/** The review id a release delivers at the destination as it is set up now. */
function releasePreviewId(release: OtaRelease, destinationFingerprint: string): string {
  return otaReleasePreviewId(
    otaContentIdentity(release.manifest, release.contents),
    destinationFingerprint,
  );
}

export function otaReleaseReceipt(input: {
  distribution: Pick<OtaDistribution, "publicHash">;
  release: OtaRelease;
  publicBaseUrl: string;
  destination: OtaReleaseDestination;
  /** See `otaDestinationFingerprint`. */
  destinationFingerprint: string;
}): OtaReleaseReceipt {
  const { distribution, release, publicBaseUrl } = input;
  const contentPath = firstContentPath(release.manifest);
  return {
    releaseId: release.id,
    sequence: release.sequence,
    releasedAt: release.releasedAt.toISOString(),
    timestamp: release.manifest.timestamp,
    previewId: releasePreviewId(release, input.destinationFingerprint),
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
      destinationFingerprint: otaDestinationFingerprint(null, null),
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
    destinationFingerprint: otaDestinationFingerprint(distribution.destinationId, destination),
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

/**
 * Puts the live files back in step with the database after a publish that touched them did not
 * report a recorded release. Runs after that transaction ended, under a fresh lock: a lost
 * connection drops the old lock early, and a failed commit may have landed with only its answer
 * lost, so another member may have published, rotated or revoked since. The files written are
 * always those of the release the database has as live, or none when there is none. Best effort;
 * the original failure is what the caller reports.
 */
async function restoreRecordedLiveFiles(
  store: OtaObjectStore,
  distribution: OtaDistribution,
): Promise<void> {
  try {
    await db.transaction(async (tx) => {
      const locked = await lockDistribution(distribution.id, tx);
      // A rotation since then copied the unrecorded files, so fix the hash apps read now.
      const hash = locked?.publicHash ?? distribution.publicHash;
      const servedFromStore =
        locked && !locked.revokedAt && locked.destinationId === distribution.destinationId;
      const live = servedFromStore ? await loadLiveRelease(distribution.id, tx) : null;
      if (live) {
        await restoreOtaRelease({
          store,
          hash,
          manifest: live.manifest,
          contents: live.contents,
        });
      } else {
        await deleteOtaPrefix(store, hash);
      }
    });
  } catch (error) {
    logger.error("ota_publish_rollback_failed", {
      distributionId: distribution.id,
      error: serializeErrorForLog(error),
    });
  }
}

export async function publishOtaDistributionRelease(input: {
  distributionId: string;
  actorUserId: string;
  /**
   * The review's `previewId`. When set, publishing a review that is already live returns that
   * release, and publishing fails if the content, settings or destination changed since.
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
  const { store, publicBaseUrl, destination, fingerprint } = target.value;
  const receiptFor = (release: OtaRelease) =>
    otaReleaseReceipt({
      distribution,
      release,
      publicBaseUrl,
      destination,
      destinationFingerprint: fingerprint,
    });
  const alreadyLive = (release: OtaRelease): OtaPublishedRelease => {
    const receipt = receiptFor(release);
    return {
      release,
      manifestUrl: receipt.manifestUrl,
      cachePurge: null,
      receipt,
      alreadyPublished: true,
    };
  };

  // A repeat of a publish that landed (a second click, a retry after a lost answer) gets that
  // release, even if the draft has moved on since: the reviewed release is what apps have.
  if (input.expectedPreviewId !== undefined) {
    const live = await loadLiveRelease(distribution.id);
    if (live && releasePreviewId(live, fingerprint) === input.expectedPreviewId) {
      return ok(alreadyLive(live));
    }
  }

  const prepared = await prepareOtaRelease(distribution, db, {
    destination: target.value.destinationSettings ?? null,
  });
  if (!prepared.ok) {
    return prepared;
  }
  const { snapshot, review } = prepared.value;
  // Stale first: if the content moved on since the review (say every string lost approval),
  // the reviewer must see the new comparison, which shows any blocker, before anything else.
  if (input.expectedPreviewId !== undefined && input.expectedPreviewId !== review.previewId) {
    return err({ code: "preview_stale", previewId: review.previewId });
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

  // Upload to a throwaway prefix first: a destination that refuses writes fails here, before any
  // file apps read has changed.
  let stagingPrefix: string | null = null;
  if (store) {
    try {
      stagingPrefix = await stageOtaSnapshot({ store, format: distribution.format, snapshot });
    } catch (error) {
      logger.error("ota_publish_stage_failed", {
        distributionId: distribution.id,
        error: serializeErrorForLog(error),
      });
      return err({ code: "publish_failed", message: "Could not write the CDN snapshot." });
    }
  }

  let released: Result<OtaRelease, OtaPublishError>;
  const liveFiles = { touched: false };
  try {
    // The switch to the live files runs under a lock on the distribution, so two publishes cannot
    // interleave their writes, and only after checking that the release the review was compared
    // with is still the live one. A publish that lost the race writes nothing.
    released = await db.transaction(async (tx) => {
      const locked = await lockDistribution(distribution.id, tx);
      if (!locked) {
        return err({ code: "distribution_not_found" });
      }
      if (locked.revokedAt) {
        return err({ code: "revoked" });
      }
      if (locked.destinationId !== distribution.destinationId) {
        return err({ code: "destination_changed" });
      }
      if (locked.publicHash !== distribution.publicHash) {
        return err({ code: "live_release_changed" });
      }
      if (distribution.destinationId) {
        // Through `tx`: this transaction already holds a connection, and waiting on the pool for
        // a second one while holding the distribution lock can starve every publish.
        const current = await getCdnDestination(
          {
            organizationId: distribution.organizationId,
            destinationId: distribution.destinationId,
          },
          tx,
        );
        if (otaDestinationFingerprint(distribution.destinationId, current) !== fingerprint) {
          return err({ code: "live_release_changed" });
        }
      }
      const previous = await loadLiveRelease(distribution.id, tx);
      if ((previous?.id ?? null) !== (review.baseline?.releaseId ?? null)) {
        return err({ code: "live_release_changed" });
      }

      if (store) {
        liveFiles.touched = true;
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

      return otaDistributionWriter.release({
        distributionId: distribution.id,
        actorUserId: input.actorUserId,
        artifactPointer: store ? manifestArtifactPointer(distribution.publicHash) : null,
        manifest: snapshot.manifest,
        contents: otaSnapshotContents(snapshot),
        expectedDestinationId: distribution.destinationId,
        expectedLiveReleaseId: previous?.id ?? null,
        db: tx,
      });
    });
    if (store && liveFiles.touched && !released.ok) {
      await restoreRecordedLiveFiles(store, distribution);
    }
  } catch (error) {
    if (store && liveFiles.touched) {
      await restoreRecordedLiveFiles(store, distribution);
    }
    throw error;
  } finally {
    if (store && stagingPrefix) {
      await deleteOtaStaging(store, stagingPrefix).catch((error: unknown) => {
        logger.warn("ota_publish_staging_cleanup_failed", {
          distributionId: distribution.id,
          error: serializeErrorForLog(error),
        });
      });
    }
  }

  if (!released.ok) {
    if (released.error.code === "live_release_changed") {
      // Another publish went live, or the hash or destination changed, between the review and
      // the switch. When the live release is this review, report it; otherwise review again.
      const live = await loadLiveRelease(distribution.id);
      if (live && releasePreviewId(live, fingerprint) === review.previewId) {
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
  const receipt = receiptFor(released.value);
  return ok({
    release: released.value,
    manifestUrl: receipt.manifestUrl,
    cachePurge,
    receipt,
    alreadyPublished: false,
  });
}

/** Rolls the rotation back when the published files cannot be copied to the new hash. */
class OtaRotateCopyError extends Error {
  constructor(cause: unknown) {
    super("Could not copy the published snapshot to the new hash.", { cause });
    this.name = "OtaRotateCopyError";
  }
}

type OtaRotation = {
  distribution: OtaDistribution;
  previousHash: string;
  store: OtaObjectStore | null;
};

/**
 * Settles a rotation whose commit failed. The commit may have landed with only its answer lost,
 * so a fresh lock decides: the rotation is returned when its hash is the current one. Otherwise
 * the files at any hash that is no longer, or never became, current are deleted; hashes are never
 * reused. Best effort; null means the caller reports the original failure.
 */
async function settleFailedRotation(rotation: OtaRotation): Promise<OtaRotation | null> {
  const { distribution, previousHash, store } = rotation;
  try {
    return await db.transaction(async (tx) => {
      const locked = await lockDistribution(distribution.id, tx);
      const currentHash = locked && !locked.revokedAt ? locked.publicHash : null;
      if (locked && currentHash === distribution.publicHash) {
        return { ...rotation, distribution: locked };
      }
      if (store) {
        for (const hash of [distribution.publicHash, previousHash]) {
          if (hash !== currentHash) {
            await deleteOtaPrefix(store, hash);
          }
        }
      }
      return null;
    });
  } catch (error) {
    logger.error("ota_rotate_settle_failed", {
      distributionId: distribution.id,
      error: serializeErrorForLog(error),
    });
    return null;
  }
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
  let rotated: Result<OtaRotation, OtaPublishError>;
  // Set once the rotation is ready to commit.
  const pending: { rotation: OtaRotation | null } = { rotation: null };
  try {
    // Reading the live release, copying its files and switching the hash all run under the lock
    // publish takes, so a publish lands entirely before the rotation (and is copied) or sees the
    // new hash and is reviewed again.
    rotated = await db.transaction(async (tx) => {
      const locked = await lockDistribution(input.distributionId, tx);
      if (!locked) {
        return err({ code: "distribution_not_found" });
      }
      if (locked.revokedAt) {
        return err({ code: "revoked" });
      }
      const target = await resolveOtaPublishTarget(locked, tx);
      if (!target.ok) {
        return target;
      }
      const { store } = target.value;
      const live = await loadLiveRelease(locked.id, tx);
      const switched = await otaDistributionWriter.rotate({
        distributionId: locked.id,
        actorUserId: input.actorUserId,
        db: tx,
      });
      if (!switched.ok) {
        return switched;
      }
      const { distribution, previousHash } = switched.value;

      if (live && store) {
        try {
          const copied = await copyOtaPrefix(store, previousHash, distribution.publicHash);
          if (copied === 0) {
            throw new Error("empty_ota_prefix");
          }
        } catch (error) {
          try {
            await deleteOtaPrefix(store, distribution.publicHash);
          } catch (cleanupError) {
            logger.error("ota_rotate_rollback_delete_failed", {
              error: serializeErrorForLog(cleanupError),
            });
          }
          throw new OtaRotateCopyError(error);
        }
      }
      pending.rotation = { distribution, previousHash, store };
      return ok(pending.rotation);
    });
  } catch (error) {
    if (error instanceof OtaRotateCopyError) {
      logger.error("ota_rotate_copy_failed", { error: serializeErrorForLog(error.cause) });
      return err({ code: "publish_failed", message: error.message });
    }
    const settled = pending.rotation ? await settleFailedRotation(pending.rotation) : null;
    if (!settled) {
      throw error;
    }
    rotated = ok(settled);
  }
  if (!rotated.ok) {
    return rotated;
  }

  // Only after the commit: until then apps still read the old hash. Nothing writes to it again,
  // because publish checks the hash under the lock.
  const { distribution, previousHash, store } = rotated.value;
  if (store) {
    try {
      await deleteOtaPrefix(store, previousHash);
    } catch (error) {
      logger.error("ota_rotate_delete_failed", { error: serializeErrorForLog(error) });
    }
  }
  const cachePurge = await invalidateHostedPrefix(distribution, [
    previousHash,
    distribution.publicHash,
  ]);
  return ok({ distribution, previousHash, cachePurge });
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

  // The hash at the moment of revoking: a rotation may have changed it since `existing` was read.
  const { publicHash } = revoked.value;
  let cachePurge: OtaCachePurgeStatus | null = null;
  if (target?.ok && target.value.store) {
    try {
      await deleteOtaPrefix(target.value.store, publicHash);
    } catch (error) {
      logger.error("ota_revoke_delete_failed", { error: serializeErrorForLog(error) });
    }
    cachePurge = await invalidateHostedPrefix(existing, [publicHash]);
  }

  return ok({ distribution: revoked.value, cachePurge });
}
