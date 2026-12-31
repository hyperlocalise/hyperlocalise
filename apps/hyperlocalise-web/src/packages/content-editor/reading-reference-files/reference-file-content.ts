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
import { referenceFileViewer, type ReferenceFileViewer } from "./reference-file-kind";

/** Longer text makes the panel slow. The rest is in the download. */
const TEXT_LIMIT = 200_000;

/** What the panel shows of an open file. */
export type ReferenceFileContent =
  | {
      viewer: Extract<ReferenceFileViewer, { mimeType: string }>;
      /** An object URL. Whoever made it revokes it. */
      url: string;
    }
  | {
      viewer: Extract<ReferenceFileViewer, { type: "markdown" | "text" }>;
      text: string;
      /** Only the start of the text is here. */
      isCut: boolean;
    };

/** Reads text as its first bytes say. Excel saves "Unicode text" as UTF-16. */
export function decodeText(bytes: Uint8Array) {
  const encoding =
    bytes[0] === 0xff && bytes[1] === 0xfe
      ? "utf-16le"
      : bytes[0] === 0xfe && bytes[1] === 0xff
        ? "utf-16be"
        : "utf-8";
  return new TextDecoder(encoding).decode(bytes);
}

/** Turns a downloaded file into what the panel shows. */
export async function readReferenceFile(
  filename: string,
  blob: Blob,
): Promise<ReferenceFileContent> {
  const viewer = referenceFileViewer(filename);
  if (!viewer) throw new Error(`No viewer for ${filename}`);
  if ("mimeType" in viewer) {
    return { viewer, url: URL.createObjectURL(blob.slice(0, blob.size, viewer.mimeType)) };
  }
  const text = decodeText(new Uint8Array(await blob.arrayBuffer()));
  return { viewer, text: text.slice(0, TEXT_LIMIT), isCut: text.length > TEXT_LIMIT };
}

export function releaseReferenceFile(content: ReferenceFileContent) {
  if ("url" in content) URL.revokeObjectURL(content.url);
}
