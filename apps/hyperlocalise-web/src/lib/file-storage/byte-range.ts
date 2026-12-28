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
/** The first and last byte of a part of a file, both included. */
export type ByteRange = { start: number; end: number };

/**
 * The part that a `Range` header asks for. Null means the whole file: there is no header, or it
 * asks for something we don't support, such as several parts. "unsatisfiable" is past the end.
 */
export function parseByteRange(
  header: string | undefined,
  size: number,
): ByteRange | "unsatisfiable" | null {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header?.trim() ?? "");
  if (!match || (!match[1] && !match[2])) return null;
  const last = size - 1;
  if (!match[1]) {
    // Such as bytes=-500: the last 500 bytes.
    const length = Number(match[2]);
    return length > 0 && size > 0
      ? { start: Math.max(0, size - length), end: last }
      : "unsatisfiable";
  }
  const start = Number(match[1]);
  const end = match[2] ? Math.min(Number(match[2]), last) : last;
  if (match[2] && Number(match[2]) < start) return null;
  return start > last ? "unsatisfiable" : { start, end };
}

/** Only the bytes of the range. Stops reading the file after the last one. */
export function sliceStream(
  body: ReadableStream<Uint8Array>,
  { start, end }: ByteRange,
): ReadableStream<Uint8Array> {
  const reader = body.getReader();
  let position = 0;
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      while (position <= end) {
        const { done, value } = await reader.read();
        if (done) break;
        const part = value.subarray(Math.max(0, start - position), end + 1 - position);
        position += value.byteLength;
        if (part.byteLength > 0) {
          controller.enqueue(part);
          if (position <= end) return;
        }
      }
      controller.close();
      await reader.cancel();
    },
    cancel: (reason) => reader.cancel(reason),
  });
}
