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
import type { Distribution } from "./distribution";

/** A live distribution, with a change that waits for the next release. */
export const liveDistribution: Distribution = {
  id: "dist_1",
  name: "Website production",
  publicHash: "a".repeat(32),
  format: "json",
  branchName: "main",
  fileIds: ["file_1"],
  locales: ["en-US", "fr-FR", "es-ES", "ja-JP"],
  destinationId: null,
  destinationName: "Hyperlocalise CDN",
  manifestUrl: `https://ota.example/${"a".repeat(32)}/manifest.json`,
  revokedAt: null,
  latestRelease: { sequence: 24, releasedAt: "2026-11-24T09:30:00.000Z", status: "success" },
  unreleasedChanges: ["languageMapping"],
  retiredLocations: [],
};

/** One of each status, with a long name. */
export const distributionsFixture: Distribution[] = [
  liveDistribution,
  {
    ...liveDistribution,
    id: "dist_2",
    name: "Northwind mobile app, checkout and onboarding for returning customers",
    format: "android_xml",
    branchName: "feature/checkout-redesign-for-the-spring-campaign",
    destinationId: "dest_1",
    destinationName: "Northwind production bucket",
    latestRelease: null,
    manifestUrl: null,
    unreleasedChanges: [],
  },
  {
    ...liveDistribution,
    id: "dist_3",
    name: "iOS",
    format: "ios_strings",
    latestRelease: { ...liveDistribution.latestRelease!, status: "failed" },
    unreleasedChanges: [],
  },
  {
    ...liveDistribution,
    id: "dist_4",
    name: "Old website",
    manifestUrl: null,
    revokedAt: "2026-12-02T10:00:00.000Z",
  },
];
