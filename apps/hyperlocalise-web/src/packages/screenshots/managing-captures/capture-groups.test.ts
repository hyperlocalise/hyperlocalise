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

import type { ProjectCapture } from "@/packages/screenshots/describing-screenshots/capture";

import {
  captureChoiceOf,
  defaultCaptureChoice,
  groupProjectCaptures,
  selectCapture,
} from "./capture-groups";

function capture(
  id: string,
  overrides: Partial<ProjectCapture> = {},
  unresolvedCount = 0,
): ProjectCapture {
  return {
    id,
    source: "storybook",
    sourceInstance: "sb",
    screenId: "button--primary",
    locale: "en",
    viewport: { width: 1280, height: 800 },
    variant: "default",
    title: "Button",
    branchName: null,
    inherited: false,
    createdAt: "",
    updatedAt: "",
    createdBy: null,
    latest: {
      id: `${id}-r1`,
      revision: 1,
      mediaType: "html",
      capturedAt: null,
      uploadedAt: "",
      digest: null,
      mappedKeyCount: 1,
      occurrenceCount: 1,
      nodeCount: 1,
      unresolvedCount,
      thumbnailUrl: null,
      durationMs: null,
    },
    failure: null,
    ...overrides,
  };
}

describe("groupProjectCaptures", () => {
  it("groups a story's viewports and variants", () => {
    const groups = groupProjectCaptures([
      capture("desktop"),
      capture("mobile", { viewport: { width: 375, height: 640 } }, 2),
      capture("dark", { variant: "dark" }),
      capture("card", { screenId: "card--default", title: null }),
      capture("manual", { sourceInstance: "manual" }),
    ]);
    expect(groups.map((group) => group.title)).toEqual(["Button", "card--default", "Button"]);
    const [button] = groups;
    expect(button?.captures.map((item) => item.id)).toEqual(["desktop", "mobile", "dark"]);
    expect(button?.viewports).toEqual(["375×640", "1280×800"]);
    expect(button?.variants).toEqual(["default", "dark"]);
    expect(button?.unresolvedCount).toBe(2);
    expect(defaultCaptureChoice(button!)).toEqual({
      viewport: "375×640",
      variant: "default",
      locale: "en",
    });
  });
});

describe("selectCapture", () => {
  const [group] = groupProjectCaptures([
    capture("desktop"),
    capture("mobile", { viewport: { width: 375, height: 640 } }),
    capture("dark", { variant: "dark" }),
  ]);

  it("returns the exact capture", () => {
    expect(
      selectCapture(group!, { viewport: "1280×800", variant: "dark", locale: "en" }, "variant")?.id,
    ).toBe("dark");
  });

  it("keeps the changed field when the combination was not captured", () => {
    const dark = captureChoiceOf(
      selectCapture(group!, { viewport: "1280×800", variant: "dark", locale: "en" })!,
    );
    // There is no dark mobile capture: switching to mobile shows the default mobile one.
    expect(selectCapture(group!, { ...dark, viewport: "375×640" }, "viewport")?.id).toBe("mobile");
  });
});
