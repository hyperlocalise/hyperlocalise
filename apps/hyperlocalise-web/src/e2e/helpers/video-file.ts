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
 * MP4 videos that hold a text. The text is in a box at the end of the file that players skip, not in
 * the picture: docker/ai-mock-e2e/server.mjs reads and writes the same box.
 */

/** The length of the video that `mp4WithText` makes. */
export const VIDEO_SECONDS = 5;

/** Five seconds of one color, 160 by 90. VP9, which every build of Chromium plays. */
const BLUE_MP4 = Buffer.from(
  [
    "AAAAHGZ0eXBpc29tAAACAGlzb21pc28ybXA0MQAAAxZtb292AAAAbG12aGQAAAAAAAAAAAAAAAAAAAPoAAATiAABAA",
    "ABAAAAAAAAAAAAAAAAAQAAAAAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
    "AAAAAAAAAAACAAACZXRyYWsAAABcdGtoZAAAAAMAAAAAAAAAAAAAAAEAAAAAAAATiAAAAAAAAAAAAAAAAAAAAAAAAQ",
    "AAAAAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAEAAAAAAoAAAAFoAAAAAACRlZHRzAAAAHGVsc3QAAAAAAAAAAQAA",
    "E4gAAAAAAAEAAAAAAd1tZGlhAAAAIG1kaGQAAAAAAAAAAAAAAAAAAEAAAAFAAFXEAAAAAAAtaGRscgAAAAAAAAAAdm",
    "lkZQAAAAAAAAAAAAAAAFZpZGVvSGFuZGxlcgAAAAGIbWluZgAAABR2bWhkAAAAAQAAAAAAAAAAAAAAJGRpbmYAAAAc",
    "ZHJlZgAAAAAAAAABAAAADHVybCAAAAABAAABSHN0YmwAAACoc3RzZAAAAAAAAAABAAAAmHZwMDkAAAAAAAAAAQAAAA",
    "AAAAAAAAAAAAAAAAAAoABaAEgAAABIAAAAAAAAAAEPTGF2YyBsaWJ2cHgtdnA5AAAAAAAAAAAAAAAAAAAAAAAY//8A",
    "AAAUdnBjQwEAAAAACoICAgIAAAAAAApmaWVsAQAAAAAQcGFzcAAAAAEAAAABAAAAFGJ0cnQAAAAAAAABNgAAATYAAA",
    "AYc3R0cwAAAAAAAAABAAAACgAAIAAAAAAUc3RzcwAAAAAAAAABAAAAAQAAABxzdHNjAAAAAAAAAAEAAAABAAAACgAA",
    "AAEAAAA8c3RzegAAAAAAAAAAAAAACgAAACkAAAARAAAAEQAAABEAAAARAAAAEQAAABEAAAARAAAAEQAAABEAAAAUc3",
    "RjbwAAAAAAAAABAAADQgAAAD11ZHRhAAAANW1ldGEAAAAAAAAAIWhkbHIAAAAAAAAAAG1kaXJhcHBsAAAAAAAAAAAA",
    "AAAACGlsc3QAAAAIZnJlZQAAAMptZGF0gkmDQgAJ8AWWADgkHBlOAAAwYAAAE7/1rQACP//54D///iMQ/JPb0ACGAE",
    "CSHABeAAADIAAAWfmG4IYAQJIcAF0AAAMgAABZ+YbghgBAkhwAXgAAAyAAAFn5huCGAECSHABbwAADIAAAWfmG4IYA",
    "QJIcAF4AAAMgAABZ+YbghgBAkhwAXQAAAyAAAFn5huCGAECSHABeAAADIAAAWfmG4IYAQJIcAFmAAAMgAABZ+Ybghg",
    "BAkhwAXgAAAyAAAFn5huA=",
  ].join(""),
  "base64",
);

/** A box starts with its length and its type. `free` is the type that players skip. */
const TEXT_HEADER = Buffer.from("freeMockText\0", "latin1");

/** A video with this text. With `seconds`, its header claims this length instead of its own. */
export function mp4WithText(text: string, seconds = VIDEO_SECONDS): Uint8Array<ArrayBuffer> {
  const video = Buffer.from(BLUE_MP4);
  // The movie header: its type, version, two dates and the units of a second, then the length.
  const header = video.indexOf("mvhd");
  video.writeUInt32BE(seconds * video.readUInt32BE(header + 16), header + 20);
  const body = Buffer.concat([TEXT_HEADER, Buffer.from(text)]);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(body.length + length.length);
  return new Uint8Array(Buffer.concat([video, length, body]));
}

/** The text in a video from `mp4WithText` or the AI mock, or undefined. */
export function textInMp4(video: Buffer) {
  const header = video.lastIndexOf(TEXT_HEADER);
  return header === -1 ? undefined : video.toString("utf8", header + TEXT_HEADER.length);
}
