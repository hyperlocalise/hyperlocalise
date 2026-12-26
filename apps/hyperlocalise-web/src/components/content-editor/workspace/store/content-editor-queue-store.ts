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
import type { ContentEditorRowSelectGesture } from "@/packages/content-editor/editing-side-by-side/rows-on-screen";
import { compareShallow, computed, makeAutoObservable, observableShallow, untracked } from "mobx";

import type {
  ContentEditorQueueFilter,
  ContentEditorQueueSort,
} from "@/packages/content-editor/filtering-strings/queue-filter";
import {
  readCatQueueSelectionModePreference,
  writeCatQueueSelectionModePreference,
} from "@/components/content-editor/queue/use-content-editor-queue-selection-mode";
import type { ContentEditorQueueSegment } from "@/packages/strings/describing-strings/string-types";

export class ContentEditorQueueStore {
  selectedSegmentId = "";
  filter: ContentEditorQueueFilter = "all";
  sort: ContentEditorQueueSort = "file_order";
  search = "";
  /**
   * The host fetches each server filter's rows, so the queue trusts the page it is given
   * and only drops rows whose session-local status no longer matches.
   */
  usesServerFilter = false;
  selectionMode = readCatQueueSelectionModePreference();
  /** A row the right-click menu ticked outside Select mode; untick it when the menu closes. */
  private rowMenuOnlySegmentId: string | undefined = undefined;
  checkedSegmentIds = new Set<string>();
  /** The last tick box clicked: where a Shift-click range starts. */
  checkAnchorId: string | null = null;
  /**
   * Server rows by id. Shallow: the map's entries are observable, each row object is not.
   * Rows are only ever replaced whole (`upsert`, `setHidden`, `setLocked`), never changed in
   * place, so deep observability would only add conversion cost to every page merge.
   */
  segmentMeta = new Map<string, ContentEditorQueueSegment>();
  /** Bumped when the set of ids or an index changes, so {@link segments} re-sorts. */
  orderVersion = 0;
  private orderedIds: string[] = [];
  private isOrderStale = true;
  /**
   * Ids in the server's current queue page. With lazily loaded targets the store also
   * retains rows outside it (selected or dirty), which the queue must not list.
   */
  windowIds: ReadonlySet<string> | undefined = undefined;

  constructor() {
    makeAutoObservable<this, "orderedIds" | "isOrderStale">(
      this,
      {
        segmentMeta: observableShallow,
        orderedIds: false,
        isOrderStale: false,
        segments: computed({ equals: compareShallow }),
      },
      { autoBind: true },
    );
  }

  /** Drops everything that belonged to the previous file or locale. */
  resetForFileScope() {
    this.clearSegments();
    this.clearChecked();
    this.selectedSegmentId = "";
    this.windowIds = undefined;
  }

  clearSegments() {
    this.segmentMeta.clear();
    this.invalidateOrder();
  }

  /** Writes one row. Replacing a row whose index is unchanged keeps the current order. */
  upsert(segment: ContentEditorQueueSegment) {
    const existing = this.segmentMeta.get(segment.id);
    this.segmentMeta.set(segment.id, segment);
    if (existing?.index !== segment.index) {
      this.invalidateOrder();
    }
  }

  setWindow(segmentIds: ReadonlySet<string> | undefined) {
    this.windowIds = segmentIds;
  }

  /**
   * Row ids in file order. Sorted only after ids are added or removed or an index changes,
   * not on every row update.
   */
  get orderedSegmentIds(): readonly string[] {
    // Only `orderVersion` says when to re-sort. Reading each row here would subscribe
    // the order to every field of every row.
    const _orderVersion = this.orderVersion;
    if (this.isOrderStale) {
      this.orderedIds = untracked(() =>
        [...this.segmentMeta.values()]
          .sort((left, right) => left.index - right.index)
          .map((segment) => segment.id),
      );
      this.isOrderStale = false;
    }
    return this.orderedIds;
  }

  /** Rows in file order. Equal (shallow) arrays keep the previous array for readers. */
  get segments(): ContentEditorQueueSegment[] {
    const segments: ContentEditorQueueSegment[] = [];
    for (const segmentId of this.orderedSegmentIds) {
      const segment = this.segmentMeta.get(segmentId);
      if (segment) {
        segments.push(segment);
      }
    }
    return segments;
  }

  /**
   * Rows by string key, in file order. Rebuilt only when {@link segments} changes, not
   * when a target is edited, so per-keystroke readers such as the HTML preview stay cheap.
   */
  get segmentsByKey(): ReadonlyMap<string, readonly ContentEditorQueueSegment[]> {
    const byKey = new Map<string, ContentEditorQueueSegment[]>();
    for (const segment of this.segments) {
      const entries = byKey.get(segment.key);
      if (entries) entries.push(segment);
      else byKey.set(segment.key, [segment]);
    }
    return byKey;
  }

  replace(segments: ContentEditorQueueSegment[]) {
    this.segmentMeta = new Map(segments.map((segment) => [segment.id, segment]));
    this.invalidateOrder();
    this.reconcileVisibleIds(new Set(segments.map((segment) => segment.id)));
  }

  merge(segments: ContentEditorQueueSegment[]) {
    for (const segment of segments) {
      this.upsert(segment);
    }
    this.reconcileVisibleIds(new Set(this.segmentMeta.keys()));
  }

  remove(segmentId: string) {
    if (this.segmentMeta.delete(segmentId)) {
      this.invalidateOrder();
    }
    this.checkedSegmentIds.delete(segmentId);
  }

  private invalidateOrder() {
    this.isOrderStale = true;
    this.orderVersion += 1;
  }

  select(segmentId: string) {
    this.selectedSegmentId = segmentId;
  }

  setFilter(filter: ContentEditorQueueFilter) {
    this.filter = filter;
    this.clearChecked();
  }

  setUsesServerFilter(usesServerFilter: boolean) {
    this.usesServerFilter = usesServerFilter;
  }

  setSort(sort: ContentEditorQueueSort) {
    this.sort = sort;
    this.clearChecked();
  }

  setSearch(search: string) {
    this.search = search;
  }

  setSelectionMode(enabled: boolean, options?: { persist?: boolean }) {
    this.selectionMode = enabled;
    if (options?.persist ?? true) {
      writeCatQueueSelectionModePreference(enabled);
    }
    if (!enabled) {
      this.clearChecked();
    }
  }

  toggleChecked(segmentId: string, checked: boolean) {
    if (checked) {
      this.checkedSegmentIds.add(segmentId);
    } else {
      this.checkedSegmentIds.delete(segmentId);
    }
  }

  /**
   * A click on a string's tick box. On Shift-click (`rangeIds`, the list's rows in the order shown)
   * every row from the last box clicked to this one takes the clicked box's new state, as in Gmail;
   * without an earlier click still in the list it ticks just this one. The clicked box becomes the
   * start of the next range either way.
   */
  checkFromClick(segmentId: string, checked: boolean, rangeIds?: readonly string[]) {
    const from = rangeIds && this.checkAnchorId ? rangeIds.indexOf(this.checkAnchorId) : -1;
    const to = rangeIds ? rangeIds.indexOf(segmentId) : -1;
    const segmentIds =
      rangeIds && from >= 0 && to >= 0
        ? rangeIds.slice(Math.min(from, to), Math.max(from, to) + 1)
        : [segmentId];
    for (const id of segmentIds) {
      this.toggleChecked(id, checked);
    }
    this.checkAnchorId = segmentId;
  }

  /**
   * A modifier-click on a row, outside its tick box. Cmd-click (Ctrl-click elsewhere) ticks or
   * unticks the row; Shift-click ticks every row from the last one ticked, or from the open row
   * when none is, to this one. Either turns Select mode on for this visit.
   */
  checkFromRowGesture(
    segmentId: string,
    gesture: ContentEditorRowSelectGesture,
    rangeIds: readonly string[],
  ) {
    if (!this.selectionMode) {
      this.setSelectionMode(true, { persist: false });
    }
    if (gesture === "toggle") {
      this.checkFromClick(segmentId, !this.checkedSegmentIds.has(segmentId));
      return;
    }
    if (!this.checkAnchorId || !rangeIds.includes(this.checkAnchorId)) {
      this.checkAnchorId = this.selectedSegmentId || null;
    }
    this.checkFromClick(segmentId, true, rangeIds);
  }

  /**
   * A right-click on a row. A row already ticked keeps the selection, so the menu acts on all
   * of it; any other row becomes the only one ticked, as in a file browser.
   */
  /**
   * Points the right-click menu's actions at a row. A row in the selection keeps it. Outside Select
   * mode the row is ticked quietly, without the checkbox column, so the grid does not reflow under
   * the menu; `releaseRowMenu` takes that tick back when the menu closes.
   */
  checkForRowMenu(segmentId: string) {
    if (this.checkedSegmentIds.has(segmentId)) return;
    this.checkedSegmentIds.clear();
    this.checkFromClick(segmentId, true);
    this.rowMenuOnlySegmentId = this.selectionMode ? undefined : segmentId;
  }

  releaseRowMenu() {
    const segmentId = this.rowMenuOnlySegmentId;
    this.rowMenuOnlySegmentId = undefined;
    if (
      segmentId &&
      !this.selectionMode &&
      this.checkedSegmentIds.size === 1 &&
      this.checkedSegmentIds.has(segmentId)
    ) {
      this.checkedSegmentIds.clear();
      this.checkAnchorId = null;
    }
  }

  selectAll(segmentIds: string[]) {
    this.checkedSegmentIds = new Set(segmentIds);
  }

  clearChecked() {
    this.checkedSegmentIds.clear();
    this.checkAnchorId = null;
  }

  setHidden(segmentIds: string[], isHidden: boolean) {
    for (const segmentId of segmentIds) {
      const existing = this.segmentMeta.get(segmentId);
      if (!existing) {
        continue;
      }

      if (isHidden) {
        this.segmentMeta.set(segmentId, { ...existing, isHidden: true });
        continue;
      }

      const { isHidden: _ignored, ...rest } = existing;
      this.segmentMeta.set(segmentId, rest);
    }
  }

  setLocked(segmentIds: string[], isLocked: boolean) {
    for (const segmentId of segmentIds) {
      const existing = this.segmentMeta.get(segmentId);
      if (!existing) {
        continue;
      }

      if (isLocked) {
        this.segmentMeta.set(segmentId, { ...existing, isLocked: true });
        continue;
      }

      const { isLocked: _ignored, lockedBy: _lockedBy, ...rest } = existing;
      this.segmentMeta.set(segmentId, rest);
    }
  }

  setSourceApproved(segmentIds: string[]) {
    for (const segmentId of segmentIds) {
      const existing = this.segmentMeta.get(segmentId);
      if (existing?.sourceReviewPending) {
        const { sourceReviewPending: _ignored, ...rest } = existing;
        this.segmentMeta.set(segmentId, rest);
      }
    }
  }

  reconcileVisibleIds(visibleIds: ReadonlySet<string>) {
    // Runs on every queue page. Every row reads the ticked set, so only touch it
    // when a ticked row actually left the queue.
    for (const segmentId of this.checkedSegmentIds) {
      if (!visibleIds.has(segmentId)) {
        this.checkedSegmentIds.delete(segmentId);
      }
    }
    if (this.selectedSegmentId && !visibleIds.has(this.selectedSegmentId)) {
      this.selectedSegmentId =
        this.segments.find((segment) => visibleIds.has(segment.id))?.id ?? "";
    }
  }
}
