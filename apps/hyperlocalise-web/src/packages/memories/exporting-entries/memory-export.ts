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
  MemoryExportMetadataField,
  MemoryInterchangeFormat,
} from "@/lib/memory/interchange-formats";

/** Which entries an export holds, by their review status. */
export type MemoryExportReviewStatus = "approved" | "all";

/** The choices of the export dialog. */
export type MemoryExportOptions = {
  format: MemoryInterchangeFormat;
  /** The pair is kept while all locales are chosen, so going back to it brings it back. */
  allLocales: boolean;
  sourceLocale: string;
  targetLocale: string;
  reviewStatus: MemoryExportReviewStatus;
  metadata: ReadonlySet<MemoryExportMetadataField>;
};

/** How a file is written, for any export. */
export type MemoryExportFile = Pick<MemoryExportOptions, "format" | "metadata">;

// What TMX exports held before the choice existed. Project names are left for the user to add.
export const DEFAULT_EXPORT_METADATA: readonly MemoryExportMetadataField[] = [
  "keys",
  "context",
  "author",
  "dates",
];

/** What the dialog starts with. Exports hold approved entries only, unless people ask for more. */
export function initialMemoryExportOptions(localeCoverage: readonly string[]): MemoryExportOptions {
  return {
    format: "tmx",
    allLocales: true,
    sourceLocale: localeCoverage[0] ?? "en-US",
    targetLocale: localeCoverage[1] ?? "fr-FR",
    reviewStatus: "approved",
    metadata: new Set(DEFAULT_EXPORT_METADATA),
  };
}

/** The one pair of locales to export, or null for all. An XLIFF 2.0 file names one pair. */
export function exportedLocalePair({
  format,
  allLocales,
  sourceLocale,
  targetLocale,
}: MemoryExportOptions) {
  return format === "xliff" || !allLocales ? { sourceLocale, targetLocale } : null;
}
