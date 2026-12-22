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
import type { MessageDescriptor } from "react-intl";

import { GoSvcClientError } from "@/lib/go-svc/go-svc-client";
import type {
  CdnDestination,
  CdnDestinationCreateInput,
  CdnDestinationUpdateInput,
} from "@/lib/go-svc/go-svc-settings-api";

import { cdnDestinationFormMessages as messages } from "./cdn-destination-form.messages";

/** The API's limit; shorter keys are refused before the bucket is checked. */
export const MIN_KEY_LENGTH = 16;
const DEFAULT_REGION = "us-east-1";
const BUCKET_PATTERN = /^(?!.*\.\.)[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/;
const REGION_PATTERN = /^[a-z0-9][a-z0-9-]{1,31}$/;
const AWS_HOST_PATTERN = /\.amazonaws\.com(\.cn)?$/;

export type StorageProvider = "aws" | "compatible";

export type CredentialsDraft = {
  accessKeyId: string;
  secretAccessKey: string;
  sessionToken: string;
};

export type DestinationDraft = CredentialsDraft & {
  provider: StorageProvider;
  name: string;
  bucket: string;
  region: string;
  endpoint: string;
  publicBaseUrl: string;
  usePathStyle: boolean;
};

export type DestinationField =
  | "name"
  | "bucket"
  | "region"
  | "endpoint"
  | "publicBaseUrl"
  | "accessKeyId"
  | "secretAccessKey";

export type FieldErrors = Partial<Record<DestinationField, MessageDescriptor>>;

export const EMPTY_CREDENTIALS: CredentialsDraft = {
  accessKeyId: "",
  secretAccessKey: "",
  sessionToken: "",
};

function parseUrl(value: string): URL | null {
  return URL.canParse(value) ? new URL(value) : null;
}

/** A regional or private AWS endpoint is still Amazon S3. */
export function storageProvider(endpoint: string | null): StorageProvider {
  if (!endpoint) {
    return "aws";
  }
  return AWS_HOST_PATTERN.test(parseUrl(endpoint)?.hostname ?? "") ? "aws" : "compatible";
}

export function draftFrom(
  destination: CdnDestination | null,
  provider: StorageProvider,
): DestinationDraft {
  return {
    provider: destination ? storageProvider(destination.endpoint) : provider,
    name: destination?.name ?? "",
    bucket: destination?.bucket ?? "",
    region: destination?.region ?? DEFAULT_REGION,
    endpoint: destination?.endpoint ?? "",
    publicBaseUrl: destination?.publicBaseUrl ?? "",
    usePathStyle: destination?.usePathStyle ?? provider === "compatible",
    ...EMPTY_CREDENTIALS,
  };
}

export function createInput(draft: DestinationDraft): CdnDestinationCreateInput {
  const sessionToken = draft.sessionToken.trim();
  return {
    name: draft.name.trim(),
    bucket: draft.bucket.trim(),
    region: draft.region.trim(),
    endpoint: draft.endpoint.trim() || null,
    publicBaseUrl: draft.publicBaseUrl.trim(),
    usePathStyle: draft.usePathStyle,
    accessKeyId: draft.accessKeyId.trim(),
    secretAccessKey: draft.secretAccessKey.trim(),
    ...(sessionToken ? { sessionToken } : {}),
  };
}

export function hasCredentials(draft: CredentialsDraft): boolean {
  return Boolean(draft.accessKeyId || draft.secretAccessKey || draft.sessionToken);
}

/** A new key pair never goes with the previous pair's session token. */
export function credentialsInput(draft: CredentialsDraft): CdnDestinationUpdateInput {
  return {
    accessKeyId: draft.accessKeyId.trim(),
    secretAccessKey: draft.secretAccessKey.trim(),
    sessionToken: draft.sessionToken.trim() || null,
  };
}

/** Only what changed, so an edit never writes back a value someone else has replaced. */
export function changedInput(
  saved: DestinationDraft,
  draft: DestinationDraft,
): CdnDestinationUpdateInput {
  const next = createInput(draft);
  return {
    ...(next.name !== saved.name ? { name: next.name } : {}),
    ...(next.bucket !== saved.bucket ? { bucket: next.bucket } : {}),
    ...(next.region !== saved.region ? { region: next.region } : {}),
    ...(draft.endpoint.trim() !== saved.endpoint ? { endpoint: next.endpoint } : {}),
    ...(next.publicBaseUrl !== saved.publicBaseUrl ? { publicBaseUrl: next.publicBaseUrl } : {}),
    ...(draft.usePathStyle !== saved.usePathStyle ? { usePathStyle: draft.usePathStyle } : {}),
    ...(hasCredentials(draft) ? credentialsInput(draft) : {}),
  };
}

/** What has to be typed before the bucket can be checked. */
export function isComplete(draft: DestinationDraft, options: { needsKeys: boolean }): boolean {
  const required = [
    draft.name,
    draft.bucket,
    draft.region,
    draft.publicBaseUrl,
    ...(draft.provider === "compatible" ? [draft.endpoint] : []),
    ...(options.needsKeys ? [draft.accessKeyId, draft.secretAccessKey] : []),
  ];
  return required.every((value) => value.trim().length > 0);
}

function isHttpsUrl(value: string): boolean {
  return parseUrl(value.trim())?.protocol === "https:";
}

export function credentialErrors(draft: CredentialsDraft): FieldErrors {
  return {
    ...(draft.accessKeyId.trim().length < MIN_KEY_LENGTH
      ? { accessKeyId: messages.invalidKeys }
      : {}),
    ...(draft.secretAccessKey.trim().length < MIN_KEY_LENGTH
      ? { secretAccessKey: messages.invalidKeys }
      : {}),
  };
}

/** Format mistakes the server would refuse too, shown next to the field. */
export function destinationErrors(
  draft: DestinationDraft,
  options: { needsKeys: boolean },
): FieldErrors {
  return {
    ...(BUCKET_PATTERN.test(draft.bucket.trim()) ? {} : { bucket: messages.invalidBucket }),
    ...(REGION_PATTERN.test(draft.region.trim()) ? {} : { region: messages.invalidRegion }),
    ...(draft.endpoint.trim() && !isHttpsUrl(draft.endpoint)
      ? { endpoint: messages.invalidUrl }
      : {}),
    ...(isHttpsUrl(draft.publicBaseUrl) ? {} : { publicBaseUrl: messages.invalidUrl }),
    ...(options.needsKeys ? credentialErrors(draft) : {}),
  };
}

const SERVER_FIELD_ERRORS: Partial<Record<string, FieldErrors>> = {
  invalid_bucket: { bucket: messages.invalidBucket },
  invalid_region: { region: messages.invalidRegion },
  invalid_endpoint: { endpoint: messages.invalidUrl },
  invalid_public_base_url: { publicBaseUrl: messages.invalidUrl },
  destination_name_taken: { name: messages.nameTaken },
};

/** Refusals that belong to one field. */
export function serverFieldErrors(error: unknown): FieldErrors | null {
  return error instanceof GoSvcClientError ? (SERVER_FIELD_ERRORS[error.code] ?? null) : null;
}

const REASON_MESSAGES: Partial<Record<string, MessageDescriptor>> = {
  invalid_credentials: messages.reasonInvalidCredentials,
  access_denied: messages.reasonAccessDenied,
  bucket_not_found: messages.reasonBucketNotFound,
  wrong_region: messages.reasonWrongRegion,
  unreachable: messages.reasonUnreachable,
};

/** Why a bucket check failed. `reason` is what the check saved or answered. */
export function probeReasonMessage(reason: unknown): MessageDescriptor {
  return (
    (typeof reason === "string" ? REASON_MESSAGES[reason] : undefined) ?? messages.reasonUnknown
  );
}

function errorDetail(error: unknown, key: string): unknown {
  const details = error instanceof GoSvcClientError ? error.details : null;
  return details && typeof details === "object"
    ? (details as Record<string, unknown>)[key]
    : undefined;
}

export function isProbeFailure(error: unknown): boolean {
  return error instanceof GoSvcClientError && error.code === "destination_probe_failed";
}

export function probeFailureMessage(error: unknown): MessageDescriptor {
  return probeReasonMessage(errorDetail(error, "reason"));
}

/** Names of the distributions that kept an edit from being saved. */
export function blockedDistributions(error: unknown): string[] {
  const names = errorDetail(error, "distributions");
  return Array.isArray(names)
    ? names.filter((name): name is string => typeof name === "string")
    : [];
}
