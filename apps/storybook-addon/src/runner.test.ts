import { describe, expect, it } from "vite-plus/test";

import { resolveStorySettings } from "./parameters";
import {
  HyperlocaliseStoryError,
  storyCanvasUrl,
  waitForStorySettings,
  waitForStoryState,
  type PageLike,
} from "./runner";
import { STATE_GLOBAL, type HyperlocaliseStoryState } from "./state";

let disposed = 0;

/** Runs the page function against a fake `window` until it returns a value. */
function fakePage(states: Array<HyperlocaliseStoryState | null>): PageLike {
  return {
    async waitForFunction(pageFunction, arg) {
      for (const state of states) {
        (globalThis as Record<string, unknown>).window = { [STATE_GLOBAL]: { version: 1, state } };
        const value = pageFunction(arg);
        if (value) {
          return {
            jsonValue: async () => value,
            dispose: async () => {
              disposed += 1;
            },
          };
        }
      }
      throw new Error("Timeout exceeded");
    },
  };
}

const settings = (() => {
  const result = resolveStorySettings(
    { id: "a--two", title: "A", name: "Two" },
    { viewports: [375] },
  );
  if (!result.ok) throw new Error("invalid");
  return result.settings;
})();

describe("waitForStoryState", () => {
  it("skips other stories and pending states", async () => {
    const page = fakePage([
      null,
      { status: "ready", storyId: "a--one", settings: { ...settings, storyId: "a--one" } },
      { status: "pending", storyId: "a--two" },
      { status: "ready", storyId: "a--two", settings },
    ]);
    const before = disposed;
    await expect(waitForStoryState(page, "a--two")).resolves.toEqual({
      status: "ready",
      storyId: "a--two",
      settings,
    });
    expect(disposed).toBe(before + 1);
  });

  it("rejects when the story never settles", async () => {
    await expect(
      waitForStoryState(fakePage([{ status: "pending", storyId: "a--two" }]), "a--two"),
    ).rejects.toThrow("Timeout");
  });
});

describe("waitForStorySettings", () => {
  it("returns the settings of a ready story", async () => {
    await expect(
      waitForStorySettings(fakePage([{ status: "ready", storyId: "a--two", settings }]), "a--two"),
    ).resolves.toBe(settings);
  });

  it("throws HyperlocaliseStoryError for invalid configuration and render failures", async () => {
    const invalid = waitForStorySettings(
      fakePage([
        {
          status: "invalid",
          storyId: "a--two",
          problems: [
            { code: "invalid_type", path: "hyperlocalise.viewports", message: "must be an array" },
          ],
        },
      ]),
      "a--two",
    );
    await expect(invalid).rejects.toBeInstanceOf(HyperlocaliseStoryError);
    await expect(invalid).rejects.toThrow("hyperlocalise.viewports: must be an array");

    await expect(
      waitForStorySettings(
        fakePage([{ status: "failed", storyId: "a--two", error: { message: "Boom" } }]),
        "a--two",
      ),
    ).rejects.toThrow("Story a--two failed to render: Boom");
  });
});

describe("storyCanvasUrl", () => {
  it("builds the isolated canvas URL with sorted globals", () => {
    expect(storyCanvasUrl("http://localhost:6006", "a--two", { theme: "dark", locale: "fr" })).toBe(
      "http://localhost:6006/iframe.html?id=a--two&viewMode=story&globals=locale%3Afr%3Btheme%3Adark",
    );
  });

  it("keeps a base path", () => {
    expect(storyCanvasUrl("https://example.com/storybook/", "a--two")).toBe(
      "https://example.com/storybook/iframe.html?id=a--two&viewMode=story",
    );
  });
});
