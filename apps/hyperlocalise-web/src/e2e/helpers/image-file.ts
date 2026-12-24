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
 *
 * PNG images whose text the AI mock can read and translate. The text is in a chunk of the file, not
 * in its pixels: docker/ai-mock-e2e/server.mjs reads and writes the same chunk.
 */
import { crc32, deflateSync } from "node:zlib";

import { ONE_PIXEL_PNG } from "./editor-actions";

const SIGNATURE_LENGTH = 8;
/** An iTXt chunk's keyword, then no compression, language or translated keyword. */
const TEXT_HEADER = Buffer.from("MockText\0\0\0\0\0", "latin1");

type Picture = { width: number; height: number; color: readonly [number, number, number] };

/** One chunk of a PNG: its length, type, data and checksum. */
function pngChunk(type: string, data: Uint8Array) {
  const body = Buffer.concat([Buffer.from(type, "latin1"), data]);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const checksum = Buffer.alloc(4);
  checksum.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, checksum]);
}

/** The pixels of a PNG of one color, without its end chunk. */
function pngPixels({ width, height, color }: Picture) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  // 8 bits for each of red, green and blue.
  header.set([8, 2], 8);
  // A row starts with its filter: none.
  const row = Buffer.concat([
    Buffer.from([0]),
    ...Array.from({ length: width }, () => Buffer.from(color)),
  ]);
  const rows = Buffer.concat(Array.from({ length: height }, () => row));
  return Buffer.concat([
    ONE_PIXEL_PNG.subarray(0, SIGNATURE_LENGTH),
    pngChunk("IHDR", header),
    pngChunk("IDAT", deflateSync(rows)),
  ]);
}

/**
 * A PNG with this text. Each line is a text of its own. One pixel, or a picture of one color for a
 * test that draws on it.
 */
export function pngWithText(text: string, picture?: Picture): Uint8Array<ArrayBuffer> {
  return new Uint8Array(
    Buffer.concat([
      // The last 12 bytes of a PNG are always its end chunk.
      picture ? pngPixels(picture) : ONE_PIXEL_PNG.subarray(0, -12),
      pngChunk("iTXt", Buffer.concat([TEXT_HEADER, Buffer.from(text)])),
      ONE_PIXEL_PNG.subarray(-12),
    ]),
  );
}

/** The text in a PNG from `pngWithText` or the AI mock, or undefined. */
export function textInPng(image: Buffer) {
  for (let start = SIGNATURE_LENGTH; start + 12 <= image.length;) {
    const dataEnd = start + 8 + image.readUInt32BE(start);
    const data = image.subarray(start + 8, dataEnd);
    if (
      image.toString("latin1", start + 4, start + 8) === "iTXt" &&
      data.subarray(0, TEXT_HEADER.length).equals(TEXT_HEADER)
    ) {
      return data.toString("utf8", TEXT_HEADER.length);
    }
    start = dataEnd + 4;
  }
  return undefined;
}
