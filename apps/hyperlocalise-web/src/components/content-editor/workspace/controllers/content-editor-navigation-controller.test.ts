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

import { makeAutoObservable, runInAction } from "mobx";
import { describe, expect, it, vi } from "vite-plus/test";

import {
  ContentEditorNavigationController,
  NEXT_UNTRANSLATED_MAX_ROWS,
  type ContentEditorNavigationControllerPorts,
  type ContentEditorNavigationWorkspace,
  type NextUntranslatedLookup,
} from "./content-editor-navigation-controller";

/** A queue of `pages` pages of `pageSize` rows; `untranslated` ids count as untranslated. */
function fakeQueue(input: { pageSize: number; pages: number; untranslated: string[] }) {
  const all = Array.from({ length: input.pageSize * input.pages }, (_, index) => ({
    id: `seg-${index + 1}`,
  }));
  const state = makeAutoObservable({
    loaded: input.pageSize,
    selectedSegmentId: "seg-1",
    get rows() {
      return all.slice(0, this.loaded);
    },
  });
  const workspace = {
    get filteredQueueSegments() {
      return state.rows;
    },
    findSegmentIdByKeyOrId: (id: string) => id,
    matchesQueueFilter: (id: string) => input.untranslated.includes(id),
    queue: {
      get selectedSegmentId() {
        return state.selectedSegmentId;
      },
    },
    setSelectedSegmentId: (id: string) => runInAction(() => (state.selectedSegmentId = id)),
  } as unknown as ContentEditorNavigationWorkspace;
  const loadNextPage = () =>
    runInAction(() => (state.loaded = Math.min(state.loaded + input.pageSize, all.length)));
  return { state, workspace, loadNextPage, hasMore: () => state.loaded < all.length };
}

describe("ContentEditorNavigationController.nextUntranslated", () => {
  it("moves to the next untranslated string among the loaded rows", () => {
    const queue = fakeQueue({ pageSize: 3, pages: 1, untranslated: ["seg-3"] });
    const controller = new ContentEditorNavigationController(queue.workspace, {
      hasMoreQueue: false,
    });

    controller.nextUntranslated();

    expect(queue.state.selectedSegmentId).toBe("seg-3");
  });

  it("loads further pages until it finds an untranslated string", async () => {
    const queue = fakeQueue({ pageSize: 3, pages: 4, untranslated: ["seg-11"] });
    // Pages arrive later, as the network delivers them.
    const onLoadMoreQueue = vi.fn(() => {
      setTimeout(() => {
        queue.loadNextPage();
        controller.configure({ hasMoreQueue: queue.hasMore(), onLoadMoreQueue });
      });
      return true;
    });
    const controller = new ContentEditorNavigationController(queue.workspace, {
      hasMoreQueue: true,
      onLoadMoreQueue,
    });
    controller.start();

    controller.nextUntranslated();
    expect(queue.state.selectedSegmentId).toBe("seg-1");
    await vi.waitFor(() => expect(queue.state.selectedSegmentId).toBe("seg-11"));

    expect(onLoadMoreQueue).toHaveBeenCalledTimes(3);
    controller.dispose();
  });

  it("asks again when the loader was busy", () => {
    const queue = fakeQueue({ pageSize: 2, pages: 2, untranslated: ["seg-4"] });
    const onLoadMoreQueue = vi.fn(() => false);
    const controller = new ContentEditorNavigationController(queue.workspace, {
      hasMoreQueue: true,
      onLoadMoreQueue,
    });
    controller.start();

    controller.nextUntranslated();
    onLoadMoreQueue.mockImplementation(() => {
      queue.loadNextPage();
      return true;
    });
    controller.configure({ hasMoreQueue: true, onLoadMoreQueue });

    expect(queue.state.selectedSegmentId).toBe("seg-4");
    controller.dispose();
  });

  it("stops looking once the person opens another string", async () => {
    const queue = fakeQueue({ pageSize: 2, pages: 2, untranslated: ["seg-4"] });
    let release = () => {};
    const onLoadMoreQueue = vi.fn(() => {
      release = () => {
        queue.loadNextPage();
        controller.configure({ hasMoreQueue: queue.hasMore(), onLoadMoreQueue });
      };
      return true;
    });
    const controller = new ContentEditorNavigationController(queue.workspace, {
      hasMoreQueue: true,
      onLoadMoreQueue,
    });
    controller.start();

    controller.nextUntranslated();
    controller.selectSegment("seg-2");
    release();

    expect(queue.state.selectedSegmentId).toBe("seg-2");
    controller.dispose();
  });

  /** A loader that serves pages at once, and a controller over it. */
  function setUp(
    input: Parameters<typeof fakeQueue>[0],
    findNextUntranslated?: ContentEditorNavigationControllerPorts["findNextUntranslated"],
  ) {
    const queue = fakeQueue(input);
    const onNextUntranslatedMissed = vi.fn();
    const ports = () => ({
      hasMoreQueue: queue.hasMore(),
      onLoadMoreQueue,
      findNextUntranslated,
      onNextUntranslatedMissed,
    });
    const onLoadMoreQueue = vi.fn(() => {
      setTimeout(() => {
        queue.loadNextPage();
        controller.configure(ports());
      });
      return true;
    });
    const controller = new ContentEditorNavigationController(queue.workspace, ports());
    controller.start();
    return { queue, controller, onLoadMoreQueue, onNextUntranslatedMissed };
  }

  it("loads up to the string the server found", async () => {
    // The page rows do not say the string is untranslated: the server's answer is enough.
    const { queue, controller, onLoadMoreQueue } = setUp(
      { pageSize: 3, pages: 10, untranslated: [] },
      async () => ({ segmentId: "seg-8", rowsAhead: 5 }),
    );

    controller.nextUntranslated();
    await vi.waitFor(() => expect(queue.state.selectedSegmentId).toBe("seg-8"));

    expect(onLoadMoreQueue).toHaveBeenCalledTimes(2);
    controller.dispose();
  });

  it("loads nothing when the server finds none, or finds one too far down", async () => {
    const lookup =
      vi.fn<NonNullable<ContentEditorNavigationControllerPorts["findNextUntranslated"]>>();
    const { queue, controller, onLoadMoreQueue, onNextUntranslatedMissed } = setUp(
      { pageSize: 3, pages: 1_000, untranslated: [] },
      lookup,
    );

    lookup.mockResolvedValueOnce(null);
    controller.nextUntranslated();
    // Held down, the shortcut asks once.
    controller.nextUntranslated();
    await vi.waitFor(() =>
      expect(onNextUntranslatedMissed).toHaveBeenLastCalledWith({ reason: "none" }),
    );
    expect(lookup).toHaveBeenCalledTimes(1);

    const rowsAhead = NEXT_UNTRANSLATED_MAX_ROWS + 1;
    lookup.mockResolvedValueOnce({ segmentId: "seg-1004", rowsAhead });
    controller.nextUntranslated();
    await vi.waitFor(() =>
      expect(onNextUntranslatedMissed).toHaveBeenLastCalledWith({ reason: "too_far", rowsAhead }),
    );

    expect(onLoadMoreQueue).not.toHaveBeenCalled();
    expect(queue.state.selectedSegmentId).toBe("seg-1");
    controller.dispose();
  });

  it.each([
    ["cannot be asked", undefined],
    ["fails", () => Promise.reject(new Error("offline"))],
  ])("stops reading pages after the limit when the lookup %s", async (_, lookup) => {
    const { queue, controller, onLoadMoreQueue, onNextUntranslatedMissed } = setUp(
      { pageSize: 500, pages: 10, untranslated: ["seg-4000"] },
      lookup,
    );

    controller.nextUntranslated();
    await vi.waitFor(() =>
      expect(onNextUntranslatedMissed).toHaveBeenCalledWith({
        reason: "not_reached",
        rowsRead: NEXT_UNTRANSLATED_MAX_ROWS,
      }),
    );

    expect(onLoadMoreQueue).toHaveBeenCalledTimes(2);
    expect(queue.state.selectedSegmentId).toBe("seg-1");
    controller.dispose();
  });

  it.each([
    ["none", null],
    ["a string", { segmentId: "seg-5", rowsAhead: 2 }],
  ])("ignores an answer of %s once the queue is sorted or searched anew", async (_, found) => {
    const queue = fakeQueue({ pageSize: 3, pages: 4, untranslated: [] });
    let answer: (found: NextUntranslatedLookup | null) => void = () => {};
    const onLoadMoreQueue = vi.fn();
    const onNextUntranslatedMissed = vi.fn();
    const ports: ContentEditorNavigationControllerPorts = {
      hasMoreQueue: true,
      onLoadMoreQueue,
      onNextUntranslatedMissed,
      queueIdentity: "file_order",
      findNextUntranslated: () => new Promise((resolve) => (answer = resolve)),
    };
    const controller = new ContentEditorNavigationController(queue.workspace, ports);

    controller.nextUntranslated();
    // The selected string stays the same.
    controller.configure({ ...ports, queueIdentity: "file_order_desc" });
    answer(found);
    await Promise.resolve();

    expect(onNextUntranslatedMissed).not.toHaveBeenCalled();
    expect(onLoadMoreQueue).not.toHaveBeenCalled();
    expect(queue.state.selectedSegmentId).toBe("seg-1");
    controller.dispose();
  });

  it("ignores the server's answer once the person opens another string", async () => {
    let answer: (found: NextUntranslatedLookup | null) => void = () => {};
    const { queue, controller, onLoadMoreQueue, onNextUntranslatedMissed } = setUp(
      { pageSize: 3, pages: 4, untranslated: [] },
      () => new Promise((resolve) => (answer = resolve)),
    );

    controller.nextUntranslated();
    controller.selectSegment("seg-2");
    answer({ segmentId: "seg-5", rowsAhead: 2 });
    await Promise.resolve();

    expect(queue.state.selectedSegmentId).toBe("seg-2");
    expect(onLoadMoreQueue).not.toHaveBeenCalled();
    expect(onNextUntranslatedMissed).not.toHaveBeenCalled();
    controller.dispose();
  });
});
