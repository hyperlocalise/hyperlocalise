import { describe, expect, it } from "vite-plus/test";

import { MAX_MARKERS, toMarkers } from "./markers";

describe("toMarkers", () => {
  it("converts pixels to percent, clips, and keeps the first box per key", () => {
    const markers = toMarkers({
      width: 200,
      height: 100,
      rects: [
        { key: "checkout.pay", left: 20, top: 10, width: 40, height: 20 },
        { key: "checkout.pay", left: 0, top: 0, width: 10, height: 10 },
        { key: "footer", filePath: "en.json", left: 180, top: 90, width: 40, height: 20 },
        { key: "offscreen", left: 300, top: 10, width: 10, height: 10 },
        { key: " ", left: 0, top: 0, width: 10, height: 10 },
      ],
    });
    expect(markers).toEqual([
      { key: "checkout.pay", marker: { left: 10, top: 10, width: 20, height: 20 } },
      { key: "footer", filePath: "en.json", marker: { left: 90, top: 90, width: 10, height: 10 } },
    ]);
  });

  it("returns nothing for an empty capture and refuses more markers than the API holds", () => {
    expect(
      toMarkers({
        width: 0,
        height: 100,
        rects: [{ key: "a", left: 0, top: 0, width: 1, height: 1 }],
      }),
    ).toEqual([]);
    const rects = Array.from({ length: MAX_MARKERS + 1 }, (_, i) => ({
      key: `k${i}`,
      left: 0,
      top: 0,
      width: 1,
      height: 1,
    }));
    expect(() => toMarkers({ width: 10, height: 10, rects })).toThrow(/at most 1000 markers/);
  });
});
