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
import type { OtaDelivery } from "@/lib/ota/delivery";

import type { OtaDistributionView } from "./releases-overview-model";

export const deliveryDistribution = {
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
} as unknown as OtaDistributionView;

function locale(code: string, overrides: Partial<OtaDelivery["locales"][number]> = {}) {
  return {
    locale: code,
    displayName: null,
    isEnabled: true,
    isInLiveRelease: true,
    isInNextRelease: true,
    publishedStrings: 1284,
    ...overrides,
  };
}

/** Japanese is off and mapped, es-419 is live, and fr-CA waits for the next release. */
export const deliveryFixture: OtaDelivery = {
  live: {
    sequence: 24,
    languages: ["en-US", "fr-FR", "es-ES"],
    languageMapping: { "es-419": "es-ES", es_419: "es-ES", ain: "ja-JP", ja_JP: "ja-JP" },
  },
  next: {
    languages: ["en-US", "fr-FR", "es-ES"],
    languageMapping: {
      "es-419": "es-ES",
      es_419: "es-ES",
      ain: "ja-JP",
      ja_JP: "ja-JP",
      wo: "fr-FR",
    },
  },
  locales: [
    locale("en-US"),
    locale("fr-FR", { displayName: "Français" }),
    locale("es-ES"),
    locale("ja-JP", { isEnabled: false }),
  ],
  mappings: [
    {
      alias: "es-419",
      target: "es-ES",
      status: "live",
      isTargetEnabled: true,
      overridesExportCode: null,
    },
    {
      alias: "ain",
      target: "ja-JP",
      status: "live",
      isTargetEnabled: false,
      overridesExportCode: null,
    },
    {
      alias: "wo",
      target: "fr-FR",
      status: "pending",
      isTargetEnabled: true,
      overridesExportCode: null,
    },
  ],
  removedMappings: [],
  exportCodes: [{ code: "ja_JP", locale: "ja-JP" }],
};
