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
import type { CdnDestinationSummary, CdnDestinationWriterError } from "@/lib/ota/destinations";
import type { OtaProbeFailureReason } from "@/lib/ota/s3-store";

/** A CDN destination as the settings page reads it: never its credentials. */
export type CdnDestinationView = {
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
  lastValidatedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export function toCdnDestinationView(row: CdnDestinationSummary): CdnDestinationView {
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
    lastValidatedAt: row.lastValidatedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export type CdnDestinationErrorReply = {
  status: 400 | 404 | 409 | 500 | 503;
  code: CdnDestinationWriterError["code"];
  message?: string;
  details?: { distributions: string[] } | { reason: OtaProbeFailureReason };
};

/** The HTTP status and message for a destination writer error, which go-svc passes on. */
export function cdnDestinationErrorReply(
  error: CdnDestinationWriterError,
): CdnDestinationErrorReply {
  switch (error.code) {
    case "destination_not_found":
      return { status: 404, code: error.code, message: "CDN destination not found." };
    case "destination_name_taken":
      return {
        status: 409,
        code: error.code,
        message: "A destination with this name already exists.",
      };
    case "destination_changed":
      return {
        status: 409,
        code: error.code,
        message: "Someone else just changed this destination. Reload and try again.",
      };
    case "destination_location_in_use":
      return {
        status: 409,
        code: error.code,
        message:
          "Distributions still have files in this bucket. Add a new destination and move them to it, or delete their old files first.",
        details: { distributions: error.distributions },
      };
    case "public_url_unverified":
      return {
        status: 409,
        code: error.code,
        message:
          "The new public URL does not serve every live release yet. Point it at this bucket, then save again.",
        details: { distributions: error.distributions },
      };
    case "invalid_name":
      return { status: 400, code: error.code, message: "Enter a destination name." };
    case "invalid_bucket":
      return { status: 400, code: error.code, message: "Enter a valid S3 bucket name." };
    case "invalid_region":
      return { status: 400, code: error.code, message: "Enter a valid AWS region." };
    case "invalid_endpoint":
      return { status: 400, code: error.code, message: "Use an HTTPS S3-compatible endpoint." };
    case "invalid_public_base_url":
      return { status: 400, code: error.code, message: "Use an HTTPS public base URL." };
    case "invalid_credentials":
      return { status: 400, code: error.code, message: "Enter valid AWS access keys." };
    case "destination_probe_failed":
      return {
        status: 503,
        code: error.code,
        message: "Could not access the S3 bucket with these credentials.",
        details: { reason: error.reason },
      };
    case "crypto_failed":
      return { status: 500, code: error.code };
  }
}
