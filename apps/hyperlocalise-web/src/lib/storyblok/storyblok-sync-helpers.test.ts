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
import "dotenv/config";

import { describe, expect, it } from "vite-plus/test";

import { storyblokStoryFilePath } from "./import-storyblok-stories";
import { isStoryblokPushRunActive } from "./push-eligibility";
import {
  readStoryblokPushSourcePaths,
  selectStoryblokPushSyncStates,
} from "./push-storyblok-translations";
import { isStoryblokJsonSourcePath } from "./storyblok-push-item";

describe("isStoryblokPushRunActive", () => {
  it("only counts queued or running push_approved snapshots", () => {
    expect(
      isStoryblokPushRunActive([
        { status: "queued", inputSnapshot: { operation: "push_approved" } },
      ]),
    ).toBe(true);
    expect(
      isStoryblokPushRunActive([
        { status: "running", inputSnapshot: { operation: "push_approved" } },
      ]),
    ).toBe(true);
    expect(
      isStoryblokPushRunActive([{ status: "queued", inputSnapshot: { operation: "import" } }]),
    ).toBe(false);
    expect(
      isStoryblokPushRunActive([
        { status: "succeeded", inputSnapshot: { operation: "push_approved" } },
      ]),
    ).toBe(false);
    expect(isStoryblokPushRunActive([{ status: "queued" }])).toBe(false);
  });
});

describe("storyblokStoryFilePath", () => {
  it("does not give a new story the file of another one", () => {
    const story = { spaceId: "7", fullSlug: "news/harbour", storyId: "9" };
    expect(storyblokStoryFilePath({ ...story, pathsInUse: new Set() })).toBe(
      "storyblok/7/news/harbour.json",
    );
    expect(
      storyblokStoryFilePath({ ...story, pathsInUse: new Set(["storyblok/7/news/harbour.json"]) }),
    ).toBe("storyblok/7/news/harbour-9.json");
  });
});

describe("selectStoryblokPushSyncStates", () => {
  const states = [
    { sourcePath: "storyblok/1/home.json" },
    { sourcePath: "storyblok/1/about.json" },
  ];

  it("keeps every mapped story when no source paths are selected", () => {
    expect(selectStoryblokPushSyncStates(states)).toEqual(states);
  });

  it("drops stories that are not in the selected source paths", () => {
    expect(selectStoryblokPushSyncStates(states, ["storyblok/1/about.json", ""])).toEqual([
      { sourcePath: "storyblok/1/about.json" },
    ]);
    expect(selectStoryblokPushSyncStates(states, [" storyblok/1/about.json "])).toEqual([]);
  });
});

describe("readStoryblokPushSourcePaths", () => {
  it("ignores missing, non-array, and blank paths", () => {
    expect(readStoryblokPushSourcePaths(null)).toBeUndefined();
    expect(readStoryblokPushSourcePaths({ operation: "push_approved" })).toBeUndefined();
    expect(readStoryblokPushSourcePaths({ sourcePaths: "home.json" })).toBeUndefined();
    expect(readStoryblokPushSourcePaths({ sourcePaths: ["  ", "storyblok/1/home.json"] })).toEqual([
      "storyblok/1/home.json",
    ]);
  });
});

describe("isStoryblokJsonSourcePath", () => {
  it("only matches Storyblok JSON source files", () => {
    expect(isStoryblokJsonSourcePath("storyblok/1/home.json")).toBe(true);
    expect(isStoryblokJsonSourcePath("webflow/1/home.json")).toBe(false);
    expect(isStoryblokJsonSourcePath("storyblok/1/home.md")).toBe(false);
  });
});
