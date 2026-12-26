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
import { inferSupportedTranslationFileFormat } from "@/lib/translation/file-formats";

const JSON_COMPATIBLE_EXPORT_FORMATS = new Set(["json", "jsonc", "arb"]);

/** JSON, JSONC and ARB: catalogs a repository delivery merges into the language file. */
export function isContentSyncJsonCompatiblePath(path: string): boolean {
  const format = inferSupportedTranslationFileFormat(path);
  return format !== null && JSON_COMPATIBLE_EXPORT_FORMATS.has(format);
}

export function serializeContentSyncJsonExport(entries: Record<string, string>): Buffer {
  return Buffer.from(`${JSON.stringify(entries, null, 2)}\n`, "utf8");
}
