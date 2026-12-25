"use client";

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

import { DEFAULT_PROJECT_SCREENSHOTS_QUERY } from "./project-screenshots-page-content-view";
import { projectScreenshotsViewFormat } from "./project-screenshots-view-format";

const shop = projectScreenshotsViewFormat("shop");
const defaults = DEFAULT_PROJECT_SCREENSHOTS_QUERY;

describe("projectScreenshotsViewFormat", () => {
  it("saves nothing for an unfiltered list, and reads back what it saved", () => {
    expect(shop.write(defaults)).toEqual({});
    const state = { ...defaults, search: "cart", sort: "name", filter: "unbound" } as const;
    const saved = shop.write({ ...state, search: " cart " });
    expect(saved).toEqual({ search: "cart", sort: "name", filter: "unbound" });
    expect(shop.read(saved)).toEqual(state);
  });

  it("ignores values the list doesn't know", () => {
    expect(shop.read({ sort: "gone", filter: 7, source: "fax", later: true })).toEqual(defaults);
  });

  it("shows a view of a file only in the file's project", () => {
    const saved = shop.write({ ...defaults, sourcePath: "locales/en.json" });
    expect(shop.read(saved)).toMatchObject({ sourcePath: "locales/en.json" });
    expect(projectScreenshotsViewFormat("manual").read(saved)).toBeNull();
  });
});
