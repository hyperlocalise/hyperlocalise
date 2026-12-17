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
import { autorun, reaction } from "mobx";
import { describe, expect, it } from "vite-plus/test";

import { createCatSegment } from "@/components/content-editor/shared/content-editor-api.fixture";

import { ContentEditorPendingRowMutations } from "./content-editor-pending-row-mutations";

const rows = [
  createCatSegment({ externalStringId: "a" }),
  createCatSegment({ externalStringId: "b" }),
  createCatSegment({ externalStringId: "c" }),
];

describe("ContentEditorPendingRowMutations", () => {
  it("starts empty and leaves rows as they are", () => {
    const pending = new ContentEditorPendingRowMutations();
    expect(pending.size).toBe(0);
    expect(pending.applyTo(rows)).toBe(rows);
  });

  it("shows a mutation until it is settled", () => {
    const pending = new ContentEditorPendingRowMutations();
    const id = pending.begin({ kind: "set_hidden", segmentIds: ["b"], isHidden: true });
    expect(pending.has(id)).toBe(true);
    expect(pending.isPending("b")).toBe(true);
    expect(pending.isPending("a")).toBe(false);

    const shown = pending.applyTo(rows);
    expect(shown[0]).toBe(rows[0]);
    expect(shown[1]).toEqual({ ...rows[1], isHidden: true });
    expect(shown[2]).toBe(rows[2]);

    pending.settle(id);
    expect(pending.has(id)).toBe(false);
    expect(pending.applyTo(rows)).toBe(rows);
  });

  it("gives each mutation its own id and ignores unknown or repeated settles", () => {
    const pending = new ContentEditorPendingRowMutations();
    const first = pending.begin({ kind: "set_hidden", segmentIds: ["a"], isHidden: true });
    const second = pending.begin({ kind: "set_locked", segmentIds: ["a"], isLocked: true });
    expect(first).not.toBe(second);
    const entries = pending.entries;
    pending.settle("unknown");
    expect(pending.entries).toBe(entries);
    pending.settle(first);
    pending.settle(first);
    expect(pending.entries.map((entry) => entry.id)).toEqual([second]);
  });

  it("applies mutations on one row in the order they were made", () => {
    const pending = new ContentEditorPendingRowMutations();
    pending.begin({ kind: "set_hidden", segmentIds: ["a"], isHidden: true });
    pending.begin({ kind: "set_hidden", segmentIds: ["a"], isHidden: false });
    expect(pending.applyTo(rows)[0]).not.toHaveProperty("isHidden");

    const later = new ContentEditorPendingRowMutations();
    later.begin({ kind: "set_hidden", segmentIds: ["a"], isHidden: false });
    later.begin({ kind: "set_hidden", segmentIds: ["a"], isHidden: true });
    expect(later.applyTo(rows)[0]!.isHidden).toBe(true);
  });

  it("keeps the earlier mutation shown when a later one settles first", () => {
    const pending = new ContentEditorPendingRowMutations();
    pending.begin({ kind: "set_tags", segmentIds: ["a"], addTags: ["x"], removeTags: [] });
    const second = pending.begin({ kind: "set_locked", segmentIds: ["a"], isLocked: true });
    pending.settle(second);
    const shown = pending.applyTo(rows)[0]!;
    expect(shown.tags).toEqual(["x"]);
    expect(shown).not.toHaveProperty("isLocked");
  });

  it("returns the same patched row object while the row and the mutations are unchanged", () => {
    const pending = new ContentEditorPendingRowMutations();
    pending.begin({ kind: "set_hidden", segmentIds: ["a"], isHidden: true });
    const first = pending.applyTo(rows);
    const second = pending.applyTo(rows);
    expect(second[0]).toBe(first[0]);

    // A new page loads: the rows are the same objects, so the patched row is too.
    const withMore = [...rows, createCatSegment({ externalStringId: "d" })];
    expect(pending.applyTo(withMore)[0]).toBe(first[0]);

    // Another mutation starts: the row is patched again.
    pending.begin({ kind: "set_locked", segmentIds: ["c"], isLocked: true });
    expect(pending.applyTo(rows)[0]).not.toBe(first[0]);
  });

  it("keeps the list when its pending rows are not in it or already match", () => {
    const pending = new ContentEditorPendingRowMutations();
    pending.begin({ kind: "set_hidden", segmentIds: ["z"], isHidden: true });
    expect(pending.applyTo(rows)).toBe(rows);
    pending.begin({ kind: "set_hidden", segmentIds: ["a"], isHidden: false });
    expect(pending.applyTo(rows)).toBe(rows);
  });

  it("lists every row with a mutation in flight", () => {
    const pending = new ContentEditorPendingRowMutations();
    pending.begin({ kind: "set_hidden", segmentIds: ["a", "b"], isHidden: true });
    pending.begin({ kind: "set_locked", segmentIds: ["b", "c"], isLocked: true });
    expect([...pending.pendingSegmentIds].sort()).toEqual(["a", "b", "c"]);
  });

  it("drops everything for a new file scope", () => {
    const pending = new ContentEditorPendingRowMutations();
    const id = pending.begin({ kind: "set_hidden", segmentIds: ["a"], isHidden: true });
    pending.resetForFileScope();
    expect(pending.size).toBe(0);
    expect(pending.has(id)).toBe(false);
    const entries = pending.entries;
    pending.resetForFileScope();
    expect(pending.entries).toBe(entries);
  });

  it("tells MobX readers when mutations start and settle, with a new list each time", () => {
    const pending = new ContentEditorPendingRowMutations();
    const seen: number[] = [];
    const dispose = reaction(
      () => pending.entries,
      (entries) => seen.push(entries.length),
    );
    const id = pending.begin({ kind: "set_hidden", segmentIds: ["a"], isHidden: true });
    pending.begin({ kind: "set_hidden", segmentIds: ["b"], isHidden: true });
    pending.settle(id);
    dispose();
    expect(seen).toEqual([1, 2, 1]);
  });

  it("recomputes the pending row ids only when the set really changes", () => {
    const pending = new ContentEditorPendingRowMutations();
    const runs: number[] = [];
    const dispose = autorun(() => {
      runs.push(pending.pendingSegmentIds.size);
    });
    const first = pending.begin({ kind: "set_hidden", segmentIds: ["a"], isHidden: true });
    // Same set of rows: readers of the ids are not told.
    pending.begin({ kind: "set_locked", segmentIds: ["a"], isLocked: true });
    pending.settle(first);
    dispose();
    expect(runs).toEqual([0, 1]);
  });
});
