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
// @vitest-environment happy-dom

import { beforeEach, describe, expect, it } from "vite-plus/test";

import {
  CONTENT_EDITOR_DENSITY_PROMPT_SEEN_STORAGE_KEY,
  CONTENT_EDITOR_DENSITY_STORAGE_KEY,
  CONTENT_EDITOR_HIDDEN_TM_MATCH_DETAILS_STORAGE_KEY,
  CONTENT_EDITOR_SEGMENT_NUMBERS_STORAGE_KEY,
  CONTENT_EDITOR_TEXT_SIZE_STORAGE_KEY,
  CONTENT_EDITOR_TM_MATCH_COLUMN_STORAGE_KEY,
  readContentEditorDensity,
  readContentEditorOneLine,
  readContentEditorSegmentNumbers,
  readContentEditorNearbyStrings,
  readContentEditorContextNotes,
  readContentEditorHiddenTmMatchDetails,
  readContentEditorScreenshotColumn,
  readContentEditorTextSize,
  readContentEditorTmMatchColumn,
  writeContentEditorDensity,
} from "./content-editor-density";
import {
  QUEUE_ROW_HEIGHT,
  SIDE_BY_SIDE_ROW_HEIGHT,
  queueRowEstimate,
  sideBySideRowEstimate,
} from "@/packages/content-editor/browsing-strings/row-density";
import {
  CONTENT_EDITOR_TIPS,
  createContentEditorGuidanceStore,
} from "./store/content-editor-guidance-store";
import { ContentEditorWorkspaceUiStore } from "./store/content-editor-workspace-ui-store";

describe("content editor density", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("shows the # column in Compact and hides it in Comfortable until the user picks", () => {
    const ui = new ContentEditorWorkspaceUiStore();
    ui.setDensity("comfortable");
    expect(ui.showSegmentNumbers).toBe(false);

    ui.setDensity("compact");
    expect(ui.showSegmentNumbers).toBe(true);
    expect(readContentEditorSegmentNumbers()).toBeNull();
  });

  it("keeps the # column choice across densities and visits", () => {
    const ui = new ContentEditorWorkspaceUiStore();
    ui.setShowSegmentNumbers(true);

    expect(ui.showSegmentNumbers).toBe(true);
    expect(window.localStorage.getItem(CONTENT_EDITOR_SEGMENT_NUMBERS_STORAGE_KEY)).toBe("true");

    ui.setDensity("compact");
    ui.setShowSegmentNumbers(false);
    expect(ui.showSegmentNumbers).toBe(false);
    expect(new ContentEditorWorkspaceUiStore().showSegmentNumbers).toBe(false);
  });

  it("ignores a stored # column value it does not know", () => {
    window.localStorage.setItem(CONTENT_EDITOR_SEGMENT_NUMBERS_STORAGE_KEY, "yes");

    expect(readContentEditorSegmentNumbers()).toBeNull();
  });

  it("hides the Screenshot column by default and remembers turning it on", () => {
    const ui = new ContentEditorWorkspaceUiStore();
    expect(ui.showScreenshotColumn).toBe(false);

    ui.setShowScreenshotColumn(true);
    expect(readContentEditorScreenshotColumn()).toBe(true);
    expect(new ContentEditorWorkspaceUiStore().showScreenshotColumn).toBe(true);

    ui.setShowScreenshotColumn(false);
    expect(new ContentEditorWorkspaceUiStore().showScreenshotColumn).toBe(false);
  });

  it("leaves nearby strings out by default and remembers turning them on", () => {
    const ui = new ContentEditorWorkspaceUiStore();
    expect(ui.showNearbyStrings).toBe(false);

    ui.setShowNearbyStrings(true);
    expect(readContentEditorNearbyStrings()).toBe(true);
    expect(new ContentEditorWorkspaceUiStore().showNearbyStrings).toBe(true);
  });

  it("hides context notes by default and remembers turning them on", () => {
    const ui = new ContentEditorWorkspaceUiStore();
    expect(ui.showContextNotes).toBe(false);

    ui.setShowContextNotes(true);
    expect(readContentEditorContextNotes()).toBe(true);
    expect(new ContentEditorWorkspaceUiStore().showContextNotes).toBe(true);

    ui.setShowContextNotes(false);
    expect(new ContentEditorWorkspaceUiStore().showContextNotes).toBe(false);
  });

  it("shows every detail of a memory match by default and remembers the hidden ones", () => {
    const ui = new ContentEditorWorkspaceUiStore();
    expect(ui.hiddenTmMatchDetails).toEqual([]);

    ui.setTmMatchDetailShown("source", false);
    ui.setTmMatchDetailShown("memory", false);
    ui.setTmMatchDetailShown("memory", false);
    expect(new ContentEditorWorkspaceUiStore().hiddenTmMatchDetails).toEqual(["source", "memory"]);

    ui.setTmMatchDetailShown("source", true);
    expect(new ContentEditorWorkspaceUiStore().hiddenTmMatchDetails).toEqual(["memory"]);
  });

  it("ignores hidden match details it does not know", () => {
    window.localStorage.setItem(
      CONTENT_EDITOR_HIDDEN_TM_MATCH_DETAILS_STORAGE_KEY,
      "penalty,score",
    );

    expect(readContentEditorHiddenTmMatchDetails()).toEqual(["penalty"]);
  });

  it("shows the Match % column by default and remembers turning it off", () => {
    const ui = new ContentEditorWorkspaceUiStore();
    expect(ui.showTmMatchColumn).toBe(true);
    expect(readContentEditorTmMatchColumn()).toBe(true);

    ui.setShowTmMatchColumn(false);
    expect(ui.showTmMatchColumn).toBe(false);
    expect(window.localStorage.getItem(CONTENT_EDITOR_TM_MATCH_COLUMN_STORAGE_KEY)).toBe("false");
    expect(new ContentEditorWorkspaceUiStore().showTmMatchColumn).toBe(false);

    ui.setShowTmMatchColumn(true);
    expect(ui.showTmMatchColumn).toBe(true);
    expect(window.localStorage.getItem(CONTENT_EDITOR_TM_MATCH_COLUMN_STORAGE_KEY)).toBe("true");
  });

  it("defaults to Compact, like new accounts", () => {
    expect(readContentEditorDensity()).toBe("compact");
  });

  it("ignores a stored value it does not know", () => {
    window.localStorage.setItem(CONTENT_EDITOR_DENSITY_STORAGE_KEY, "dense");

    expect(readContentEditorDensity()).toBe("compact");
  });

  it("keeps the density the store sets for the next visit", () => {
    const ui = new ContentEditorWorkspaceUiStore();
    ui.setDensity("comfortable");

    expect(ui.density).toBe("comfortable");
    expect(readContentEditorDensity()).toBe("comfortable");
    expect(new ContentEditorWorkspaceUiStore().density).toBe("comfortable");
  });

  it("keeps the text size for the next visit, 100% by default", () => {
    const ui = new ContentEditorWorkspaceUiStore();
    expect(ui.textSize).toBe(100);
    ui.setTextSize(150);

    expect(new ContentEditorWorkspaceUiStore().textSize).toBe(150);
    window.localStorage.setItem(CONTENT_EDITOR_TEXT_SIZE_STORAGE_KEY, "9000");
    expect(readContentEditorTextSize()).toBe(100);
  });

  it("leaves more room for larger text", () => {
    // One line of 18px and of 20px, half as high again.
    expect(sideBySideRowEstimate("compact", true, 150)).toBe(SIDE_BY_SIDE_ROW_HEIGHT.compact + 9);
    expect(queueRowEstimate("comfortable", 150)).toBe(QUEUE_ROW_HEIGHT.comfortable + 10);
  });

  it("reads back what was written", () => {
    writeContentEditorDensity("comfortable");

    expect(readContentEditorDensity()).toBe("comfortable");
  });

  it("estimates shorter rows in Compact", () => {
    expect(SIDE_BY_SIDE_ROW_HEIGHT.compact).toBeLessThan(SIDE_BY_SIDE_ROW_HEIGHT.comfortable);
    expect(QUEUE_ROW_HEIGHT.compact).toBeLessThan(QUEUE_ROW_HEIGHT.comfortable);
  });

  it("estimates one-line rows exactly and leaves room for a wrap otherwise", () => {
    expect(sideBySideRowEstimate("compact", true)).toBe(SIDE_BY_SIDE_ROW_HEIGHT.compact);
    expect(sideBySideRowEstimate("compact", true, 150, true)).toBe(
      sideBySideRowEstimate("compact", true, 150) + 26,
    );
    expect(sideBySideRowEstimate("comfortable", true)).toBe(SIDE_BY_SIDE_ROW_HEIGHT.comfortable);
    expect(sideBySideRowEstimate("compact", false)).toBeGreaterThan(
      SIDE_BY_SIDE_ROW_HEIGHT.compact,
    );
  });

  it("keeps One line per segment for the next visit, off by default", () => {
    expect(readContentEditorOneLine()).toBe(false);

    const ui = new ContentEditorWorkspaceUiStore();
    ui.setOneLine(true);

    expect(ui.oneLine).toBe(true);
    expect(new ContentEditorWorkspaceUiStore().oneLine).toBe(true);
  });

  it("remembers that the Compact rows card was answered", () => {
    const guidance = createContentEditorGuidanceStore();
    expect(guidance.hasSeen(CONTENT_EDITOR_TIPS.densityPrompt)).toBe(false);

    guidance.markSeen(CONTENT_EDITOR_TIPS.densityPrompt);

    expect(createContentEditorGuidanceStore().hasSeen(CONTENT_EDITOR_TIPS.densityPrompt)).toBe(
      true,
    );
  });

  it("counts the Compact rows card answered under its old key as seen", () => {
    window.localStorage.setItem(CONTENT_EDITOR_DENSITY_PROMPT_SEEN_STORAGE_KEY, "true");

    expect(createContentEditorGuidanceStore().hasSeen(CONTENT_EDITOR_TIPS.densityPrompt)).toBe(
      true,
    );
  });
});
