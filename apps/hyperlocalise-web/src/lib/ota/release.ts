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
import { isDeepStrictEqual } from "node:util";

import { and, desc, eq, gt, inArray, isNull } from "drizzle-orm";

import { db, schema, type DatabaseClient, type DatabaseTransaction } from "@/lib/database/client";
import type { OrganizationCdnDestination, OtaDistribution, OtaRelease } from "@/lib/database/types";
import { createLogger, serializeErrorForLog } from "@/lib/log";
import { err, isErr, ok, type Result } from "@/lib/primitives/result/results";

import {
  cdnDestinationToS3Location,
  decryptCdnDestinationSecret,
  getCdnDestination,
  sameOtaStorage,
} from "./destinations";
import { recordOtaDistributionEvent } from "./distribution-events";
import { isOtaReleasePublic } from "./public-check";
import {
  copyOtaPrefix,
  deleteOtaPrefix,
  deleteOtaStaging,
  findOtaReleaseMismatches,
  manifestArtifactPointer,
  publishOtaSnapshot,
  restoreOtaRelease,
  stageOtaSnapshot,
  readOtaFiles,
  writeOtaFiles,
  writeOtaManifest,
  type OtaSavedFile,
} from "./publisher";
import {
  createS3OtaObjectStore,
  hostedOtaS3Location,
  invalidateOtaCloudFront,
  type OtaCachePurgeStatus,
  type OtaS3Location,
} from "./s3-store";
import { setManifestLocaleEnabled, withEnabledLocales } from "./locale-delivery";
import {
  otaContentIdentity,
  otaDestinationFingerprint,
  otaReleaseChangeSummary,
  otaReleasePreviewId,
  prepareOtaRelease,
  type OtaDestinationSettings,
  type OtaReviewBlocker,
} from "./release-review";
import {
  loadLeftoverOtaLocations,
  retireOtaLocation,
  type OtaRetiredLocation,
} from "./retired-locations";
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
  /** Settings can still change the destination: nothing has been published to move. */
  | { code: "nothing_released" }
  | { code: "destination_unchanged" }
  /** The files could not be written to, or read back from, the new destination. */
  | { code: "move_copy_failed" }
  /** The files are in the new bucket, but its public URL does not serve them. */
  | { code: "move_public_url_unverified"; manifestUrl: string }
  | { code: "location_not_found" }
  /** Apps still get translations from this address. */
  | { code: "location_still_served" }
  | { code: OtaReviewBlocker }
  /** The locale is in neither the distribution nor its live release. */
  | { code: "locale_not_found" }
  /** Turning it off would leave apps with no locale at all. */
  | { code: "last_enabled_locale" }
  /** The live manifest could not be written; apps keep the locales they had. */
  | { code: "availability_not_applied" }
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
  destinationSettings?: OtaDestinationSettings & Pick<OrganizationCdnDestination, "name">;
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
  options: { lock?: boolean } = {},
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
    options,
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
export async function lockDistribution(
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
export async function loadLiveRelease(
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

/** The settings a release is built from. Availability is not one: the locked row decides it. */
function releaseSettings(distribution: OtaDistribution) {
  const { fileIds, locales, format, branchName, languageMapping } = distribution;
  return { fileIds, locales, format, branchName, languageMapping };
}

/** The review id a release delivers at the destination as it is set up now. */
function releasePreviewId(release: OtaRelease, destinationFingerprint: string): string {
  return otaReleasePreviewId(
    otaContentIdentity(release.manifest, release.contents, release.locales),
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
  // Its last release stays in the history, but no URL serves it.
  if (distribution.revokedAt) {
    return null;
  }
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
  if (!destination) {
    // The foreign key makes this a lost race with a revoke and removal: nothing is live any more.
    return null;
  }
  return otaReleaseReceipt({
    distribution,
    release,
    publicBaseUrl: destination.publicBaseUrl,
    destination: { kind: "custom", name: destination.name },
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
      // Moved away since: apps on the old URL still read the files the move left there.
      const kept =
        locked &&
        !locked.revokedAt &&
        (await loadKeptLocations(locked, tx)).some(
          (location) => location.destinationId === distribution.destinationId,
        );
      const live = servedFromStore || kept ? await loadLiveRelease(distribution.id, tx) : null;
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
          { lock: true },
        );
        if (otaDestinationFingerprint(distribution.destinationId, current) !== fingerprint) {
          return err({ code: "live_release_changed" });
        }
      }
      // Settings saved while the files were staged are not in this snapshot.
      if (!isDeepStrictEqual(releaseSettings(locked), releaseSettings(distribution))) {
        return err({ code: "live_release_changed" });
      }
      // From the locked row: a locale turned off after the review must not come back.
      const enabled = withEnabledLocales(snapshot.manifest, locked.disabledLocales);
      if (enabled.languages.length === 0) {
        return err({ code: "no_enabled_locales" });
      }
      const previous = await loadLiveRelease(distribution.id, tx);
      if ((previous?.id ?? null) !== (review.baseline?.releaseId ?? null)) {
        return err({ code: "live_release_changed" });
      }
      // Apps download a release only when its timestamp, in whole seconds, differs from the last.
      const manifest = {
        ...enabled,
        timestamp: Math.max(enabled.timestamp, (previous?.manifest.timestamp ?? 0) + 1),
      };

      if (store) {
        liveFiles.touched = true;
        try {
          await publishOtaSnapshot({
            store,
            hash: distribution.publicHash,
            format: distribution.format,
            snapshot: { ...snapshot, manifest },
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
        manifest,
        contents: otaSnapshotContents(snapshot),
        locales: snapshot.manifest.languages,
        changeSummary: otaReleaseChangeSummary(review),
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
      // Another publish went live, or the settings, hash or destination changed, between the review and
      // the switch. When the live release is this review, report it; otherwise review again.
      const live = await loadLiveRelease(distribution.id);
      if (live && releasePreviewId(live, fingerprint) === review.previewId) {
        return ok(alreadyLive(live));
      }
      const fresh = await prepareOtaRelease(
        (await loadDistribution(distribution.id)) ?? distribution,
      );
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

export type OtaLocaleAvailability = {
  distribution: OtaDistribution;
  /** False when the locale is not live yet, so the change waits for the next release. */
  appliedToLiveRelease: boolean;
  /** False when the locale already was in this state. */
  changed: boolean;
  /** Null when no live file changed. */
  cachePurge: OtaCachePurgeStatus | null;
};

/**
 * Turns a locale on or off for apps without a release. Only the live manifest's `languages`
 * changes: the locale's files stay public and stay in the release, so turning it back on needs
 * no new one. Runs under the lock publish takes, and puts the recorded files back on failure.
 */
export async function setOtaLocaleAvailability(input: {
  distributionId: string;
  locale: string;
  enabled: boolean;
  actorUserId: string;
}): Promise<Result<OtaLocaleAvailability, OtaPublishError>> {
  const { locale, enabled } = input;
  const touched: { store: OtaObjectStore; distribution: OtaDistribution }[] = [];
  const restore = async () => {
    for (const { store, distribution } of touched) {
      await restoreRecordedLiveFiles(store, distribution);
    }
  };

  type Applied = Omit<OtaLocaleAvailability, "cachePurge">;
  let applied: Result<Applied, OtaPublishError>;
  try {
    applied = await db.transaction(async (tx): Promise<Result<Applied, OtaPublishError>> => {
      const locked = await lockDistribution(input.distributionId, tx);
      if (!locked) {
        return err({ code: "distribution_not_found" });
      }
      if (locked.revokedAt) {
        return err({ code: "revoked" });
      }
      const live = await loadLiveRelease(locked.id, tx);
      const liveLocales = live ? (live.locales ?? live.manifest.languages) : [];
      const isInLiveRelease = liveLocales.includes(locale);
      if (!isInLiveRelease && !locked.locales.includes(locale)) {
        return err({ code: "locale_not_found" });
      }

      const disabledLocales = locked.disabledLocales.filter((value) => value !== locale);
      if (!enabled) {
        disabledLocales.push(locale);
      }
      const manifest =
        live && isInLiveRelease
          ? setManifestLocaleEnabled(live.manifest, locale, enabled, liveLocales)
          : null;
      const isLastSaved =
        locked.locales.includes(locale) &&
        locked.locales.every((value) => disabledLocales.includes(value));
      if (!enabled && (isLastSaved || manifest?.languages.length === 0)) {
        return err({ code: "last_enabled_locale" });
      }

      const isSaved = locked.disabledLocales.includes(locale) !== enabled;
      const isLive =
        !live || !isInLiveRelease || live.manifest.languages.includes(locale) === enabled;
      if (isSaved && isLive) {
        return ok({ distribution: locked, appliedToLiveRelease: isInLiveRelease, changed: false });
      }

      if (live && manifest && !isLive) {
        const target = await resolveOtaPublishTarget(locked, tx, { lock: true });
        if (!target.ok) {
          return target;
        }
        const { store } = target.value;
        if (store) {
          touched.push({ store, distribution: locked });
          try {
            await writeOtaManifest({ store, hash: locked.publicHash, manifest });
          } catch (error) {
            logger.error("ota_locale_availability_failed", {
              distributionId: locked.id,
              error: serializeErrorForLog(error),
            });
            return err({ code: "availability_not_applied" });
          }
        }
        await tx
          .update(schema.otaReleases)
          .set({ manifest, locales: liveLocales })
          .where(eq(schema.otaReleases.id, live.id));
      }

      const [updated] = await tx
        .update(schema.otaDistributions)
        .set({ disabledLocales, updatedByUserId: input.actorUserId })
        .where(eq(schema.otaDistributions.id, locked.id))
        .returning();
      if (!updated) {
        throw new Error("The locked distribution was not updated.");
      }
      await recordOtaDistributionEvent(tx, {
        distribution: updated,
        kind: "updated",
        actorUserId: input.actorUserId,
        details: { changedFields: ["availability"] },
      });
      return ok({ distribution: updated, appliedToLiveRelease: isInLiveRelease, changed: true });
    });
  } catch (error) {
    await restore();
    throw error;
  }
  if (!applied.ok) {
    await restore();
    return applied;
  }
  return ok({
    ...applied.value,
    cachePurge:
      touched.length > 0
        ? await invalidateHostedPrefix(applied.value.distribution, [
            applied.value.distribution.publicHash,
          ])
        : null,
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

/**
 * What became of files that should no longer be served:
 * - `done`: every one was deleted.
 * - `incomplete`: some may still be in a bucket; `cleanUpOtaLocations` tries again.
 * - `not_needed`: there were none.
 */
export type OtaCleanupStatus = "done" | "incomplete" | "not_needed";

async function storeAtLocation(
  location: OtaRetiredLocation,
  client: DatabaseClient,
): Promise<{
  store: OtaObjectStore | null;
  destination: OrganizationCdnDestination | null;
} | null> {
  if (location.hosted) {
    return { store: hostedOtaObjectStore(), destination: null };
  }
  if (!location.destinationId) {
    return null;
  }
  const destination = await getCdnDestination(
    { organizationId: location.organizationId, destinationId: location.destinationId },
    client,
  );
  if (!destination) {
    return null;
  }
  const secret = decryptCdnDestinationSecret(destination);
  if (isErr(secret)) {
    return null;
  }
  return {
    store: objectStoreFor(cdnDestinationToS3Location(destination, secret.value)),
    destination,
  };
}

/**
 * Deletes the files at the addresses a distribution has left. Runs under the distribution lock, so
 * a move back to one of them cannot land while its files are being deleted. Never throws: a
 * rotation or revoke that has landed must be reported as such, with what is left to clean up.
 */
export async function cleanUpOtaLocations(distributionId: string): Promise<OtaCleanupStatus> {
  // Moved off the hosted CDN earlier: its cache is not the one the caller purges.
  const hostedHashes: string[] = [];
  try {
    const status = await db.transaction(async (tx): Promise<OtaCleanupStatus> => {
      const locked = await lockDistribution(distributionId, tx);
      if (!locked) {
        return "not_needed";
      }
      const leftovers = await loadLeftoverOtaLocations(locked, tx);
      if (leftovers.length === 0) {
        return "not_needed";
      }
      const cleaned: string[] = [];
      for (const location of leftovers) {
        const target = await storeAtLocation(location, tx);
        if (!target) {
          continue;
        }
        try {
          // The hosted CDN without a bucket serves from the database, which already stopped.
          if (target.store) {
            await deleteOtaPrefix(target.store, location.publicHash);
          }
          cleaned.push(location.id);
          if (location.hosted && location.reason === "moved") {
            hostedHashes.push(location.publicHash);
          }
        } catch (error) {
          logger.error("ota_location_cleanup_failed", {
            distributionId,
            locationId: location.id,
            error: serializeErrorForLog(error),
          });
        }
      }
      if (cleaned.length > 0) {
        await tx
          .update(schema.otaRetiredLocations)
          .set({ cleanedAt: new Date() })
          .where(inArray(schema.otaRetiredLocations.id, cleaned));
      }
      return cleaned.length === leftovers.length ? "done" : "incomplete";
    });
    if (hostedHashes.length > 0) {
      await invalidateOtaCloudFront(hostedHashes);
    }
    return status;
  } catch (error) {
    logger.error("ota_location_cleanup_failed", {
      distributionId,
      error: serializeErrorForLog(error),
    });
    return "incomplete";
  }
}

/**
 * Deletes the files a move left at the old destination, once the app team says every app reads the
 * new URL. Refused where the address still serves apps: the hosted CDN answers for any live hash,
 * and two saved destinations can be the same bucket.
 */
export async function deleteMovedOtaFiles(input: {
  distributionId: string;
  locationId: string;
}): Promise<Result<void, OtaPublishError>> {
  return db.transaction(async (tx): Promise<Result<void, OtaPublishError>> => {
    const locked = await lockDistribution(input.distributionId, tx);
    if (!locked) {
      return err({ code: "distribution_not_found" });
    }
    const [location] = await tx
      .select()
      .from(schema.otaRetiredLocations)
      .where(
        and(
          eq(schema.otaRetiredLocations.id, input.locationId),
          eq(schema.otaRetiredLocations.distributionId, locked.id),
        ),
      )
      .limit(1);
    if (!location) {
      return err({ code: "location_not_found" });
    }
    if (location.cleanedAt) {
      return ok(undefined);
    }
    const target = await storeAtLocation(location, tx);
    if (!target) {
      return err({ code: "destination_credentials_invalid" });
    }
    if (!locked.revokedAt && location.publicHash === locked.publicHash) {
      const current = locked.destinationId
        ? await getCdnDestination(
            { organizationId: locked.organizationId, destinationId: locked.destinationId },
            tx,
          )
        : null;
      if (
        location.hosted ||
        location.destinationId === locked.destinationId ||
        (target.destination && current && sameOtaStorage(target.destination, current))
      ) {
        return err({ code: "location_still_served" });
      }
    }
    try {
      if (target.store) {
        await deleteOtaPrefix(target.store, location.publicHash);
      }
    } catch (error) {
      logger.error("ota_location_cleanup_failed", {
        distributionId: locked.id,
        locationId: location.id,
        error: serializeErrorForLog(error),
      });
      return err({ code: "publish_failed", message: "Could not delete the old files." });
    }
    await tx
      .update(schema.otaRetiredLocations)
      .set({ cleanedAt: new Date() })
      .where(eq(schema.otaRetiredLocations.id, location.id));
    return ok(undefined);
  });
}

export async function rotateOtaDistributionHash(input: {
  distributionId: string;
  actorUserId: string;
  /**
   * The hash the member saw when they confirmed. When it is no longer the current one, a second
   * click or another member already rotated it, and rotating again would break the new hash.
   */
  expectedHash?: string;
}): Promise<
  Result<
    {
      distribution: OtaDistribution;
      previousHash: string;
      cachePurge: OtaCachePurgeStatus;
      cleanup: OtaCleanupStatus;
    },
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
      if (input.expectedHash !== undefined && input.expectedHash !== locked.publicHash) {
        return err({ code: "live_release_changed" });
      }
      const target = await resolveOtaPublishTarget(locked, tx, { lock: true });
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
      await retireOtaLocation(
        {
          distribution,
          destination: target.value.destinationSettings ?? null,
          publicHash: previousHash,
          reason: "rotated",
          hasFiles: live !== null,
        },
        tx,
      );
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
  const { distribution, previousHash } = rotated.value;
  const cleanup = await cleanUpOtaLocations(distribution.id);
  const cachePurge = await invalidateHostedPrefix(distribution, [
    previousHash,
    distribution.publicHash,
  ]);
  return ok({ distribution, previousHash, cachePurge, cleanup });
}

/** Rolls a move back when the release cannot be copied to, or read from, the new destination. */
class OtaMoveError extends Error {
  constructor(
    readonly failure: OtaPublishError,
    cause?: unknown,
  ) {
    super("Could not move the published release.", { cause });
    this.name = "OtaMoveError";
  }
}

export type OtaMovedDistribution = {
  distribution: OtaDistribution;
  receipt: OtaReleaseReceipt;
  previousManifestUrl: string;
  cachePurge: OtaCachePurgeStatus;
};

/**
 * Settles a move that failed after writing to the new destination. The commit may have landed with
 * only its answer lost, so a fresh lock decides: true when the distribution is there now. Otherwise
 * the copied files are deleted. If apps still read that address from before an earlier move, the
 * files they had are put back instead.
 */
async function settleFailedMove(input: {
  distribution: OtaDistribution;
  destinationId: string | null;
  target: OtaResolvedTarget;
  replaced: OtaReplacedCopy | null;
}): Promise<boolean> {
  const { destinationId, distribution, replaced, target } = input;
  try {
    return await db.transaction(async (tx) => {
      const locked = await lockDistribution(distribution.id, tx);
      const serving = locked && !locked.revokedAt && locked.publicHash === distribution.publicHash;
      if (serving && locked.destinationId === destinationId) {
        return true;
      }
      if (!target.store) {
        return false;
      }
      if (serving) {
        const current = locked.destinationId
          ? await getCdnDestination(
              { organizationId: locked.organizationId, destinationId: locked.destinationId },
              tx,
            )
          : null;
        if (
          current &&
          target.destinationSettings &&
          sameOtaStorage(current, target.destinationSettings)
        ) {
          return false;
        }
        const kept = findKeptLocation(await loadKeptLocations(locked, tx), destinationId, target);
        if (kept) {
          // A different row means the address was live again since, with files newer than these.
          if (kept.id === replaced?.locationId) {
            await writeOtaFiles(target.store, distribution.publicHash, replaced.files);
          }
          return false;
        }
      }
      await deleteOtaPrefix(target.store, distribution.publicHash);
      return false;
    });
  } catch (error) {
    logger.error("ota_move_settle_failed", {
      distributionId: distribution.id,
      error: serializeErrorForLog(error),
    });
    return false;
  }
}

/** What a kept address served before a move back to it wrote over the files. */
type OtaReplacedCopy = { locationId: string; files: OtaSavedFile[] };

/** The kept address that a move to this destination writes to, if any. */
function findKeptLocation(
  kept: readonly OtaRetiredLocation[],
  destinationId: string | null,
  target: OtaResolvedTarget,
): OtaRetiredLocation | undefined {
  // By bucket name too: two saved destinations can be the same bucket.
  return kept.find(
    (location) =>
      (location.destinationId === destinationId && location.hosted === (destinationId === null)) ||
      (location.bucket !== null && location.bucket === target.destinationSettings?.bucket),
  );
}

/** Old destinations that still hold this distribution's files at its current hash. */
async function loadKeptLocations(
  distribution: Pick<OtaDistribution, "id" | "publicHash">,
  client: DatabaseClient,
): Promise<OtaRetiredLocation[]> {
  return client
    .select()
    .from(schema.otaRetiredLocations)
    .where(
      and(
        eq(schema.otaRetiredLocations.distributionId, distribution.id),
        eq(schema.otaRetiredLocations.publicHash, distribution.publicHash),
        isNull(schema.otaRetiredLocations.cleanedAt),
      ),
    )
    .orderBy(schema.otaRetiredLocations.id);
}

/**
 * Moves a live distribution to another destination. The cutover policy
 * (docs/adr/2026-12-22-ota-distribution-moves-design.md):
 *
 * 1. The live release is copied from the database, not rebuilt, so approvals made since stay out.
 * 2. Every file is read back from the new bucket, and the manifest and one file per locale through
 *    its public URL, before the distribution points there. Any failure leaves it where it was.
 * 3. The hash stays the same; only the origin in front of it changes.
 * 4. The old files stay, so apps on the old URL keep working until they update. A move back to
 *    such an address saves its files first, and puts them back if the move fails.
 */
export async function moveOtaDistribution(input: {
  distributionId: string;
  destinationId: string | null;
  actorUserId: string;
  /** The live release the member saw when they confirmed. */
  expectedReleaseId?: string;
}): Promise<Result<OtaMovedDistribution, OtaPublishError>> {
  type Move = {
    distribution: OtaDistribution;
    release: OtaRelease;
    source: OtaResolvedSource;
    target: OtaResolvedTarget;
  };
  const touched: {
    distribution: OtaDistribution;
    target: OtaResolvedTarget;
    replaced: OtaReplacedCopy | null;
    move?: Move;
  }[] = [];

  let moved: Result<Move, OtaPublishError>;
  try {
    // Under the lock publish, rotate and revoke take, so the release that is copied is still the
    // live one, at the same hash, when the destination changes.
    moved = await db.transaction(async (tx): Promise<Result<Move, OtaPublishError>> => {
      const locked = await lockDistribution(input.distributionId, tx);
      if (!locked) {
        return err({ code: "distribution_not_found" });
      }
      if (locked.revokedAt) {
        return err({ code: "revoked" });
      }
      if (locked.destinationId === input.destinationId) {
        return err({ code: "destination_unchanged" });
      }
      const release = await loadLiveRelease(locked.id, tx);
      if (!release) {
        return err({ code: "nothing_released" });
      }
      if (input.expectedReleaseId !== undefined && input.expectedReleaseId !== release.id) {
        return err({ code: "live_release_changed" });
      }
      const target = await resolveOtaPublishTarget(
        { ...locked, destinationId: input.destinationId },
        tx,
        { lock: true },
      );
      if (!target.ok) {
        return target;
      }
      const source = await resolveOtaSource(locked, tx);
      const { store, publicBaseUrl } = target.value;
      const files = {
        hash: locked.publicHash,
        manifest: release.manifest,
        contents: release.contents,
      };
      if (store) {
        const kept = findKeptLocation(
          await loadKeptLocations(locked, tx),
          input.destinationId,
          target.value,
        );
        let replaced: OtaReplacedCopy | null = null;
        if (kept) {
          try {
            replaced = { locationId: kept.id, files: await readOtaFiles(store, locked.publicHash) };
          } catch (error) {
            throw new OtaMoveError({ code: "move_copy_failed" }, error);
          }
        }
        touched.push({ distribution: locked, target: target.value, replaced });
        let mismatches: string[];
        try {
          await restoreOtaRelease({ store, ...files });
          mismatches = await findOtaReleaseMismatches({ store, ...files });
        } catch (error) {
          throw new OtaMoveError({ code: "move_copy_failed" }, error);
        }
        if (mismatches.length > 0) {
          throw new OtaMoveError({ code: "move_copy_failed" });
        }
      }
      // The hosted CDN is ours and serves the saved release itself, so there is nothing to probe.
      if (input.destinationId && !(await isOtaReleasePublic({ publicBaseUrl, ...files }))) {
        throw new OtaMoveError({
          code: "move_public_url_unverified",
          manifestUrl: otaManifestUrl(publicBaseUrl, locked.publicHash),
        });
      }

      // Moving back to an address apps already read makes it live again, not retired.
      for (const kept of await loadKeptLocations(locked, tx)) {
        if (kept.destinationId === input.destinationId && kept.hosted === !input.destinationId) {
          await tx
            .delete(schema.otaRetiredLocations)
            .where(eq(schema.otaRetiredLocations.id, kept.id));
        }
      }
      await retireOtaLocation(
        {
          distribution: locked,
          destination: source.destination,
          publicHash: locked.publicHash,
          reason: "moved",
          hasFiles: true,
          served: release,
        },
        tx,
      );
      const [distribution] = await tx
        .update(schema.otaDistributions)
        .set({
          destinationId: input.destinationId,
          updatedByUserId: input.actorUserId,
          updatedAt: new Date(),
        })
        .where(eq(schema.otaDistributions.id, locked.id))
        .returning();
      if (!distribution) {
        throw new Error("Failed to move the OTA distribution: no row returned.");
      }
      await recordOtaDistributionEvent(tx, {
        distribution,
        kind: "moved",
        actorUserId: input.actorUserId,
        details: {
          fromDestination: source.destination?.name ?? null,
          toDestination: target.value.destinationSettings?.name ?? null,
        },
      });
      const move = { distribution, release, source, target: target.value };
      if (touched[0]) {
        touched[0].move = move;
      }
      return ok(move);
    });
  } catch (error) {
    const [attempt] = touched;
    const landed = attempt
      ? await settleFailedMove({ ...attempt, destinationId: input.destinationId })
      : false;
    if (error instanceof OtaMoveError) {
      logger.error("ota_move_failed", {
        distributionId: input.distributionId,
        code: error.failure.code,
        ...(error.cause ? { error: serializeErrorForLog(error.cause) } : {}),
      });
      return err(error.failure);
    }
    if (!landed || !attempt?.move) {
      throw error;
    }
    moved = ok(attempt.move);
  }
  if (!moved.ok) {
    return moved;
  }

  const { distribution, release, source, target } = moved.value;
  // Edges may hold a "not found" for the hosted URL from before it had this release.
  const cachePurge = target.destinationSettings
    ? ("customer_cdn" as const)
    : await invalidateOtaCloudFront([distribution.publicHash]);
  return ok({
    distribution,
    receipt: otaReleaseReceipt({
      distribution,
      release,
      publicBaseUrl: target.publicBaseUrl,
      destination: target.destination,
      destinationFingerprint: target.fingerprint,
    }),
    previousManifestUrl: otaManifestUrl(source.publicBaseUrl, distribution.publicHash),
    cachePurge,
  });
}

type OtaResolvedSource = {
  destination: OrganizationCdnDestination | null;
  publicBaseUrl: string;
};

/** Where a distribution is read from now. Needs no credentials, so bad keys do not block a move. */
export async function resolveOtaSource(
  distribution: Pick<OtaDistribution, "organizationId" | "destinationId">,
  client: DatabaseClient,
): Promise<OtaResolvedSource> {
  const destination = distribution.destinationId
    ? await getCdnDestination(
        {
          organizationId: distribution.organizationId,
          destinationId: distribution.destinationId,
        },
        client,
      )
    : null;
  return { destination, publicBaseUrl: destination?.publicBaseUrl ?? hostedOtaPublicBaseUrl() };
}

export type OtaDistributionImpact = {
  /** What apps get now, or null while nothing is live. */
  live: { receipt: OtaReleaseReceipt; format: OtaRelease["manifest"]["format"] } | null;
  /** Experiments that deliver this distribution: drafts, scheduled and running ones. */
  experiments: OtaLinkedExperiment[];
};

export type OtaLinkedExperiment = {
  id: string;
  name: string;
  status: "draft" | "active";
  startAt: string;
  endAt: string;
  variantKeys: string[];
};

/** Experiments a move, rotation or revoke of this distribution would reach. */
async function loadLinkedExperiments(distributionId: string): Promise<OtaLinkedExperiment[]> {
  const rows = await db
    .select({
      id: schema.experiments.id,
      name: schema.experiments.name,
      status: schema.experiments.status,
      startAt: schema.experiments.startAt,
      endAt: schema.experiments.endAt,
      variantKey: schema.experimentVariants.key,
    })
    .from(schema.otaExperimentBindings)
    .innerJoin(
      schema.experimentVariants,
      eq(schema.experimentVariants.id, schema.otaExperimentBindings.variantId),
    )
    .innerJoin(
      schema.experiments,
      eq(schema.experiments.id, schema.experimentVariants.experimentId),
    )
    .where(
      and(
        eq(schema.otaExperimentBindings.distributionId, distributionId),
        inArray(schema.experiments.status, ["draft", "active"]),
        gt(schema.experiments.endAt, new Date()),
      ),
    )
    .orderBy(schema.experiments.name, schema.experimentVariants.key);
  const byId = new Map<string, OtaLinkedExperiment>();
  for (const row of rows) {
    const known = byId.get(row.id);
    if (known) {
      known.variantKeys.push(row.variantKey);
      continue;
    }
    byId.set(row.id, {
      id: row.id,
      name: row.name,
      status: row.status === "active" ? "active" : "draft",
      startAt: row.startAt.toISOString(),
      endAt: row.endAt.toISOString(),
      variantKeys: [row.variantKey],
    });
  }
  return [...byId.values()];
}

export async function loadOtaDistributionImpact(
  distribution: OtaDistribution,
): Promise<OtaDistributionImpact> {
  const [release, source, experiments] = await Promise.all([
    distribution.revokedAt ? null : loadLiveRelease(distribution.id),
    resolveOtaSource(distribution, db),
    loadLinkedExperiments(distribution.id),
  ]);
  return {
    live: release
      ? {
          format: release.manifest.format,
          receipt: otaReleaseReceipt({
            distribution,
            release,
            publicBaseUrl: source.publicBaseUrl,
            destination: source.destination
              ? { kind: "custom", name: source.destination.name }
              : { kind: "hosted" },
            destinationFingerprint: otaDestinationFingerprint(
              distribution.destinationId,
              source.destination,
            ),
          }),
        }
      : null,
    experiments,
  };
}

/**
 * Revokes a distribution, then deletes its files wherever they are. The revoke comes first and
 * does not need the bucket: broken credentials must not keep a leaked hash alive. Files that could
 * not be deleted are reported as `cleanup: "incomplete"`; revoking again retries them.
 */
export async function revokeOtaDistributionAndPurge(input: {
  distributionId: string;
  actorUserId: string;
}): Promise<
  Result<
    {
      distribution: OtaDistribution;
      /** Null when nothing was published to purge. */
      cachePurge: OtaCachePurgeStatus | null;
      cleanup: OtaCleanupStatus;
      /** It was revoked before this request, which only retried the cleanup. */
      alreadyRevoked: boolean;
    },
    OtaPublishError
  >
> {
  const revoked = await db.transaction(
    async (
      tx,
    ): Promise<
      Result<
        { distribution: OtaDistribution; alreadyRevoked: boolean; hadFiles: boolean },
        OtaPublishError
      >
    > => {
      const locked = await lockDistribution(input.distributionId, tx);
      if (!locked) {
        return err({ code: "distribution_not_found" });
      }
      if (locked.revokedAt) {
        return ok({ distribution: locked, alreadyRevoked: true, hadFiles: false });
      }
      const [live] = await tx
        .select({ id: schema.otaReleases.id })
        .from(schema.otaReleases)
        .where(
          and(
            eq(schema.otaReleases.distributionId, locked.id),
            eq(schema.otaReleases.status, "success"),
          ),
        )
        .limit(1);
      const source = await resolveOtaSource(locked, tx);
      const updated = await otaDistributionWriter.revoke({
        distributionId: locked.id,
        actorUserId: input.actorUserId,
        db: tx,
      });
      if (!updated.ok) {
        return updated;
      }
      await retireOtaLocation(
        {
          distribution: locked,
          destination: source.destination,
          publicHash: locked.publicHash,
          reason: "revoked",
          hasFiles: live !== undefined,
        },
        tx,
      );
      return ok({
        distribution: updated.value,
        alreadyRevoked: false,
        hadFiles: live !== undefined,
      });
    },
  );
  if (!revoked.ok) {
    return revoked;
  }

  const { alreadyRevoked, distribution, hadFiles } = revoked.value;
  const cleanup = await cleanUpOtaLocations(distribution.id);
  const cachePurge = hadFiles
    ? await invalidateHostedPrefix(distribution, [distribution.publicHash])
    : null;
  return ok({ distribution, cachePurge, cleanup, alreadyRevoked });
}
