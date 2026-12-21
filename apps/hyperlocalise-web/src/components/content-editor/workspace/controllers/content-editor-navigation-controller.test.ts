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
  type ContentEditorNavigationWorkspace,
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
});
