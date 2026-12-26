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

import { readMemoryAddressFilters } from "./memory-list-url-state";

describe("readMemoryAddressFilters", () => {
  it("reads the filters and ignores everything else in the address", () => {
    expect(
      readMemoryAddressFilters(
        new URLSearchParams("source=native&provider=crowdin&sync=stale&create=1"),
      ),
    ).toEqual({ sourceFilter: "native", providerFilter: "crowdin", syncFilter: "stale" });
  });

  it("treats missing and unknown values as all", () => {
    const all = { sourceFilter: "all", providerFilter: "all", syncFilter: "all" };

    expect(readMemoryAddressFilters(new URLSearchParams())).toEqual(all);
    expect(
      readMemoryAddressFilters(new URLSearchParams("source=bogus&provider=memoq&sync=done")),
    ).toEqual(all);
  });
});
