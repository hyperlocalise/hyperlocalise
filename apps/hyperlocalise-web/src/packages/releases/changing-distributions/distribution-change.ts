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
import type { ReactNode } from "react";

import type { Distribution } from "@/packages/releases/browsing-distributions/distribution";

/** How the action reached the CDN cache; see `OtaCachePurgeStatus` in `lib/ota/s3-store`. */
export type CachePurge = "purged" | "failed" | "not_configured" | "customer_cdn" | null;

/** Whether the old files are gone; see `OtaCleanupStatus` in `lib/ota/release`. */
export type CleanupStatus = "done" | "incomplete" | "not_needed";

export type LinkedExperiment = {
  id: string;
  name: string;
  status: "draft" | "active";
  startAt: string;
  endAt: string;
  variantKeys: string[];
};

export type DistributionImpact = {
  live: { receipt: { releaseId: string; sequence: number; manifestUrl: string } } | null;
  experiments: LinkedExperiment[];
};

/** What a link to an experiment needs, for the app to add where it goes. */
export type ExperimentLink = { experimentId: string; className: string; children: ReactNode };

/** How a rotation or a revoke went. */
export type ChangedDistribution = {
  distribution: Distribution;
  cachePurge: CachePurge;
  cleanup: CleanupStatus;
};

/** How a move went. */
export type MovedDistribution = {
  distribution: Distribution;
  previousManifestUrl: string;
  cachePurge: CachePurge;
};

/**
 * The server refused the change, so what apps get is still the same. After any other error the
 * change may have landed.
 */
export class DistributionRefusal extends Error {
  /** `outdated`: someone else rotated the hash first, so trying again can't work. */
  constructor(
    message: string,
    readonly kind: "refused" | "outdated" = "refused",
  ) {
    super(message);
    this.name = "DistributionRefusal";
  }
}
