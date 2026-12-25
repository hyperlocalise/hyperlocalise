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
import type { HlEntriesPayload } from "@/lib/projects/files/hl-entries";
import {
  inferSupportedTranslationFileFormat,
  isBinaryTranslationFileFormat,
  isPdfTranslationFileFormat,
} from "@/lib/translation/file-formats";

const REPLACEMENT_CHARACTER = "\uFFFD";
const PO_FILENAME = /\.pot?$/i;

/** Shown to the person who uploaded the file. Excel's plain CSV type is the usual cause. */
export const NOT_UTF8_REASON =
  "the file is not saved as UTF-8. Save it as UTF-8 (in Excel, as “CSV UTF-8”) and upload it again";

/** The UTF-16 encoding a byte order mark names, or null. */
function utf16Encoding(content: Uint8Array): "utf-16le" | "utf-16be" | null {
  if (content[0] === 0xff && content[1] === 0xfe) {
    return "utf-16le";
  }
  return content[0] === 0xfe && content[1] === 0xff ? "utf-16be" : null;
}

function isUtf8(content: Uint8Array): boolean {
  try {
    new TextDecoder("utf-8", { fatal: true }).decode(content);
    return true;
  } catch {
    return false;
  }
}

/**
 * The encoding the parser reads a text file in, as `text_encoding.go` and `properties_parser.go`
 * do: UTF-8, UTF-16 for Apple's .strings, and ISO-8859-1 for Java's .properties. Null when the
 * parser cannot read the file's letters.
 */
function textFileEncoding(filename: string, content: Uint8Array): string | null {
  const format = inferSupportedTranslationFileFormat(filename);
  if (isUtf8(content)) {
    return "utf-8";
  }
  if (format === "strings") {
    return utf16Encoding(content);
  }
  return format === "properties" ? "iso-8859-1" : null;
}

/** Whether a file should be text in UTF-8, and is not. */
export function isUnreadableTextFile(filename: string, content: Uint8Array): boolean {
  const format = inferSupportedTranslationFileFormat(filename);
  if (
    !format ||
    format === "lottie" ||
    // A memoQ .mqxlz file is a zip.
    /\.mqxlz$/i.test(filename) ||
    isBinaryTranslationFileFormat(format) ||
    isPdfTranslationFileFormat(format)
  ) {
    return false;
  }
  return textFileEncoding(filename, content) === null;
}

/** A text file's content to show, without its byte order mark. */
export function decodeTextFile(filename: string, content: Uint8Array): string {
  const encoding = textFileEncoding(filename, content) ?? utf16Encoding(content) ?? "utf-8";
  return new TextDecoder(encoding).decode(content);
}

/** Whether the parser lost letters: it puts U+FFFD in place of bytes it cannot read. */
export function hasLostCharacters(entries: HlEntriesPayload): boolean {
  return JSON.stringify(entries).includes(REPLACEMENT_CHARACTER);
}

/**
 * A gettext file without its UTF-8 byte order mark. CLI releases up to 1.20.0 skip the first
 * message of a file that has the mark and no header.
 */
export function withoutGettextByteOrderMark(filename: string, content: Buffer): Buffer {
  const hasMark = content[0] === 0xef && content[1] === 0xbb && content[2] === 0xbf;
  return PO_FILENAME.test(filename) && hasMark ? content.subarray(3) : content;
}
