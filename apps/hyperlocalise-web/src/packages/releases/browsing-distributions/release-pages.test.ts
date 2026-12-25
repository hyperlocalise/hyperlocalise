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

import { paginate } from "./release-pages";

describe("paginate", () => {
  const items = Array.from({ length: 45 }, (_, index) => index);

  it("returns the requested page and its range", () => {
    expect(paginate(items, 2, 20)).toMatchObject({
      items: items.slice(20, 40),
      page: 2,
      pageCount: 3,
      start: 21,
      end: 40,
      total: 45,
    });
  });

  it("clamps out-of-range pages", () => {
    expect(paginate(items, 9, 20).page).toBe(3);
    expect(paginate(items, 0, 20).page).toBe(1);
    expect(paginate([], 4, 20)).toMatchObject({
      items: [],
      page: 1,
      pageCount: 1,
      start: 0,
      end: 0,
    });
  });
});
