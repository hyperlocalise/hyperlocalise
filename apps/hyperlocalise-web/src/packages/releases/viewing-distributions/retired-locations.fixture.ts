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
import type { RetiredLocation } from "@/packages/releases/browsing-distributions/distribution";

const location: RetiredLocation = {
  id: "location_1",
  hosted: false,
  destinationName: "EU bucket",
  bucket: "acme-eu",
  publicHash: "9f2c4b7a1e5d48c6b3a0f7e2d1c94b86",
  manifestUrl: "https://eu.example.com/i18n/9f2c4b7a1e5d48c6b3a0f7e2d1c94b86/manifest.json",
  reason: "moved",
  retiredAt: "2026-12-01T10:00:00.000Z",
  cleanedAt: null,
  connectionRemoved: false,
};

/** One still served, one that a rotation left behind, one deleted, and one without a connection. */
export const retiredLocationsFixture: RetiredLocation[] = [
  location,
  { ...location, id: "location_2", reason: "rotated" },
  { ...location, id: "location_3", cleanedAt: "2026-12-03T10:00:00.000Z" },
  { ...location, id: "location_4", connectionRemoved: true },
];
