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
import { Agent } from "node:https";

import { CreateInvalidationCommand, CloudFrontClient } from "@aws-sdk/client-cloudfront";
import {
  DeleteObjectsCommand,
  GetObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
  type S3ClientConfig,
} from "@aws-sdk/client-s3";

import { env } from "@/lib/env";
import { createLogger, serializeErrorForLog } from "@/lib/log";
import { publicHostLookup } from "@/lib/security/ssrf-guard-dns";

import type { OtaObjectStore, OtaStoredObject } from "./store";

const logger = createLogger("ota-s3");

/** The SDK's own limit, which a custom agent has to repeat. */
const MAX_SOCKETS = 50;

export type OtaS3Credentials = {
  accessKeyId: string;
  secretAccessKey: string;
  sessionToken?: string;
};

export type OtaS3Location = {
  bucket: string;
  region: string;
  endpoint?: string | null;
  usePathStyle?: boolean;
  credentials?: OtaS3Credentials;
};

function createS3Client(location: OtaS3Location): S3Client {
  const config: S3ClientConfig = {
    region: location.region,
    forcePathStyle: location.usePathStyle === true,
    maxAttempts: 2,
  };
  if (location.endpoint) {
    config.endpoint = location.endpoint;
  }
  // Only a customer's location has its own keys. Its endpoint is a name they control, which can lead
  // to a private address now or later, so every connection checks where it goes.
  if (location.endpoint && location.credentials) {
    config.requestHandler = {
      httpsAgent: new Agent({
        keepAlive: true,
        lookup: publicHostLookup,
        maxSockets: MAX_SOCKETS,
      }),
    };
  }
  if (location.credentials) {
    config.credentials = {
      accessKeyId: location.credentials.accessKeyId,
      secretAccessKey: location.credentials.secretAccessKey,
      sessionToken: location.credentials.sessionToken,
    };
  }
  return new S3Client(config);
}

async function collectPrefixKeys(
  client: S3Client,
  bucket: string,
  prefix: string,
): Promise<string[]> {
  const keys: string[] = [];
  let continuationToken: string | undefined;
  do {
    const listed = await client.send(
      new ListObjectsV2Command({
        Bucket: bucket,
        Prefix: prefix,
        ContinuationToken: continuationToken,
      }),
    );
    for (const object of listed.Contents ?? []) {
      if (object.Key) {
        keys.push(object.Key);
      }
    }
    continuationToken = listed.IsTruncated ? listed.NextContinuationToken : undefined;
  } while (continuationToken);
  return keys;
}

export function createS3OtaObjectStore(location: OtaS3Location): OtaObjectStore {
  const client = createS3Client(location);

  return {
    async put(input) {
      await client.send(
        new PutObjectCommand({
          Bucket: location.bucket,
          Key: input.key,
          Body: input.body,
          ContentType: input.contentType,
          CacheControl: input.cacheControl,
        }),
      );
    },
    async get(key): Promise<OtaStoredObject | null> {
      try {
        const response = await client.send(
          new GetObjectCommand({
            Bucket: location.bucket,
            Key: key,
          }),
        );
        const bytes = await response.Body?.transformToByteArray();
        if (!bytes) {
          return null;
        }
        return {
          body: Buffer.from(bytes),
          contentType: response.ContentType ?? "application/octet-stream",
          cacheControl: response.CacheControl ?? "public, max-age=3600",
        };
      } catch (error) {
        if (typeof error === "object" && error && "name" in error && error.name === "NoSuchKey") {
          return null;
        }
        if (typeof error === "object" && error && "$metadata" in error) {
          const metadata = error.$metadata as { httpStatusCode?: number };
          if (metadata.httpStatusCode === 404) {
            return null;
          }
        }
        throw error;
      }
    },
    async listPrefix(prefix) {
      return collectPrefixKeys(client, location.bucket, prefix);
    },
    async deletePrefix(prefix) {
      const keys = await collectPrefixKeys(client, location.bucket, prefix);
      for (let index = 0; index < keys.length; index += 1000) {
        const chunk = keys.slice(index, index + 1000);
        if (chunk.length === 0) {
          continue;
        }
        await client.send(
          new DeleteObjectsCommand({
            Bucket: location.bucket,
            Delete: { Objects: chunk.map((Key) => ({ Key })), Quiet: true },
          }),
        );
      }
    },
  };
}

/** Why a bucket check failed, so the member knows which field to fix. */
export type OtaProbeFailureReason =
  | "invalid_credentials"
  | "access_denied"
  | "bucket_not_found"
  | "wrong_region"
  | "unreachable"
  | "unknown";

const PROBE_FAILURE_REASONS: Partial<Record<string, OtaProbeFailureReason>> = {
  InvalidAccessKeyId: "invalid_credentials",
  SignatureDoesNotMatch: "invalid_credentials",
  InvalidToken: "invalid_credentials",
  ExpiredToken: "invalid_credentials",
  InvalidClientTokenId: "invalid_credentials",
  AccessDenied: "access_denied",
  AllAccessDisabled: "access_denied",
  AccountProblem: "access_denied",
  NoSuchBucket: "bucket_not_found",
  PermanentRedirect: "wrong_region",
  TemporaryRedirect: "wrong_region",
  AuthorizationHeaderMalformed: "wrong_region",
  IllegalLocationConstraintException: "wrong_region",
  TimeoutError: "unreachable",
  ENOTFOUND: "unreachable",
  ECONNREFUSED: "unreachable",
  ECONNRESET: "unreachable",
  ETIMEDOUT: "unreachable",
  EHOSTUNREACH: "unreachable",
};

export function classifyS3ProbeError(error: unknown): OtaProbeFailureReason {
  if (typeof error !== "object" || error === null) {
    return "unknown";
  }
  const named = [
    "code" in error ? error.code : undefined,
    "Code" in error ? error.Code : undefined,
    "name" in error ? error.name : undefined,
  ];
  for (const name of named) {
    const reason = typeof name === "string" ? PROBE_FAILURE_REASONS[name] : undefined;
    if (reason) {
      return reason;
    }
  }
  // Some compatible services answer with a status and no S3 error code.
  const metadata = "$metadata" in error ? error.$metadata : undefined;
  const status =
    typeof metadata === "object" && metadata !== null && "httpStatusCode" in metadata
      ? metadata.httpStatusCode
      : undefined;
  if (status === 401) return "invalid_credentials";
  if (status === 403) return "access_denied";
  if (status === 404) return "bucket_not_found";
  if (status === 301 || status === 307) return "wrong_region";
  return "unknown";
}

/** Lists, writes and deletes, which is everything a release needs. Throws the S3 error. */
export async function probeS3Location(location: OtaS3Location): Promise<void> {
  const client = createS3Client(location);
  // Not HeadBucket: it needs the same permission, but its errors have no body to say what is wrong.
  await client.send(new ListObjectsV2Command({ Bucket: location.bucket, MaxKeys: 1 }));
  const probeKey = `hyperlocalise-ota-probe/${crypto.randomUUID()}`;
  await client.send(
    new PutObjectCommand({
      Bucket: location.bucket,
      Key: probeKey,
      Body: Buffer.from("ok", "utf8"),
      ContentType: "text/plain",
    }),
  );
  const deleted = await client.send(
    new DeleteObjectsCommand({
      Bucket: location.bucket,
      Delete: { Objects: [{ Key: probeKey }], Quiet: true },
    }),
  );
  // A refused delete is reported in the body of a successful response.
  const refused = deleted.Errors?.[0];
  if (refused) {
    throw Object.assign(new Error("Could not delete the temporary object"), {
      name: refused.Code ?? "AccessDenied",
    });
  }
}

export function hostedOtaS3Location(): OtaS3Location | null {
  const bucket = env.OTA_S3_BUCKET?.trim();
  if (!bucket) {
    return null;
  }
  return {
    bucket,
    region: env.OTA_S3_REGION?.trim() || env.AWS_REGION,
    endpoint: env.OTA_S3_ENDPOINT?.trim() || null,
    usePathStyle: env.OTA_S3_FORCE_PATH_STYLE === "true",
  };
}

/**
 * How a publish, rotate or revoke reached the CDN cache:
 * - `purged`: CloudFront invalidation was created for the distribution's paths.
 * - `failed`: the invalidation request failed; edges serve the old files until they expire.
 * - `not_configured`: hosted CDN without `OTA_CLOUDFRONT_DISTRIBUTION_ID`, so nothing is purged.
 * - `customer_cdn`: the files live on the workspace's own CDN, which Hyperlocalise cannot purge.
 */
export type OtaCachePurgeStatus = "purged" | "failed" | "not_configured" | "customer_cdn";

export async function invalidateOtaCloudFront(
  hashes: readonly string[],
): Promise<OtaCachePurgeStatus> {
  const distributionId = env.OTA_CLOUDFRONT_DISTRIBUTION_ID?.trim();
  if (!distributionId) {
    return "not_configured";
  }
  if (hashes.length === 0) {
    return "purged";
  }

  try {
    const client = new CloudFrontClient({ region: env.AWS_REGION });
    const paths = hashes.flatMap((hash) => [`/${hash}`, `/${hash}/*`]);
    await client.send(
      new CreateInvalidationCommand({
        DistributionId: distributionId,
        InvalidationBatch: {
          CallerReference: `${Date.now()}-${hashes.join("-")}`,
          Paths: { Quantity: paths.length, Items: paths },
        },
      }),
    );
    return "purged";
  } catch (error) {
    logger.error("cloudfront_invalidation_failed", {
      error: serializeErrorForLog(error),
    });
    return "failed";
  }
}
