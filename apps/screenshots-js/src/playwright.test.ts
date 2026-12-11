import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { describe, expect, it } from "vite-plus/test";

import type { CollectArgs } from "./collect";
import type { CollectedKeys } from "./markers";
import { hyperlocaliseScreenshot, screenshotFileStem, type PageLike } from "./playwright";
import { hyperlocaliseTestRunner } from "./storybook";

function fakePage(collected: CollectedKeys) {
  const calls: {
    args?: CollectArgs;
    screenshot?: unknown;
    selector?: string;
    order: string[];
  } = { order: [] };
  const page: PageLike = {
    async evaluate<R, A>(_fn: (arg: A) => R | Promise<R>, arg: A): Promise<R> {
      calls.args = arg as unknown as CollectArgs;
      calls.order.push("measure");
      return collected as unknown as R;
    },
    async screenshot(options) {
      calls.screenshot = options;
      calls.order.push("screenshot");
    },
    locator(selector) {
      calls.selector = selector;
      return {
        async screenshot(options) {
          calls.screenshot = options;
          calls.order.push("screenshot");
        },
      };
    },
  };
  return { page, calls };
}

describe("hyperlocaliseScreenshot", () => {
  it("writes markers beside the screenshot by key", async () => {
    const outputDir = await mkdtemp(path.join(tmpdir(), "hl-shots-"));
    const { page, calls } = fakePage({
      width: 100,
      height: 50,
      rects: [{ key: "checkout.title", left: 10, top: 5, width: 50, height: 10 }],
    });
    const result = await hyperlocaliseScreenshot(page, "checkout", {
      outputDir,
      filePath: "locales/en.json",
    });

    expect(result.imagePath).toBe(path.join(outputDir, "checkout.png"));
    expect(calls.screenshot).toEqual({
      path: result.imagePath,
      animations: "disabled",
      fullPage: false,
    });
    // Measured after the capture, once disabled animations sit at their end state.
    expect(calls.order).toEqual(["screenshot", "measure"]);
    expect(calls.args).toMatchObject({
      keyAttributes: ["data-i18n-key", "data-hl-key"],
      textTags: true,
    });
    const written = JSON.parse(await readFile(result.markersPath, "utf8"));
    expect(written).toEqual({
      name: "checkout",
      markers: [
        {
          key: "checkout.title",
          filePath: "locales/en.json",
          marker: { left: 10, top: 10, width: 50, height: 20 },
        },
      ],
    });
  });

  it("captures the story root from the Storybook test-runner hook", async () => {
    const outputDir = await mkdtemp(path.join(tmpdir(), "hl-stories-"));
    const { page, calls } = fakePage({ width: 10, height: 10, rects: [] });
    await hyperlocaliseTestRunner({ outputDir }).postVisit(page, {
      id: "checkout--pay",
      title: "Checkout",
      name: "Pay button",
    });

    expect(calls.selector).toBe("#storybook-root");
    expect(calls.args?.selector).toBe("#storybook-root");
    const written = JSON.parse(
      await readFile(path.join(outputDir, "Checkout/Pay-button.markers.json"), "utf8"),
    );
    expect(written.name).toBe("Checkout/Pay button");
  });
});

describe("screenshotFileStem", () => {
  it("keeps folders and drops unsafe characters", () => {
    expect(screenshotFileStem("Checkout/Pay button")).toBe("Checkout/Pay-button");
    expect(screenshotFileStem("../../etc/passwd")).toBe("etc/passwd");
    expect(() => screenshotFileStem("//")).toThrow();
    expect(screenshotFileStem("-.home--/a b-")).toBe("home/a-b");
  });

  it("stays fast on long runs of dashes", () => {
    const started = performance.now();
    expect(screenshotFileStem(`${"-".repeat(100_000)}x${"-".repeat(100_000)}!`)).toBe("x");
    expect(performance.now() - started).toBeLessThan(1000);
  });
});
