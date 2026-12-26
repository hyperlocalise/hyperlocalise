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
import { compareShallow, computed, makeAutoObservable, observableRef } from "mobx";

import {
  applyRowMutationsToRows,
  type ContentEditorQueueRow,
  type ContentEditorRowMutation,
} from "./content-editor-row-mutation";

export type ContentEditorPendingRowMutation = {
  readonly id: string;
  readonly mutation: ContentEditorRowMutation;
};

/**
 * Row mutations the server has not answered yet, in the order they were made. The queue shows its
 * rows with these applied on top of what the server last sent, so an edit appears at once and a
 * page that arrives while it is in flight cannot hide it. When the server answers, the mutation
 * is written to the cache (accepted) or dropped (refused), and leaves this store.
 *
 * Harmonia will keep the same split: confirmed rows from the replica, pending mutations on top.
 */
export class ContentEditorPendingRowMutations {
  /**
   * Replaced on every change, never edited in place, so readers can compare references
   * (`useSyncExternalStore` takes it as its snapshot).
   */
  entries: readonly ContentEditorPendingRowMutation[] = [];
  private sequence = 0;
  /** Results per row object and entries list, so unchanged rows keep their patched object. */
  private readonly patchedRows = new WeakMap<
    ContentEditorQueueRow,
    { entries: readonly ContentEditorPendingRowMutation[]; row: ContentEditorQueueRow }
  >();

  constructor() {
    makeAutoObservable<this, "sequence" | "patchedRows">(
      this,
      {
        entries: observableRef,
        sequence: false,
        patchedRows: false,
        pendingSegmentIds: computed({ equals: compareShallow }),
      },
      { autoBind: true },
    );
  }

  /** Starts showing a mutation. Returns its id, for {@link settle}. */
  begin(mutation: ContentEditorRowMutation): string {
    this.sequence += 1;
    const id = `pending-row-mutation-${this.sequence}`;
    this.entries = [...this.entries, { id, mutation }];
    return id;
  }

  /** Shows a mutation in place of the one shown for this id, keeping its place in the order. */
  replace(id: string, mutation: ContentEditorRowMutation) {
    const at = this.entries.findIndex((entry) => entry.id === id);
    if (at < 0 || this.entries[at]!.mutation === mutation) {
      return;
    }
    const entries = [...this.entries];
    entries[at] = { id, mutation };
    this.entries = entries;
  }

  /** Stops showing a mutation, whether the server accepted or refused it. */
  settle(id: string) {
    if (!this.entries.some((entry) => entry.id === id)) {
      return;
    }
    this.entries = this.entries.filter((entry) => entry.id !== id);
  }

  has(id: string) {
    return this.entries.some((entry) => entry.id === id);
  }

  get size() {
    return this.entries.length;
  }

  /** Rows with at least one mutation in flight. */
  get pendingSegmentIds(): ReadonlySet<string> {
    const ids = new Set<string>();
    for (const entry of this.entries) {
      for (const segmentId of entry.mutation.segmentIds) {
        ids.add(segmentId);
      }
    }
    return ids;
  }

  isPending(segmentId: string) {
    return this.pendingSegmentIds.has(segmentId);
  }

  /**
   * The rows as the editor should show them. Keeps the list and every untouched row object as
   * they are, and the same patched object for a row while neither it nor the mutations change.
   */
  applyTo<T extends ContentEditorQueueRow>(rows: readonly T[]): readonly T[] {
    const entries = this.entries;
    if (entries.length === 0) {
      return rows;
    }
    const pendingIds = this.pendingSegmentIds;
    let changed = false;
    const next = rows.map((row) => {
      if (!pendingIds.has(row.externalStringId)) {
        return row;
      }
      const cached = this.patchedRows.get(row);
      if (cached?.entries === entries) {
        if (cached.row !== row) changed = true;
        return cached.row as T;
      }
      const [patched] = applyRowMutationsToRows(
        [row],
        entries.map((entry) => entry.mutation),
      );
      this.patchedRows.set(row, { entries, row: patched as T });
      if (patched !== row) changed = true;
      return patched as T;
    });
    return changed ? next : rows;
  }

  /** Drops every pending mutation: the open file or language changed. */
  resetForFileScope() {
    if (this.entries.length > 0) {
      this.entries = [];
    }
  }
}
