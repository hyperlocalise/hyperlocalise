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
export const DEFAULT_QA_STATUS_FILTER = "open";
import { describe, expect, it } from "vite-plus/test";

import { QaSearchStore } from "./qa-search-store";

describe("QaSearchStore", () => {
  it("searches by the trimmed text once it is committed", () => {
    const search = new QaSearchStore();
    search.setDraft(" pay now ");
    expect(search.text).toBe("");
    expect(search.isWaiting).toBe(true);

    search.commit();
    expect(search.text).toBe("pay now");
    expect(search.draft).toBe(" pay now ");
    expect(search.isWaiting).toBe(false);
  });

  it("stops searching as soon as the field is empty", () => {
    const search = new QaSearchStore();
    search.setDraft("pay");
    search.commit();
    search.setDraft("");
    expect(search.text).toBe("");
    expect(search.isWaiting).toBe(false);
  });

  it("clears the field and the search", () => {
    const search = new QaSearchStore();
    search.setDraft("pay");
    search.commit();
    search.clear();
    expect([search.draft, search.text]).toEqual(["", ""]);
  });
});
