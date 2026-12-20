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

import { readCatQueueSelectionModePreference } from "@/components/content-editor/queue/use-content-editor-queue-selection-mode";

import { ContentEditorQueueStore } from "./content-editor-queue-store";

const IDS = ["a", "b", "c", "d", "e"];

describe("row gestures", () => {
  beforeEach(() => window.localStorage.clear());

  it("Cmd-click ticks and unticks a row and turns Select mode on for this visit", () => {
    const queue = new ContentEditorQueueStore();
    queue.checkFromRowGesture("b", "toggle", IDS);
    expect(queue.selectionMode).toBe(true);
    expect([...queue.checkedSegmentIds]).toEqual(["b"]);
    expect(readCatQueueSelectionModePreference()).toBe(false);

    queue.checkFromRowGesture("b", "toggle", IDS);
    expect([...queue.checkedSegmentIds]).toEqual([]);
  });

  it("Shift-click with nothing ticked runs from the open row", () => {
    const queue = new ContentEditorQueueStore();
    queue.selectedSegmentId = "b";
    queue.checkFromRowGesture("d", "range", IDS);
    expect([...queue.checkedSegmentIds].sort()).toEqual(["b", "c", "d"]);
  });

  it("Shift-click runs from the last row ticked", () => {
    const queue = new ContentEditorQueueStore();
    queue.checkFromRowGesture("e", "toggle", IDS);
    queue.checkFromRowGesture("c", "range", IDS);
    expect([...queue.checkedSegmentIds].sort()).toEqual(["c", "d", "e"]);
  });
});

describe("right-click", () => {
  beforeEach(() => window.localStorage.clear());

  it("keeps the selection when the row is in it", () => {
    const queue = new ContentEditorQueueStore();
    queue.setSelectionMode(true, { persist: false });
    queue.selectAll(["a", "b"]);
    queue.checkForRowMenu("b");
    queue.releaseRowMenu();
    expect([...queue.checkedSegmentIds].sort()).toEqual(["a", "b"]);
  });

  it("in Select mode, ticks only the row when it is outside the selection", () => {
    const queue = new ContentEditorQueueStore();
    queue.setSelectionMode(true, { persist: false });
    queue.selectAll(["a", "b"]);
    queue.checkForRowMenu("d");
    queue.releaseRowMenu();
    expect([...queue.checkedSegmentIds]).toEqual(["d"]);
  });

  it("outside Select mode, ticks the row only while the menu is open", () => {
    const queue = new ContentEditorQueueStore();
    queue.checkForRowMenu("c");
    // No checkbox column appears, so the grid does not reflow under the menu.
    expect(queue.selectionMode).toBe(false);
    expect([...queue.checkedSegmentIds]).toEqual(["c"]);

    queue.releaseRowMenu();
    expect([...queue.checkedSegmentIds]).toEqual([]);
    expect(queue.checkAnchorId).toBeNull();
  });

  it("keeps the tick when a Cmd-click turned Select mode on while the menu was open", () => {
    const queue = new ContentEditorQueueStore();
    queue.checkForRowMenu("c");
    queue.checkFromRowGesture("e", "toggle", IDS);
    queue.releaseRowMenu();
    expect([...queue.checkedSegmentIds].sort()).toEqual(["c", "e"]);
  });
});
