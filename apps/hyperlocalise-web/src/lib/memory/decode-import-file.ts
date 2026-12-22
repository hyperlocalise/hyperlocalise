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
import type { MemoryInterchangeFormat } from "./interchange-formats";

function looksLikeUtf16Le(bytes: Uint8Array) {
  return (
    bytes.length >= 10 &&
    bytes[0] === 0x3c &&
    bytes[1] === 0x00 &&
    bytes[2] === 0x3f &&
    bytes[3] === 0x00
  );
}

function looksLikeUtf16Be(bytes: Uint8Array) {
  return (
    bytes.length >= 10 &&
    bytes[0] === 0x00 &&
    bytes[1] === 0x3c &&
    bytes[2] === 0x00 &&
    bytes[3] === 0x3f
  );
}

export function decodeMemoryImportBytes(bytes: Uint8Array) {
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    return new TextDecoder("utf-16le").decode(bytes);
  }
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    return new TextDecoder("utf-16be").decode(bytes);
  }
  if (looksLikeUtf16Le(bytes)) {
    return new TextDecoder("utf-16le").decode(bytes);
  }
  if (looksLikeUtf16Be(bytes)) {
    return new TextDecoder("utf-16be").decode(bytes);
  }
  return new TextDecoder("utf-8").decode(bytes);
}

export function memoryImportFormatFromFilename(filename: string): MemoryInterchangeFormat | null {
  const trimmed = filename.trim().toLowerCase();
  if (trimmed.endsWith(".tmx")) {
    return "tmx";
  }
  if (trimmed.endsWith(".csv")) {
    return "csv";
  }
  if (trimmed.endsWith(".xlsx")) {
    return "xlsx";
  }
  if (trimmed.endsWith(".xliff") || trimmed.endsWith(".xlf")) {
    return "xliff";
  }
  return null;
}

export function suggestedMemoryNameFromFilename(filename: string): string {
  const base = filename.trim().split(/[/\\]/).pop() ?? "";
  const withoutExtension = base.replace(/\.(tmx|csv|xlsx|xliff|xlf)$/i, "").trim();
  return withoutExtension.slice(0, 200);
}

/**
 * Normalizes raw import file bytes to UTF-8 for the async upload path. The
 * memory-interchange Lambda parses stored bytes as UTF-8, so UTF-16 text
 * files (BOM or heuristic detection, same as `decodeMemoryImportBytes`) are
 * re-encoded here, preserving the decoding the old inline import flow applied
 * before sending file text. A leading BOM is stripped so CSV headers and the
 * XML prolog parse cleanly. XLSX is a binary format, so its bytes stay as they are.
 */
export function normalizeMemoryImportUploadBytes(
  bytes: Uint8Array,
  format: MemoryInterchangeFormat,
) {
  if (format === "xlsx") {
    return bytes;
  }
  return new TextEncoder().encode(decodeMemoryImportBytes(bytes).replace(/^\uFEFF/, ""));
}
