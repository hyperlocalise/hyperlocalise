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

import { uxAuditLocaleOf, uxAuditMarkets } from "./markets";

describe("uxAuditMarkets", () => {
  it("covers the world, with a name and a language for each market", () => {
    const markets = uxAuditMarkets("en");
    expect(markets.length).toBeGreaterThan(230);
    expect(new Set(markets.map(({ id }) => id)).size).toBe(markets.length);
    expect(markets.filter(({ id, name }) => name === id)).toEqual([]);
    expect(markets.filter(({ languages }) => languages[0] === "und")).toEqual([]);
  });

  it("names markets in the reader's language, and asks sites for the visitor's", () => {
    expect(uxAuditMarkets("de").find(({ id }) => id === "JP")?.name).toBe("Japan");
    expect(uxAuditMarkets("vi").find(({ id }) => id === "JP")?.name).toBe("Nhật Bản");
    expect(["JP", "VN", "BR", "TW", "IN"].map(uxAuditLocaleOf)).toEqual([
      "ja-JP",
      "vi-VN",
      "pt-BR",
      "zh-TW",
      "en-IN",
    ]);
  });
});
