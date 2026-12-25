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

import type { ContentEditorVisualContextAsset } from "@/packages/strings/describing-strings/visual-context";

import {
  groupHtmlPreviewScreens,
  htmlPreviewActiveNodeIds,
  htmlPreviewCaptureLabel,
  resolveHtmlPreviewChoice,
} from "./html-preview-captures";

function asset(
  overrides: Partial<ContentEditorVisualContextAsset> = {},
): ContentEditorVisualContextAsset {
  return {
    captureId: "c-1",
    revisionId: "r-1",
    revision: 1,
    mediaType: "html",
    source: "storybook",
    screenId: "button--primary",
    title: "Button / Primary",
    locale: "en",
    viewport: { width: 1280, height: 720 },
    variant: "default",
    imageUrl: null,
    fallbackImageUrl: null,
    durationMs: null,
    occurrences: [{ kind: "html_node", nodeId: "n1" }],
    ...overrides,
  };
}

describe("groupHtmlPreviewScreens", () => {
  it("groups HTML captures by screen, narrowest viewport first", () => {
    const screens = groupHtmlPreviewScreens([
      asset({ captureId: "desktop" }),
      asset({ captureId: "card", screenId: "card--default", title: null }),
      asset({ captureId: "mobile", viewport: { width: 375, height: 667 } }),
      asset({ captureId: "image", mediaType: "image" }),
      asset({ captureId: "unbound", screenId: "other", occurrences: [] }),
    ]);

    expect(
      screens.map((screen) => [screen.title, screen.captures.map((c) => c.captureId)]),
    ).toEqual([
      ["Button / Primary", ["mobile", "desktop"]],
      ["card--default", ["card"]],
    ]);
  });

  it("keeps a branch's capture over the default branch's with the same identity", () => {
    const screens = groupHtmlPreviewScreens([
      asset({ captureId: "branch" }),
      asset({ captureId: "main" }),
    ]);
    expect(screens[0]?.captures.map((capture) => capture.captureId)).toEqual(["branch"]);
  });
});

describe("resolveHtmlPreviewChoice", () => {
  const screens = groupHtmlPreviewScreens([
    asset({ captureId: "a-mobile", viewport: { width: 375, height: 667 } }),
    asset({ captureId: "a-desktop" }),
    asset({ captureId: "b-desktop", screenId: "card", title: "Card" }),
  ]);

  it("keeps the viewport when switching to a screen that has it", () => {
    const resolved = resolveHtmlPreviewChoice(
      screens,
      { screenKey: screens[1]!.key, captureId: "" },
      "1280×720",
    );
    expect(resolved?.capture.captureId).toBe("b-desktop");
  });

  it("falls back to the first screen and capture when a choice is gone", () => {
    expect(
      resolveHtmlPreviewChoice(screens, { screenKey: "gone", captureId: "gone" })?.capture
        .captureId,
    ).toBe("a-mobile");
    expect(resolveHtmlPreviewChoice([], null)).toBeNull();
  });
});

describe("htmlPreviewCaptureLabel", () => {
  it("adds the variant or locale only when the screen has several", () => {
    const [screen] = groupHtmlPreviewScreens([
      asset({ captureId: "a" }),
      asset({ captureId: "b", variant: "dark" }),
    ]);
    expect(screen!.captures.map((capture) => htmlPreviewCaptureLabel(screen!, capture))).toEqual([
      "1280×720 · default",
      "1280×720 · dark",
    ]);
  });
});

describe("htmlPreviewActiveNodeIds", () => {
  it("lists the bundle nodes that show the string", () => {
    expect([
      ...htmlPreviewActiveNodeIds(
        asset({
          occurrences: [
            { kind: "html_node", nodeId: "n1" },
            { kind: "html_node", nodeId: "n3" },
            { kind: "image_region" },
          ],
        }),
      ),
    ]).toEqual(["n1", "n3"]);
  });
});
