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

import { DEFAULT_GALLERY_QUERY } from "@/packages/screenshots/describing-screenshots/gallery";

import { screenshotsViewFormat } from "./screenshots-view-format";

const shop = screenshotsViewFormat("shop");
const defaults = DEFAULT_GALLERY_QUERY;

describe("screenshotsViewFormat", () => {
  it("saves nothing for an unfiltered list, and reads back what it saved", () => {
    expect(shop.write(defaults)).toEqual({});
    const state = {
      ...defaults,
      search: "cart",
      kind: "video",
      sort: "name",
      filter: "needs_fix",
    } as const;
    const saved = shop.write({ ...state, search: " cart " });
    expect(saved).toEqual({ search: "cart", kind: "video", sort: "name", filter: "needs_fix" });
    expect(shop.read(saved)).toEqual(state);
  });

  it("ignores values the list doesn't know", () => {
    expect(shop.read({ sort: "gone", kind: "gif", filter: 7, source: "fax", later: true })).toEqual(
      defaults,
    );
  });

  it("shows a view of a file only in the file's project", () => {
    const saved = shop.write({ ...defaults, sourcePath: "locales/en.json" });
    expect(shop.read(saved)).toMatchObject({ sourcePath: "locales/en.json" });
    expect(screenshotsViewFormat("manual").read(saved)).toBeNull();
  });
});
