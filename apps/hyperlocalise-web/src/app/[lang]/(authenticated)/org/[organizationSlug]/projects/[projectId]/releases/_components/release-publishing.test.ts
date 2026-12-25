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
import { describe, expect, it } from "vite-plus/test";

import type { ReleaseReceipt } from "@/packages/releases/reviewing-releases/release-review";

import {
  parseReleaseCachePurge,
  publishFailureKind,
  settlePublishFromLiveRelease,
} from "./release-publishing";

describe("publishFailureKind", () => {
  it("reloads the comparison when the reviewed content moved on", () => {
    expect(publishFailureKind(409, "preview_stale")).toBe("stale");
    expect(publishFailureKind(409, "live_release_changed")).toBe("stale");
  });

  it("checks the live release when the answer came from a gateway, not the app", () => {
    expect(publishFailureKind(504, null)).toBe("unknown");
    expect(publishFailureKind(502, null)).toBe("unknown");
  });

  it("treats an app error as a publish that wrote nothing", () => {
    expect(publishFailureKind(503, "publish_failed")).toBe("failed");
    expect(publishFailureKind(409, "empty_release")).toBe("failed");
    expect(publishFailureKind(403, null)).toBe("failed");
  });
});

describe("settlePublishFromLiveRelease", () => {
  const live: ReleaseReceipt = {
    releaseId: "release_2",
    sequence: 2,
    releasedAt: "2026-12-21T10:00:00.000Z",
    timestamp: 1,
    previewId: "preview_2",
    destination: { kind: "hosted" },
    publicHash: "hash",
    manifestUrl: "https://ota.test/hash/manifest.json",
    exampleContentUrl: null,
  };

  it("confirms the publish when the live release is the reviewed one", () => {
    expect(settlePublishFromLiveRelease("preview_2", live, "not live")).toEqual({
      kind: "published",
      receipt: live,
      cachePurge: null,
      alreadyPublished: true,
    });
  });

  it("reports what stays live otherwise", () => {
    expect(settlePublishFromLiveRelease("preview_3", live, "not live")).toEqual({
      kind: "failed",
      message: "not live",
      liveRelease: live,
    });
    expect(settlePublishFromLiveRelease("preview_3", null, "not live")).toEqual({
      kind: "failed",
      message: "not live",
      liveRelease: null,
    });
  });
});

describe("parseReleaseCachePurge", () => {
  it("keeps known statuses and drops the rest", () => {
    expect(parseReleaseCachePurge("failed")).toBe("failed");
    expect(parseReleaseCachePurge("customer_cdn")).toBe("customer_cdn");
    expect(parseReleaseCachePurge(null)).toBeNull();
    expect(parseReleaseCachePurge("other")).toBeNull();
  });
});
