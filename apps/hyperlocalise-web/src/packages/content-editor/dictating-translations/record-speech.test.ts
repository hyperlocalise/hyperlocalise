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
import { describe, expect, it } from "vite-plus/test";

import { encodeWav, hasSpeech } from "./record-speech";

describe("encodeWav", () => {
  it("writes 16-bit mono WAV at 16 kHz", async () => {
    const view = new DataView(await encodeWav(new Float32Array([0, 0.5, -1, 2])).arrayBuffer());
    const text = (start: number, end: number) =>
      new TextDecoder().decode(new Uint8Array(view.buffer).slice(start, end));

    expect(view.byteLength).toBe(52);
    expect(text(0, 4)).toBe("RIFF");
    expect(view.getUint32(4, true)).toBe(44);
    expect(text(8, 16)).toBe("WAVEfmt ");
    expect(view.getUint16(20, true)).toBe(1);
    expect(view.getUint16(22, true)).toBe(1);
    expect(view.getUint32(24, true)).toBe(16_000);
    expect(view.getUint32(28, true)).toBe(32_000);
    expect(view.getUint16(34, true)).toBe(16);
    expect(text(36, 40)).toBe("data");
    expect(view.getUint32(40, true)).toBe(8);
    expect([44, 46, 48, 50].map((offset) => view.getInt16(offset, true))).toEqual([
      0, 16_383, -32_767, 32_767,
    ]);
  });
});

describe("hasSpeech", () => {
  it("needs sound that is long and loud enough", () => {
    expect(hasSpeech(new Float32Array(16_000).fill(0.2))).toBe(true);
    expect(hasSpeech(new Float32Array(16_000).fill(0.001))).toBe(false);
    expect(hasSpeech(new Float32Array(1_000).fill(0.2))).toBe(false);
  });
});
