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

import type { GoSvcClient } from "@/lib/go-svc/go-svc-client";
import { err, ok } from "@/lib/primitives/result/results";

import {
  limitVideoFrames,
  type readVideoFrames,
  SCAN_MAX_FRAMES,
  startVideoScan,
  videoPictureChanged,
  videoSampleTimes,
  type VideoScanFrame,
} from "./video-scan-frames";

afterEach(() => vi.unstubAllGlobals());

describe("videoSampleTimes", () => {
  it("looks twice a second and never at or past the end", () => {
    expect(videoSampleTimes(1700)).toEqual([0, 500, 1000, 1500]);
    expect(videoSampleTimes(1500)).toEqual([0, 500, 1000]);
    expect(videoSampleTimes(1)).toEqual([0]);
  });

  it("looks less often at a long recording", () => {
    const times = videoSampleTimes(3_600_001);
    expect(times.length).toBeLessThanOrEqual(240);
    expect(times.at(-1)).toBeLessThan(3_600_001);
    expect(times.every(Number.isInteger)).toBe(true);
  });
});

describe("videoPictureChanged", () => {
  const picture = (changes: Record<number, number> = {}) =>
    Object.assign(new Uint8ClampedArray(50_000).fill(200), changes);

  it("ignores compression noise and single pixels", () => {
    expect(videoPictureChanged(picture(), new Uint8ClampedArray(50_000).fill(190))).toBe(false);
    expect(videoPictureChanged(picture(), picture({ 1: 0, 2: 0 }))).toBe(false);
  });

  it("notices a small word", () => {
    const word = Object.fromEntries(Array.from({ length: 11 }, (_, index) => [index, 40]));
    expect(videoPictureChanged(picture(), picture(word))).toBe(true);
  });
});

describe("limitVideoFrames", () => {
  const frame = (startMs: number, endMs: number) => ({ startMs, endMs });

  it("keeps the frame shown longest among its neighbours, in order", () => {
    const frames = [frame(0, 1), frame(1, 5), frame(5, 9), frame(9, 10), frame(10, 11)];
    expect(limitVideoFrames(frames, 2)).toEqual([frame(1, 5), frame(5, 9)]);
    expect(limitVideoFrames(frames, 5)).toBe(frames);
  });

  it("spreads the limit over the recording", () => {
    const frames = Array.from({ length: 240 }, (_, index) => frame(index, index + 1));
    const kept = limitVideoFrames(frames, SCAN_MAX_FRAMES);
    expect(kept).toHaveLength(SCAN_MAX_FRAMES);
    expect(kept.at(-1)!.startMs).toBeGreaterThanOrEqual(236);
  });
});

describe("startVideoScan", () => {
  function setup() {
    const cat = {
      visualContextVideo: vi.fn(async () => ({
        video: { videoUrl: "https://storage.test/tour.mp4", durationMs: 3000 },
      })),
      createVisualContextVideoScan: vi.fn(async (..._args: unknown[]) => ({
        scan: { id: "scan-1", status: "upload_pending" },
        upload: { url: "https://storage.test/put", method: "PUT", headers: {} },
      })),
      startVisualContextVideoScan: vi.fn(async (..._args: unknown[]) => ({
        scan: { id: "scan-1", status: "queued" },
      })),
    };
    const put = vi.fn(async (_url: string, _init: RequestInit) => new Response(null));
    vi.stubGlobal("fetch", put);
    const start = (readFrames: Parameters<typeof startVideoScan>[0]["readFrames"]) =>
      startVideoScan({
        client: { cat } as unknown as GoSvcClient,
        organizationSlug: "acme",
        projectId: "p1",
        revisionId: "revision-1",
        readFrames,
      });
    return { cat, put, start };
  }

  it("uploads the frames as one file in the order it announces them", async () => {
    const { cat, put, start } = setup();
    const frames: VideoScanFrame[] = [
      { startMs: 0, endMs: 1000, image: new Blob(["one"]) },
      { startMs: 1000, endMs: 3000, image: new Blob(["three"]) },
    ];
    const readFrames = vi.fn<typeof readVideoFrames>(async () => ok(frames));
    expect(await start(readFrames)).toMatchObject({ ok: true, value: { status: "queued" } });
    expect(readFrames).toHaveBeenCalledWith(
      expect.objectContaining({ videoUrl: "https://storage.test/tour.mp4", durationMs: 3000 }),
    );
    expect(cat.createVisualContextVideoScan.mock.calls[0]?.[3]).toEqual({
      frames: [
        { startMs: 0, endMs: 1000, byteSize: 3 },
        { startMs: 1000, endMs: 3000, byteSize: 5 },
      ],
    });
    expect(await (put.mock.calls[0]![1].body as Blob).text()).toBe("onethree");
    expect(cat.startVisualContextVideoScan.mock.calls[0]?.[3]).toBe("scan-1");
  });

  it("starts no search when the browser cannot read the recording", async () => {
    const { cat, start } = setup();
    expect(await start(async () => err({ code: "video_unreadable" }))).toMatchObject({ ok: false });
    expect(cat.createVisualContextVideoScan).not.toHaveBeenCalled();
  });
});
