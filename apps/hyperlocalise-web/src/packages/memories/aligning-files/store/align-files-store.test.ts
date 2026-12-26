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

import { ALIGNED_PAIRS_PAGE_SIZE, AlignFilesStore } from "./align-files-store";

function storeWith(rows: { source: string; target: string; check?: boolean }[]) {
  const store = new AlignFilesStore({ sourceLocale: "en-US", targetLocale: "fr-FR" });
  store.showPairs({
    sourceLocale: "en-US",
    targetLocale: "fr-FR",
    rows: rows.map((row) => ({ check: false, ...row })),
  });
  return store;
}

describe("AlignFilesStore", () => {
  it("needs two files in two different languages", () => {
    const store = new AlignFilesStore({ sourceLocale: "en-US", targetLocale: "" });
    store.setFile("source", new File(["a"], "a.txt"));
    store.setFile("target", new File(["b"], "b.txt"));
    expect(store.canAlign).toBe(false);

    store.setLocale("target", "en-us");
    expect(store.canAlign).toBe(false);
    expect(store.sameLocale).toBe(true);

    store.setLocale("target", "fr-FR");
    expect(store.canAlign).toBe(true);
  });

  it("leaves doubtful and incomplete pairs unselected", () => {
    const store = storeWith([
      { source: "Hello", target: "Bonjour" },
      { source: "Save", target: "Une phrase bien plus longue", check: true },
      { source: "Only here", target: "", check: true },
    ]);
    expect(store.selectedPairs.map((pair) => pair.source)).toEqual(["Hello"]);
    expect(store.checkCount).toBe(2);
  });

  it("selects a pair once it is corrected, and never one with an empty side", () => {
    const store = storeWith([{ source: "Only here", target: "", check: true }]);
    store.setSelected(0, true);
    expect(store.selectedPairs).toEqual([]);

    store.editText(0, "target", "Seulement ici");
    expect(store.selectedPairs).toHaveLength(1);

    store.editText(0, "target", "  ");
    expect(store.selectedPairs).toEqual([]);
  });

  it("joins a pair with the one below it", () => {
    const store = storeWith([
      { source: "First.", target: "Premier. Deuxième." },
      { source: "Second.", target: "" },
      { source: "Third.", target: "Troisième." },
    ]);
    store.mergeWithNext(0);
    expect(store.pairs?.map(({ id, source, target }) => ({ id, source, target }))).toEqual([
      { id: 0, source: "First.\nSecond.", target: "Premier. Deuxième." },
      { id: 2, source: "Third.", target: "Troisième." },
    ]);
    expect(store.canMergeWithNext(2)).toBe(false);
    store.mergeWithNext(2);
    expect(store.pairs).toHaveLength(2);
  });

  it("selects only the pairs that the filter shows", () => {
    const store = storeWith([
      { source: "Hello", target: "Bonjour" },
      { source: "Save", target: "Enregistrer", check: true },
    ]);
    store.setFilter("check");
    store.setAllSelected(true);
    expect(store.selectedPairs).toHaveLength(2);
    store.setAllSelected(false);
    expect(store.selectedPairs.map((pair) => pair.source)).toEqual(["Hello"]);
  });

  it("shows long lists in parts", () => {
    const store = storeWith(
      Array.from({ length: ALIGNED_PAIRS_PAGE_SIZE + 5 }, (_, i) => ({
        source: `s${i}`,
        target: "t",
      })),
    );
    expect(store.visiblePairs).toHaveLength(ALIGNED_PAIRS_PAGE_SIZE);
    store.showMore();
    expect(store.visiblePairs).toHaveLength(ALIGNED_PAIRS_PAGE_SIZE + 5);
    expect(store.selectedPairs).toHaveLength(ALIGNED_PAIRS_PAGE_SIZE + 5);
  });
});
