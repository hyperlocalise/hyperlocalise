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
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import {
  MAX_SOUND_FILE_BYTES,
  peaksOfChannels,
  readSoundPeaks,
  secondsTooLong,
  soundEnd,
} from "./sound-peaks";

const lasting = (heard: number, duration = heard) => ({
  peaks: Array.from({ length: duration * 50 }, (_, index) => (index < heard * 50 ? 0.5 : 0)),
  duration,
});

describe("peaksOfChannels", () => {
  it("takes the loudest channel, and makes the loudest point 1", () => {
    const left = Float32Array.from([0.1, -0.2, 0, 0]);
    const right = Float32Array.from([0, 0, 0.4, 0]);
    expect(peaksOfChannels([left, right], 100)).toEqual([0.5, 1].map((v) => expect.closeTo(v, 5)));
  });

  it("leaves silence and noise that nobody hears flat", () => {
    expect(peaksOfChannels([new Float32Array(4)], 100)).toEqual([0, 0]);
    expect(peaksOfChannels([Float32Array.from([0.001, 0, 0.002, 0])], 100)).toEqual([0, 0]);
    expect(peaksOfChannels([], 100)).toEqual([]);
  });
});

describe("secondsTooLong", () => {
  it("counts what is heard, not the silence at the end", () => {
    expect(soundEnd(lasting(4, 10))).toBe(4);
    expect(secondsTooLong(lasting(8, 10), lasting(9, 14))).toBe(0);
    expect(secondsTooLong(lasting(8, 10), lasting(12, 14))).toBe(2);
  });

  it("forgives less than a second", () => {
    expect(secondsTooLong(lasting(10), lasting(10.5))).toBe(0);
  });
});

describe("readSoundPeaks", () => {
  afterEach(() => vi.unstubAllGlobals());
  const { signal } = new AbortController();

  it("doesn't download a file that is too large", async () => {
    const response = new Response("sound", {
      headers: { "Content-Length": String(MAX_SOUND_FILE_BYTES + 1) },
    });
    vi.stubGlobal("fetch", async () => response);
    expect(await readSoundPeaks("/video", signal)).toBeNull();
  });

  it("gives nothing for a file that is not there", async () => {
    vi.stubGlobal("fetch", async () => new Response("gone", { status: 404 }));
    expect(await readSoundPeaks("/video", signal)).toBeNull();
  });
});
