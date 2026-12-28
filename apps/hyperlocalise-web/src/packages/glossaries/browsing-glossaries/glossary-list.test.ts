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

import { createGlossaryListRow } from "./glossaries.fixture";
import { mergeGlossaryPages, sortGlossaryRows } from "./glossary-list";

describe("glossary-list", () => {
  it("merges Workspace and TMS glossaries in one order, with unknown times last", () => {
    const row = (name: string, updatedAtIso: string | null) =>
      createGlossaryListRow({ id: name, name, updatedAtIso });
    const rows = [
      row("Live", null),
      row("Old", "2026-01-01T00:00:00Z"),
      row("New", "2026-02-01T00:00:00Z"),
    ];
    const names = (sort: Parameters<typeof sortGlossaryRows>[1]) =>
      sortGlossaryRows(rows, sort).map(({ name }) => name);

    expect(names("updated_desc")).toEqual(["New", "Old", "Live"]);
    expect(names("updated_asc")).toEqual(["Old", "New", "Live"]);
    expect(names("name_asc")).toEqual(["Live", "New", "Old"]);
  });

  it("only adds rows to the end as more pages load", () => {
    const row = (name: string) => createGlossaryListRow({ id: name, name });
    const lists = [
      ["Ads", "Brand", "Checkout", "Zones"].map(row),
      ["Apps", "Menu", "Pricing"].map(row),
    ];
    const loaded = [1, 1];
    let shown: string[] = [];
    for (let step = 0; step < 10; step += 1) {
      const { rows, nextList } = mergeGlossaryPages(
        lists.map((rows, index) => ({
          rows: rows.slice(0, loaded[index]),
          hasMore: loaded[index]! < rows.length,
        })),
        "name_asc",
      );
      const names = rows.map(({ name }) => name);
      expect(names.slice(0, shown.length)).toEqual(shown);
      shown = names;
      if (nextList === null) break;
      loaded[nextList]! += 1;
    }
    expect(shown).toEqual(["Ads", "Apps", "Brand", "Checkout", "Menu", "Pricing", "Zones"]);
  });

  it("holds back equal rows of a later list", () => {
    const [first, second] = ["a", "b"].map((id) => createGlossaryListRow({ id, name: "Terms" }));
    const lists = [
      { rows: [first!], hasMore: true },
      { rows: [second!], hasMore: false },
    ];
    expect(mergeGlossaryPages(lists, "name_asc")).toEqual({ rows: [first], nextList: 0 });
  });

  it("shows the loaded rows when filters leave nothing of a page", () => {
    const rows = [createGlossaryListRow({ id: "a", name: "Ads" })];
    expect(
      mergeGlossaryPages(
        [
          { rows, hasMore: false },
          { rows: [], hasMore: true },
        ],
        "name_asc",
      ),
    ).toEqual({ rows, nextList: 1 });
  });
});
