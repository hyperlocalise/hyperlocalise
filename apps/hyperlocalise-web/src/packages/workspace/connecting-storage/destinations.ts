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

/** A saved S3 bucket that releases can be delivered from. */
export type StorageDestination = {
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
  /** Distributions that publish here now. They block removal. */
  activeDistributionCount?: number;
  /** Revoked distributions. Removal detaches them and keeps their history. */
  revokedDistributionCount?: number;
};

export type UsedDistribution = {
  id: string;
  name: string;
  projectId: string;
  projectName: string;
  revokedAt: string | null;
  lastReleaseSequence: number | null;
  lastReleasedAt: string | null;
  publicHash: string;
  /** Draft and active experiments that deliver this distribution. */
  experimentNames: string[];
};

export type DestinationUsage = {
  distributions: UsedDistribution[];
  /** Old copies in the bucket that only this saved connection can delete. */
  leftoverLocationCount: number;
};

export type DestinationInput = {
  name: string;
  bucket: string;
  region: string;
  endpoint?: string | null;
  publicBaseUrl: string;
  usePathStyle?: boolean;
  accessKeyId: string;
  secretAccessKey: string;
  sessionToken?: string | null;
};

/** Only the fields to change. Keys left out stay as they are. */
export type DestinationChange = Partial<DestinationInput>;

/** Why the server refused. The app throws it, and the message is the reason to show, if any. */
export class DestinationError extends Error {
  readonly code: string;
  /** What the check of the bucket answered. */
  readonly probeReason: string | undefined;
  /** Names of the distributions that kept an edit from being saved. */
  readonly distributions: string[];

  constructor(
    message: string,
    options: {
      code: string;
      probeReason?: string;
      distributions?: string[];
      cause?: unknown;
    },
  ) {
    super(message, { cause: options.cause });
    this.name = "DestinationError";
    this.code = options.code;
    this.probeReason = options.probeReason;
    this.distributions = options.distributions ?? [];
  }
}
