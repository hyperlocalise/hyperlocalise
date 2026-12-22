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
import { and, desc, eq, isNull } from "drizzle-orm";

import { db, schema, type DatabaseClient } from "@/lib/database/client";
import type { OrganizationCdnDestination } from "@/lib/database/types";
import { createLogger, serializeErrorForLog } from "@/lib/log";
import { mapWithConcurrency } from "@/lib/primitives/map-with-concurrency/map-with-concurrency";
import { err, isErr, ok, type Result } from "@/lib/primitives/result/results";
import {
  decryptProviderCredential,
  encryptProviderCredential,
  maskProviderCredentialSuffix,
} from "@/lib/security/provider-credential-crypto";
import { validatePublicHttpUrl } from "@/lib/security/ssrf-guard";

import { isOtaReleasePublic } from "./public-check";
import {
  classifyS3ProbeError,
  probeS3Location,
  type OtaProbeFailureReason,
  type OtaS3Credentials,
  type OtaS3Location,
} from "./s3-store";

const logger = createLogger("ota-destinations");

const DESTINATION_NAME_MAX_LENGTH = 120;
const LIVE_CHECK_CONCURRENCY = 4;
/** Leaves time to answer within the request limit when a URL hangs. */
const LIVE_CHECK_BUDGET_MS = 60_000;
const AWS_BUCKET_PATTERN = /^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/;
const AWS_REGION_PATTERN = /^[a-z0-9][a-z0-9-]{1,31}$/;

export type CdnDestinationWriterError =
  | { code: "invalid_name" }
  | { code: "invalid_bucket" }
  | { code: "invalid_region" }
  | { code: "invalid_endpoint" }
  | { code: "invalid_public_base_url" }
  | { code: "invalid_credentials" }
  | { code: "destination_not_found" }
  | { code: "destination_name_taken" }
  /** Another edit landed while this one was being checked. */
  | { code: "destination_changed" }
  /** The files of live distributions are in the current bucket; moving them is a migration. */
  | { code: "destination_location_in_use"; distributions: string[] }
  /** Live distributions whose release the proposed public URL does not serve. */
  | { code: "public_url_unverified"; distributions: string[] }
  | { code: "destination_probe_failed"; message: string; reason: OtaProbeFailureReason }
  | { code: "crypto_failed" };

function isUniqueViolation(error: unknown) {
  if (!(error instanceof Error)) {
    return false;
  }
  if ("code" in error && error.code === "23505") {
    return true;
  }
  const cause = "cause" in error ? error.cause : undefined;
  return typeof cause === "object" && cause !== null && "code" in cause && cause.code === "23505";
}

export type CdnDestinationSecret = OtaS3Credentials;

export type CdnDestinationSummary = {
  id: string;
  name: string;
  bucket: string;
  region: string;
  endpoint: string | null;
  publicBaseUrl: string;
  usePathStyle: boolean;
  maskedSecretSuffix: string;
  validationStatus: string;
  validationMessage: string | null;
  lastValidatedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

export type CreateCdnDestinationInput = {
  organizationId: string;
  actorUserId: string;
  name: string;
  bucket: string;
  region: string;
  endpoint?: string | null;
  publicBaseUrl: string;
  usePathStyle?: boolean;
  accessKeyId: string;
  secretAccessKey: string;
  sessionToken?: string | null;
  probe?: (location: OtaS3Location) => Promise<void>;
};

export type UpdateCdnDestinationInput = {
  destinationId: string;
  organizationId: string;
  actorUserId: string;
  name?: string;
  bucket?: string;
  region?: string;
  endpoint?: string | null;
  publicBaseUrl?: string;
  usePathStyle?: boolean;
  accessKeyId?: string;
  secretAccessKey?: string;
  sessionToken?: string | null;
  probe?: (location: OtaS3Location) => Promise<void>;
};

function summarize(row: OrganizationCdnDestination): CdnDestinationSummary {
  return {
    id: row.id,
    name: row.name,
    bucket: row.bucket,
    region: row.region,
    endpoint: row.endpoint,
    publicBaseUrl: row.publicBaseUrl,
    usePathStyle: row.usePathStyle,
    maskedSecretSuffix: row.maskedSecretSuffix,
    validationStatus: row.validationStatus,
    validationMessage: row.validationMessage,
    lastValidatedAt: row.lastValidatedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function normalizeName(name: string): Result<string, CdnDestinationWriterError> {
  const trimmed = name.trim();
  if (trimmed.length === 0 || trimmed.length > DESTINATION_NAME_MAX_LENGTH) {
    return err({ code: "invalid_name" });
  }
  return ok(trimmed);
}

function normalizeBucket(bucket: string): Result<string, CdnDestinationWriterError> {
  const trimmed = bucket.trim();
  if (!AWS_BUCKET_PATTERN.test(trimmed) || trimmed.includes("..")) {
    return err({ code: "invalid_bucket" });
  }
  return ok(trimmed);
}

function normalizeRegion(region: string): Result<string, CdnDestinationWriterError> {
  const trimmed = region.trim();
  if (!AWS_REGION_PATTERN.test(trimmed)) {
    return err({ code: "invalid_region" });
  }
  return ok(trimmed);
}

function normalizeEndpoint(
  endpoint: string | null | undefined,
): Result<string | null, CdnDestinationWriterError> {
  if (endpoint == null || endpoint.trim().length === 0) {
    return ok(null);
  }
  const parsed = validatePublicHttpUrl(endpoint.trim());
  if (!parsed.ok || parsed.value.protocol !== "https:") {
    return err({ code: "invalid_endpoint" });
  }
  return ok(parsed.value.toString().replace(/\/+$/, ""));
}

function normalizePublicBaseUrl(url: string): Result<string, CdnDestinationWriterError> {
  const parsed = validatePublicHttpUrl(url.trim());
  if (!parsed.ok || parsed.value.protocol !== "https:") {
    return err({ code: "invalid_public_base_url" });
  }
  return ok(parsed.value.toString().replace(/\/+$/, ""));
}

function normalizeCredentials(input: {
  accessKeyId: string;
  secretAccessKey: string;
  sessionToken?: string | null;
}): Result<CdnDestinationSecret, CdnDestinationWriterError> {
  const accessKeyId = input.accessKeyId.trim();
  const secretAccessKey = input.secretAccessKey.trim();
  const sessionToken = input.sessionToken?.trim();
  if (accessKeyId.length < 16 || secretAccessKey.length < 16) {
    return err({ code: "invalid_credentials" });
  }
  return ok({
    accessKeyId,
    secretAccessKey,
    sessionToken: sessionToken && sessionToken.length > 0 ? sessionToken : undefined,
  });
}

function encryptSecret(secret: CdnDestinationSecret): Result<
  {
    encryptionAlgorithm: string;
    ciphertext: string;
    iv: string;
    authTag: string;
    keyVersion: number;
    maskedSecretSuffix: string;
  },
  CdnDestinationWriterError
> {
  const encrypted = encryptProviderCredential(JSON.stringify(secret));
  if (isErr(encrypted)) {
    return err({ code: "crypto_failed" });
  }
  return ok({
    encryptionAlgorithm: encrypted.value.algorithm,
    ciphertext: encrypted.value.ciphertext,
    iv: encrypted.value.iv,
    authTag: encrypted.value.authTag,
    keyVersion: encrypted.value.keyVersion,
    maskedSecretSuffix: maskProviderCredentialSuffix(secret.accessKeyId),
  });
}

export function decryptCdnDestinationSecret(
  row: OrganizationCdnDestination,
): Result<CdnDestinationSecret, CdnDestinationWriterError> {
  const decrypted = decryptProviderCredential({
    algorithm: row.encryptionAlgorithm,
    keyVersion: row.keyVersion,
    ciphertext: row.ciphertext,
    iv: row.iv,
    authTag: row.authTag,
  });
  if (isErr(decrypted)) {
    return err({ code: "crypto_failed" });
  }

  try {
    const parsed = JSON.parse(decrypted.value) as Partial<CdnDestinationSecret>;
    if (
      typeof parsed.accessKeyId !== "string" ||
      typeof parsed.secretAccessKey !== "string" ||
      parsed.accessKeyId.length === 0 ||
      parsed.secretAccessKey.length === 0
    ) {
      return err({ code: "crypto_failed" });
    }
    return ok({
      accessKeyId: parsed.accessKeyId,
      secretAccessKey: parsed.secretAccessKey,
      sessionToken: typeof parsed.sessionToken === "string" ? parsed.sessionToken : undefined,
    });
  } catch {
    return err({ code: "crypto_failed" });
  }
}

export function cdnDestinationToS3Location(
  row: OrganizationCdnDestination,
  secret: CdnDestinationSecret,
): OtaS3Location {
  return {
    bucket: row.bucket,
    region: row.region,
    endpoint: row.endpoint,
    usePathStyle: row.usePathStyle,
    credentials: secret,
  };
}

export async function listCdnDestinations(
  organizationId: string,
): Promise<CdnDestinationSummary[]> {
  const rows = await db
    .select()
    .from(schema.organizationCdnDestinations)
    .where(eq(schema.organizationCdnDestinations.organizationId, organizationId))
    .orderBy(desc(schema.organizationCdnDestinations.updatedAt));
  return rows.map(summarize);
}

export async function getCdnDestination(
  input: {
    organizationId: string;
    destinationId: string;
  },
  /** Pass the open transaction when there is one, so the read does not take another connection. */
  client: DatabaseClient = db,
  options: {
    /**
     * Holds the row until the transaction ends, so its bucket and public URL cannot change under
     * a publish or a move that is writing to them.
     */
    lock?: boolean;
  } = {},
): Promise<OrganizationCdnDestination | null> {
  const query = client
    .select()
    .from(schema.organizationCdnDestinations)
    .where(
      and(
        eq(schema.organizationCdnDestinations.organizationId, input.organizationId),
        eq(schema.organizationCdnDestinations.id, input.destinationId),
      ),
    )
    .limit(1);
  const [row] = await (options.lock ? query.for("share") : query);
  return row ?? null;
}

type OtaStorage = Pick<OrganizationCdnDestination, "bucket" | "endpoint">;

const AWS_S3_HOST_PATTERN = /^(?:.+\.)?s3(?:-[a-z0-9-]+)?(?:\.[a-z0-9-]+)*\.amazonaws\.com(\.cn)?$/;

/** AWS answers for a bucket at many hosts, and bucket names are unique across them. */
function storageService(endpoint: string | null): string {
  if (!endpoint) {
    return "aws";
  }
  const url = new URL(endpoint);
  const aws = AWS_S3_HOST_PATTERN.exec(url.hostname);
  return aws ? `aws${aws[1] ?? ""}` : `${url.host}${url.pathname.replace(/\/+$/, "")}`;
}

/** Whether two destinations keep their files in the same bucket. */
export function sameOtaStorage(left: OtaStorage, right: OtaStorage): boolean {
  return (
    left.bucket === right.bucket && storageService(left.endpoint) === storageService(right.endpoint)
  );
}

/** Unrevoked distributions with a live release at this destination, with that release's manifest. */
async function loadLiveDistributionsAt(destinationId: string, client: DatabaseClient) {
  return client
    .selectDistinctOn([schema.otaDistributions.id], {
      id: schema.otaDistributions.id,
      name: schema.otaDistributions.name,
      publicHash: schema.otaDistributions.publicHash,
      releaseId: schema.otaReleases.id,
      manifest: schema.otaReleases.manifest,
    })
    .from(schema.otaDistributions)
    .innerJoin(
      schema.otaReleases,
      and(
        eq(schema.otaReleases.distributionId, schema.otaDistributions.id),
        eq(schema.otaReleases.status, "success"),
      ),
    )
    .where(
      and(
        eq(schema.otaDistributions.destinationId, destinationId),
        isNull(schema.otaDistributions.revokedAt),
      ),
    )
    .orderBy(schema.otaDistributions.id, desc(schema.otaReleases.sequence));
}

/** Names of distributions whose old files at this destination are still to be deleted. */
async function loadLeftoverNamesAt(
  destinationId: string,
  client: DatabaseClient,
): Promise<string[]> {
  const rows = await client
    .selectDistinct({ name: schema.otaDistributions.name })
    .from(schema.otaRetiredLocations)
    .innerJoin(
      schema.otaDistributions,
      eq(schema.otaDistributions.id, schema.otaRetiredLocations.distributionId),
    )
    .where(
      and(
        eq(schema.otaRetiredLocations.destinationId, destinationId),
        isNull(schema.otaRetiredLocations.cleanedAt),
      ),
    );
  return rows.map((row) => row.name);
}

type LiveDistribution = Awaited<ReturnType<typeof loadLiveDistributionsAt>>[number];

const liveVersion = (live: Pick<LiveDistribution, "id" | "publicHash" | "releaseId">) =>
  [live.id, live.publicHash, live.releaseId].join(":");

/** Checks every live release at a new public URL. Slow, so it runs before any lock is taken. */
async function verifyPublicUrl(
  destinationId: string,
  publicBaseUrl: string,
): Promise<Result<ReadonlySet<string>, CdnDestinationWriterError>> {
  const live = await loadLiveDistributionsAt(destinationId, db);
  const deadline = Date.now() + LIVE_CHECK_BUDGET_MS;
  const served = await mapWithConcurrency(
    live,
    LIVE_CHECK_CONCURRENCY,
    async (distribution) =>
      Date.now() < deadline &&
      (await isOtaReleasePublic({
        publicBaseUrl,
        hash: distribution.publicHash,
        manifest: distribution.manifest,
      })),
  );
  const broken = live.filter((_, index) => !served[index]).map((distribution) => distribution.name);
  return broken.length > 0
    ? err({ code: "public_url_unverified", distributions: broken })
    : ok(new Set(live.map(liveVersion)));
}

/**
 * Refuses an edit that would break a URL apps read now, with the destination locked. A new bucket
 * or endpoint does not have the files, and cleanup could no longer reach the ones left behind, so
 * it is refused outright. A new public URL is fine once `verified` holds every live release.
 */
async function checkLiveDistributions(
  current: OrganizationCdnDestination,
  next: { bucket: string; endpoint: string | null; publicBaseUrl: string },
  verified: ReadonlySet<string>,
  client: DatabaseClient,
): Promise<Result<void, CdnDestinationWriterError>> {
  const moved = !sameOtaStorage(current, next);
  if (!moved && next.publicBaseUrl === current.publicBaseUrl) {
    return ok(undefined);
  }
  const live = await loadLiveDistributionsAt(current.id, client);
  if (moved) {
    const names = new Set([
      ...live.map((distribution) => distribution.name),
      ...(await loadLeftoverNamesAt(current.id, client)),
    ]);
    if (names.size > 0) {
      return err({ code: "destination_location_in_use", distributions: [...names] });
    }
  }
  return live.every((distribution) => verified.has(liveVersion(distribution)))
    ? ok(undefined)
    : err({ code: "destination_changed" });
}

async function runProbe(
  location: OtaS3Location,
  probe: CreateCdnDestinationInput["probe"],
): Promise<Result<void, CdnDestinationWriterError>> {
  try {
    await (probe ?? probeS3Location)(location);
    return ok(undefined);
  } catch (error) {
    const reason = classifyS3ProbeError(error);
    logger.error("cdn_destination_probe_failed", { reason, error: serializeErrorForLog(error) });
    return err({
      code: "destination_probe_failed",
      message: "Could not access the S3 bucket with these credentials.",
      reason,
    });
  }
}

export async function createCdnDestination(
  input: CreateCdnDestinationInput,
): Promise<Result<CdnDestinationSummary, CdnDestinationWriterError>> {
  const name = normalizeName(input.name);
  if (!name.ok) return name;
  const bucket = normalizeBucket(input.bucket);
  if (!bucket.ok) return bucket;
  const region = normalizeRegion(input.region);
  if (!region.ok) return region;
  const endpoint = normalizeEndpoint(input.endpoint);
  if (!endpoint.ok) return endpoint;
  const publicBaseUrl = normalizePublicBaseUrl(input.publicBaseUrl);
  if (!publicBaseUrl.ok) return publicBaseUrl;
  const secret = normalizeCredentials(input);
  if (!secret.ok) return secret;
  const encrypted = encryptSecret(secret.value);
  if (!encrypted.ok) return encrypted;

  const location = {
    bucket: bucket.value,
    region: region.value,
    endpoint: endpoint.value,
    usePathStyle: input.usePathStyle === true,
    credentials: secret.value,
  };
  const probed = await runProbe(location, input.probe);
  if (!probed.ok) return probed;

  try {
    const [row] = await db
      .insert(schema.organizationCdnDestinations)
      .values({
        organizationId: input.organizationId,
        name: name.value,
        bucket: bucket.value,
        region: region.value,
        endpoint: endpoint.value,
        publicBaseUrl: publicBaseUrl.value,
        usePathStyle: input.usePathStyle === true,
        ...encrypted.value,
        validationStatus: "valid",
        validationMessage: null,
        lastValidatedAt: new Date(),
        createdByUserId: input.actorUserId,
        updatedByUserId: input.actorUserId,
      })
      .returning();

    if (!row) {
      return err({ code: "crypto_failed" });
    }
    return ok(summarize(row));
  } catch (error) {
    if (isUniqueViolation(error)) {
      return err({ code: "destination_name_taken" });
    }
    throw error;
  }
}

export async function updateCdnDestination(
  input: UpdateCdnDestinationInput,
): Promise<Result<CdnDestinationSummary, CdnDestinationWriterError>> {
  const existing = await getCdnDestination({
    organizationId: input.organizationId,
    destinationId: input.destinationId,
  });
  if (!existing) {
    return err({ code: "destination_not_found" });
  }

  const patch: Partial<typeof schema.organizationCdnDestinations.$inferInsert> = {
    updatedByUserId: input.actorUserId,
    updatedAt: new Date(),
  };

  if (input.name !== undefined) {
    const name = normalizeName(input.name);
    if (!name.ok) return name;
    patch.name = name.value;
  }
  if (input.bucket !== undefined) {
    const bucket = normalizeBucket(input.bucket);
    if (!bucket.ok) return bucket;
    patch.bucket = bucket.value;
  }
  if (input.region !== undefined) {
    const region = normalizeRegion(input.region);
    if (!region.ok) return region;
    patch.region = region.value;
  }
  if (input.endpoint !== undefined) {
    const endpoint = normalizeEndpoint(input.endpoint);
    if (!endpoint.ok) return endpoint;
    patch.endpoint = endpoint.value;
  }
  if (input.publicBaseUrl !== undefined) {
    const publicBaseUrl = normalizePublicBaseUrl(input.publicBaseUrl);
    if (!publicBaseUrl.ok) return publicBaseUrl;
    patch.publicBaseUrl = publicBaseUrl.value;
  }
  if (input.usePathStyle !== undefined) {
    patch.usePathStyle = input.usePathStyle;
  }

  let secret: CdnDestinationSecret | null = null;
  if (
    input.accessKeyId !== undefined ||
    input.secretAccessKey !== undefined ||
    input.sessionToken !== undefined
  ) {
    const decrypted = decryptCdnDestinationSecret(existing);
    if (!decrypted.ok) return decrypted;
    const next = normalizeCredentials({
      accessKeyId: input.accessKeyId ?? decrypted.value.accessKeyId,
      secretAccessKey: input.secretAccessKey ?? decrypted.value.secretAccessKey,
      sessionToken:
        input.sessionToken === undefined ? decrypted.value.sessionToken : input.sessionToken,
    });
    if (!next.ok) return next;
    const encrypted = encryptSecret(next.value);
    if (!encrypted.ok) return encrypted;
    Object.assign(patch, encrypted.value);
    secret = next.value;
  } else {
    const decrypted = decryptCdnDestinationSecret(existing);
    if (!decrypted.ok) return decrypted;
    secret = decrypted.value;
  }

  const location: OtaS3Location = {
    bucket: (patch.bucket as string | undefined) ?? existing.bucket,
    region: (patch.region as string | undefined) ?? existing.region,
    // Null clears the endpoint, so only a field left out keeps the saved one.
    endpoint: patch.endpoint === undefined ? existing.endpoint : patch.endpoint,
    usePathStyle:
      typeof patch.usePathStyle === "boolean" ? patch.usePathStyle : existing.usePathStyle,
    credentials: secret,
  };
  const probed = await runProbe(location, input.probe);
  if (!probed.ok) return probed;
  patch.validationStatus = "valid";
  patch.validationMessage = null;
  patch.lastValidatedAt = new Date();

  const next = {
    bucket: location.bucket,
    endpoint: location.endpoint ?? null,
    publicBaseUrl: patch.publicBaseUrl ?? existing.publicBaseUrl,
  };
  let verified: ReadonlySet<string> = new Set();
  // A new bucket with live files is refused below, so there is nothing to verify for it.
  if (next.publicBaseUrl !== existing.publicBaseUrl && sameOtaStorage(existing, next)) {
    const checked = await verifyPublicUrl(existing.id, next.publicBaseUrl);
    if (!checked.ok) return checked;
    verified = checked.value;
  }

  try {
    const updated = await db.transaction(
      async (tx): Promise<Result<OrganizationCdnDestination, CdnDestinationWriterError>> => {
        const [locked] = await tx
          .select()
          .from(schema.organizationCdnDestinations)
          .where(eq(schema.organizationCdnDestinations.id, existing.id))
          .for("update")
          .limit(1);
        if (!locked) {
          return err({ code: "destination_not_found" });
        }
        // The bucket was probed with what `existing` had, so a newer edit needs a new probe.
        if (locked.updatedAt.getTime() !== existing.updatedAt.getTime()) {
          return err({ code: "destination_changed" });
        }
        const safe = await checkLiveDistributions(locked, next, verified, tx);
        if (!safe.ok) {
          return safe;
        }
        const [row] = await tx
          .update(schema.organizationCdnDestinations)
          .set(patch)
          .where(eq(schema.organizationCdnDestinations.id, existing.id))
          .returning();
        return row ? ok(row) : err({ code: "destination_not_found" });
      },
    );
    return updated.ok ? ok(summarize(updated.value)) : updated;
  } catch (error) {
    if (isUniqueViolation(error)) {
      return err({ code: "destination_name_taken" });
    }
    throw error;
  }
}

/** Checks the bucket again with the saved credentials and records the result. */
export async function testCdnDestination(input: {
  organizationId: string;
  destinationId: string;
  probe?: CreateCdnDestinationInput["probe"];
}): Promise<Result<CdnDestinationSummary, CdnDestinationWriterError>> {
  const existing = await getCdnDestination(input);
  if (!existing) {
    return err({ code: "destination_not_found" });
  }
  const secret = decryptCdnDestinationSecret(existing);
  if (!secret.ok) return secret;

  const probed = await runProbe(cdnDestinationToS3Location(existing, secret.value), input.probe);
  const saved = await db.transaction(async (tx) => {
    const [locked] = await tx
      .select({ updatedAt: schema.organizationCdnDestinations.updatedAt })
      .from(schema.organizationCdnDestinations)
      .where(eq(schema.organizationCdnDestinations.id, existing.id))
      .for("update")
      .limit(1);
    // An edit that landed during the check has its own, newer result.
    if (locked?.updatedAt.getTime() !== existing.updatedAt.getTime()) {
      return null;
    }
    const [row] = await tx
      .update(schema.organizationCdnDestinations)
      .set({
        validationStatus: probed.ok ? "valid" : "invalid",
        validationMessage:
          !probed.ok && probed.error.code === "destination_probe_failed"
            ? probed.error.reason
            : null,
        lastValidatedAt: new Date(),
        // A check is not an edit: it must not reorder the list or refuse an edit in progress.
        updatedAt: existing.updatedAt,
      })
      .where(eq(schema.organizationCdnDestinations.id, existing.id))
      .returning();
    return row ?? null;
  });
  if (!probed.ok) return probed;
  return saved ? ok(summarize(saved)) : err({ code: "destination_changed" });
}
