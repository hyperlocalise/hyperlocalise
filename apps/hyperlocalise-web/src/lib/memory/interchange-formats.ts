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

/** File formats a translation memory can be imported from and exported to. */
export const MEMORY_INTERCHANGE_FORMATS = ["tmx", "xliff", "xlsx", "csv"] as const;

export type MemoryInterchangeFormat = (typeof MEMORY_INTERCHANGE_FORMATS)[number];

/** Filename extensions for each format. XLIFF files use .xlf or .xliff. */
export const MEMORY_IMPORT_EXTENSIONS = ["tmx", "xlf", "xliff", "xlsx", "csv"] as const;

/** `accept` value for a translation memory file input. */
export const MEMORY_IMPORT_ACCEPT = MEMORY_IMPORT_EXTENSIONS.map(
  (extension) => `.${extension}`,
).join(",");

/**
 * The upload limit go-svc enforces (MEMORY_INTERCHANGE_MAX_BYTES). Larger files are rejected
 * before the upload so the user gets a fast, localizable error.
 */
export const MEMORY_IMPORT_MAX_MEGABYTES = 100;
export const MEMORY_IMPORT_MAX_BYTES = MEMORY_IMPORT_MAX_MEGABYTES * 1024 * 1024;

/** Optional fields a translation memory export can include. */
export const MEMORY_EXPORT_METADATA_FIELDS = [
  "keys",
  "context",
  "project",
  "author",
  "dates",
] as const;

export type MemoryExportMetadataField = (typeof MEMORY_EXPORT_METADATA_FIELDS)[number];

/** The go-svc `metadata` export option for the chosen fields. */
export function memoryExportMetadataParam(fields: ReadonlySet<MemoryExportMetadataField>) {
  return MEMORY_EXPORT_METADATA_FIELDS.filter((field) => fields.has(field)).join(",") || "none";
}
