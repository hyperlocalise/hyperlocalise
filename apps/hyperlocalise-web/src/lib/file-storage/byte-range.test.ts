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
import { describe, expect, it, vi } from "vite-plus/test";
import { parseByteRange, sliceStream } from "./byte-range";

describe("parseByteRange", () => {
  it("reads one part of a file", () => {
    expect(parseByteRange("bytes=0-", 10)).toEqual({ start: 0, end: 9 });
    expect(parseByteRange("bytes=2-4", 10)).toEqual({ start: 2, end: 4 });
    expect(parseByteRange("bytes=2-400", 10)).toEqual({ start: 2, end: 9 });
    expect(parseByteRange("bytes=-3", 10)).toEqual({ start: 7, end: 9 });
  });
  it("gives the whole file for what it doesn't support", () => {
    for (const header of [undefined, "", "bytes=-", "bytes=4-2", "bytes=0-1,4-5", "items=0-1"]) {
      expect(parseByteRange(header, 10)).toBeNull();
    }
  });
  it("refuses what is past the end", () => {
    expect(parseByteRange("bytes=10-", 10)).toBe("unsatisfiable");
    expect(parseByteRange("bytes=-0", 10)).toBe("unsatisfiable");
  });
});

describe("sliceStream", () => {
  function file(cancel = vi.fn()) {
    const chunks = ["abc", "def", "ghi", "jkl"];
    return new ReadableStream<Uint8Array>(
      {
        pull(controller) {
          const chunk = chunks.shift();
          if (chunk) controller.enqueue(new TextEncoder().encode(chunk));
          else controller.close();
        },
        cancel,
      },
      { highWaterMark: 0 },
    );
  }
  it("keeps only the bytes of the range", async () => {
    const read = (start: number, end: number) =>
      new Response(sliceStream(file(), { start, end })).text();
    expect(await read(0, 11)).toBe("abcdefghijkl");
    expect(await read(1, 1)).toBe("b");
    expect(await read(2, 6)).toBe("cdefg");
    expect(await read(9, 11)).toBe("jkl");
  });
  it("stops reading the file after the last byte", async () => {
    const cancel = vi.fn();
    await new Response(sliceStream(file(cancel), { start: 1, end: 4 })).text();
    expect(cancel).toHaveBeenCalled();
  });
});
