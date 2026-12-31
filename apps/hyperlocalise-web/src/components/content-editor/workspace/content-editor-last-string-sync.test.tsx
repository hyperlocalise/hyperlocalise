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

import { act } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { createContentEditorWorkspaceState } from "@/components/content-editor/shared/content-editor.fixture";
import { renderWithContentEditorProviders } from "@/components/content-editor/shared/content-editor-test-utils";

import {
  ContentEditorLastStringSync,
  LAST_STRING_MAX_ROWS,
  type ContentEditorLastStringInput,
} from "./content-editor-last-string-sync";
import { ContentEditorWorkspaceContext } from "./content-editor-workspace-context";
import { createCatWorkspace } from "./content-editor-workspace-orchestrator";
import { LAST_STRING_MAX_PLACES, readLastString, writeLastString } from "./last-string-storage";

const STORAGE_KEY = "last-string-test";

function listOf(count: number) {
  return createContentEditorWorkspaceState({
    selectedSegmentId: "s0",
    segments: undefined,
    queueSegments: Array.from({ length: count }, (_, index) => ({
      id: `s${index}`,
      index: index + 1,
      key: `key.${index}`,
      sourceText: `Source ${index}`,
    })),
  });
}

function open(rows: number, overrides: Partial<ContentEditorLastStringInput> = {}) {
  const store = createCatWorkspace(listOf(rows));
  const loadMoreRows = vi.fn(() => true);
  const element = (props: Partial<ContentEditorLastStringInput>) => (
    <ContentEditorWorkspaceContext.Provider value={store}>
      <ContentEditorLastStringSync
        storageKey={STORAGE_KEY}
        place="home.json:de"
        list="all"
        opensLink={false}
        isOpeningLink={false}
        isListReady
        hasMoreRows={false}
        loadMoreRows={loadMoreRows}
        {...overrides}
        {...props}
      />
    </ContentEditorWorkspaceContext.Provider>
  );
  const view = renderWithContentEditorProviders(element({}));
  return {
    loadMoreRows,
    update: (props: Partial<ContentEditorLastStringInput>) => view.rerender(element(props)),
    /** Another page arrived: the list is busy while it loads, then holds this many rows. */
    receiveRows: (count: number, props: Partial<ContentEditorLastStringInput> = {}) => {
      view.rerender(element({ ...props, isListReady: false }));
      act(() => store.ingestQueue(listOf(count)));
      view.rerender(element(props));
    },
    select: (segmentId: string) => act(() => store.setSelectedSegmentId(segmentId)),
    type: (segmentId: string) => act(() => store.setTargetText(segmentId, "Hallo")),
    openString: () => store.queue.selectedSegmentId,
  };
}

const remembered = (place = "home.json:de") => readLastString(STORAGE_KEY, place)?.segmentId;
const remember = (row: number, list = "all") =>
  writeLastString(STORAGE_KEY, { place: "home.json:de", segmentId: `s${row}`, list, row });

describe("ContentEditorLastStringSync", () => {
  beforeEach(() => window.localStorage.clear());

  it("opens a file again on the string that was open last", () => {
    const first = open(5);
    first.select("s3");

    expect(open(5).openString()).toBe("s3");
  });

  it("keeps a string for each file and language", () => {
    open(5).select("s3");
    open(5, { place: "home.json:fr" }).select("s1");

    expect(open(5).openString()).toBe("s3");
    expect(open(5, { place: "home.json:fr" }).openString()).toBe("s1");
    expect(open(5, { place: "other.json:de" }).openString()).toBe("s0");
  });

  it("does not count the first row as visited until the person works on it", () => {
    const editor = open(5);
    expect(remembered()).toBeUndefined();

    editor.type("s0");
    expect(remembered()).toBe("s0");
  });

  it("remembers the first row when the person goes back to it", () => {
    const editor = open(5);
    editor.select("s3");
    editor.select("s0");

    expect(remembered()).toBe("s0");
  });

  it("reads pages until it reaches the string", () => {
    remember(120);
    const editor = open(50, { hasMoreRows: true });
    expect(editor.loadMoreRows).toHaveBeenCalledTimes(1);

    editor.receiveRows(100);
    expect(editor.loadMoreRows).toHaveBeenCalledTimes(2);
    expect(editor.openString()).toBe("s0");

    editor.receiveRows(150);
    expect(editor.openString()).toBe("s120");
    expect(editor.loadMoreRows).toHaveBeenCalledTimes(2);
  });

  it("waits until the list may be read", () => {
    remember(120);
    const editor = open(50, { hasMoreRows: true, isListReady: false });
    expect(editor.loadMoreRows).not.toHaveBeenCalled();

    editor.update({ isListReady: true });
    expect(editor.loadMoreRows).toHaveBeenCalledTimes(1);
  });

  it("stops soon after the string's old row when it is gone from the same list", () => {
    writeLastString(STORAGE_KEY, {
      place: "home.json:de",
      segmentId: "deleted",
      list: "all",
      row: 10,
    });
    const editor = open(50, { hasMoreRows: true });
    editor.receiveRows(100);
    expect(editor.loadMoreRows).toHaveBeenCalledTimes(2);

    editor.receiveRows(150);
    expect(editor.loadMoreRows).toHaveBeenCalledTimes(2);
    expect(editor.openString()).toBe("s0");
  });

  it("stays at the top, and keeps the string for later, when a filter hides it", () => {
    writeLastString(STORAGE_KEY, {
      place: "home.json:de",
      segmentId: "approved",
      list: "all",
      row: 2,
    });

    expect(open(5, { list: "untranslated" }).openString()).toBe("s0");
    expect(remembered()).toBe("approved");
  });

  it.each([
    ["opens another string", (editor: ReturnType<typeof open>) => editor.select("s4")],
    ["types", (editor: ReturnType<typeof open>) => editor.type("s0")],
  ])("gives up when the person %s first", (_, act) => {
    remember(120);
    const editor = open(50, { hasMoreRows: true });
    act(editor);
    const openString = editor.openString();
    const reads = editor.loadMoreRows.mock.calls.length;

    editor.receiveRows(150);
    expect(editor.openString()).toBe(openString);
    expect(editor.loadMoreRows).toHaveBeenCalledTimes(reads);
    expect(remembered()).toBe(openString);
  });

  it("gives up when the person changes the filter first", () => {
    remember(120);
    const editor = open(50, { hasMoreRows: true });

    editor.receiveRows(150, { list: "untranslated" });
    expect(editor.openString()).toBe("s0");
  });

  it("lets a link win, and remembers the string it opened", () => {
    remember(3);
    const editor = open(5, { opensLink: true, isOpeningLink: true });
    editor.select("s2");
    expect(remembered()).toBe("s3");

    editor.update({ isOpeningLink: false });
    expect(editor.openString()).toBe("s2");
    expect(remembered()).toBe("s2");
  });

  it("does not remember a string too far down to go back to", () => {
    remember(3);
    const editor = open(LAST_STRING_MAX_ROWS + 1);
    editor.select(`s${LAST_STRING_MAX_ROWS}`);

    expect(remembered()).toBeUndefined();
  });
});

describe("last string storage", () => {
  beforeEach(() => window.localStorage.clear());

  it("forgets the places opened longest ago", () => {
    for (let index = 0; index <= LAST_STRING_MAX_PLACES; index += 1) {
      writeLastString(STORAGE_KEY, { place: `${index}`, segmentId: "s", list: "", row: 0 });
    }

    expect(remembered("0")).toBeUndefined();
    expect(remembered("1")).toBe("s");
    expect(remembered(`${LAST_STRING_MAX_PLACES}`)).toBe("s");
  });

  it.each(["{not json", '{"a":1}', '[{"place":1}]'])("ignores a broken record: %s", (value) => {
    window.localStorage.setItem(STORAGE_KEY, value);
    expect(remembered()).toBeUndefined();

    remember(1);
    expect(remembered()).toBe("s1");
  });
});
