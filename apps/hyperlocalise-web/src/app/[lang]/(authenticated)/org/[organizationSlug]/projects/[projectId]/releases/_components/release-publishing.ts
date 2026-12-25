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
import type {
  PublishPhase,
  ReleaseCachePurge,
  ReleaseReceipt,
} from "@/packages/releases/reviewing-releases/release-review";

/** How long a publish may take before the dialog checks whether it went live. */
export const PUBLISH_TIMEOUT_MS = 60_000;

/** How long the dialog waits to learn which release is live before it gives up. */
export const STATUS_TIMEOUT_MS = 15_000;

/** Error codes that mean the reviewed content moved on: show the reloaded comparison. */
const STALE_PUBLISH_CODES = new Set(["preview_stale", "live_release_changed"]);

/**
 * What a failed release response means. A 5xx with no error code came from something between
 * the browser and the app (a gateway timeout, say), so the release may have landed: check first.
 */
export function publishFailureKind(
  status: number,
  code: string | null,
): "stale" | "failed" | "unknown" {
  if (code !== null && STALE_PUBLISH_CODES.has(code)) {
    return "stale";
  }
  if (status >= 500 && code === null) {
    return "unknown";
  }
  return "failed";
}

/**
 * Settles a publish whose answer never came back from the live release: when it delivers the
 * reviewed content the publish landed; otherwise nothing went live and publishing is safe again.
 */
export function settlePublishFromLiveRelease(
  previewId: string,
  liveRelease: ReleaseReceipt | null,
  notLiveMessage: string,
): PublishPhase {
  if (liveRelease && liveRelease.previewId === previewId) {
    return { kind: "published", receipt: liveRelease, cachePurge: null, alreadyPublished: true };
  }
  return { kind: "failed", message: notLiveMessage, liveRelease };
}

export function parseReleaseCachePurge(value: unknown): ReleaseCachePurge {
  switch (value) {
    case "purged":
    case "failed":
    case "not_configured":
    case "customer_cdn":
      return value;
    default:
      return null;
  }
}
