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

import { orderInGroup } from "./column-order";

describe("orderInGroup", () => {
  it("leaves the other group where it is", () => {
    expect(
      orderInGroup(["priority", "context", "sprint", "component"], ["component", "sprint"]),
    ).toEqual(["priority", "context", "component", "sprint"]);
  });

  it("uses the places the group has among the others", () => {
    expect(
      orderInGroup(["priority", "sprint", "context", "component"], ["component", "sprint"]),
    ).toEqual(["priority", "component", "context", "sprint"]);
  });

  it("leaves a column that was just removed in its place", () => {
    expect(orderInGroup(["a", "gone", "b"], ["b", "a"])).toEqual(["b", "gone", "a"]);
  });
});
