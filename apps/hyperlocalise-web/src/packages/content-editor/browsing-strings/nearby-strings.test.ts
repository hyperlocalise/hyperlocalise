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

import { arrangeNearbyStrings, type NearbyStrings } from "./nearby-strings";

/** What the server answers for these strings of a file, whose strings are "1", "2" and so on. */
function nearbyIn(file: readonly string[], ids: readonly string[]): NearbyStrings {
  return {
    strings: new Map(
      file.map((id) => [
        id,
        { id, key: id, sourceText: id, targetText: "", status: "pending", isHidden: false },
      ]),
    ),
    around: new Map(
      ids.map((id) => {
        const at = file.indexOf(id);
        return [
          id,
          { before: file.slice(Math.max(0, at - 2), at), after: file.slice(at + 1, at + 3) },
        ];
      }),
    ),
  };
}

const FILE = Array.from({ length: 12 }, (_, index) => String(index + 1));

/** The list as people read it: a row as [id], its context as plain ids. */
function read(rows: readonly (readonly string[])[], file = FILE) {
  const arranged = arrangeNearbyStrings(rows, nearbyIn(file, rows.flat()));
  return rows.flatMap((ids, index) => [
    ...arranged[index]!.before.map(({ id }) => id),
    `[${ids.join("+")}]`,
    ...arranged[index]!.after.map(({ id }) => id),
  ]);
}

describe("arrangeNearbyStrings", () => {
  it("shows two strings before and two after", () => {
    expect(read([["5"]])).toEqual(["3", "4", "[5]", "6", "7"]);
    expect(read([["1"], ["12"]])).toEqual(["[1]", "2", "3", "10", "11", "[12]"]);
  });

  it("never shows a string twice between two rows, or a row as context of the next", () => {
    expect(read([["3"], ["4"]])).toEqual(["1", "2", "[3]", "[4]", "5", "6"]);
    expect(read([["3"], ["5"]])).toEqual(["1", "2", "[3]", "4", "[5]", "6", "7"]);
    expect(read([["3"], ["6"]])).toEqual(["1", "2", "[3]", "4", "5", "[6]", "7", "8"]);
    expect(read([["3"], ["7"]])).toEqual(["1", "2", "[3]", "4", "5", "6", "[7]", "8", "9"]);
  });

  it("keeps the order of the file around each row of a list in another order", () => {
    expect(read([["9"], ["2"]])).toEqual(["7", "8", "[9]", "10", "11", "1", "[2]", "3", "4"]);
  });

  it("goes around all forms of a plural", () => {
    expect(read([["4", "5", "6"]])).toEqual(["2", "3", "[4+5+6]", "7", "8"]);
    // The forms may be in another order in the file.
    expect(read([["5", "4"]])).toEqual(["2", "3", "[5+4]", "6", "7"]);
  });

  it("shows nothing until the strings are known", () => {
    expect(arrangeNearbyStrings([["1"]], undefined)).toEqual([]);
    const other = arrangeNearbyStrings([["1"], ["5"]], nearbyIn(FILE, ["5"]));
    expect(other[0]).toEqual({ before: [], after: [] });
    expect(other[1]!.before).toHaveLength(2);
  });
});
