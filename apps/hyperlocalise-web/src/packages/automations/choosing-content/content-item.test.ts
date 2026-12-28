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

import { withSelectedItems } from "./content-item";

const listed = [{ id: "1", name: "Welcome" }];

describe("withSelectedItems", () => {
  it("adds selected items the service no longer lists, by their id", () => {
    expect(withSelectedItems(listed, ["1", "gone"])).toEqual([
      { id: "1", name: "Welcome" },
      { id: "gone", name: "gone" },
    ]);
  });

  it("leaves out the items to skip", () => {
    expect(withSelectedItems(listed, ["14"], new Set(["14"]))).toEqual(listed);
  });
});
