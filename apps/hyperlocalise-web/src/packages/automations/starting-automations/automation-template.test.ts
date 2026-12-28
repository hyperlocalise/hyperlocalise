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

import { categoriesOfTemplates } from "./automation-template";

describe("categoriesOfTemplates", () => {
  it("lists each category that has a template once, in the order people see them", () => {
    expect(
      categoriesOfTemplates([
        { categories: ["release"] },
        { categories: ["marketing", "popular"] },
        { categories: ["popular"] },
      ]),
    ).toEqual(["popular", "marketing", "release"]);
    expect(categoriesOfTemplates([])).toEqual([]);
  });
});
