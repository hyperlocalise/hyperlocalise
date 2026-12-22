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

import { scoreSearchItem } from "./command-search";

describe("scoreSearchItem", () => {
  it("ranks a match at the start of the text above one inside a word", () => {
    const english = scoreSearchItem({ label: "English" }, "en");
    const armenian = scoreSearchItem({ label: "Armenian" }, "en");
    expect(armenian).toBeGreaterThan(0);
    expect(english).toBeGreaterThan(armenian);
  });

  it("hides text that only holds the letters apart", () => {
    expect(scoreSearchItem({ label: "Esperanto" }, "en")).toBe(0);
  });

  it("ignores case, accents and the order of the words", () => {
    expect(scoreSearchItem({ label: "Zoë Müller" }, "zoe mu")).toBeGreaterThan(0);
    expect(scoreSearchItem({ label: "Anna Lee" }, "lee anna")).toBeGreaterThan(0);
    expect(scoreSearchItem({ label: "Anna Lee" }, "lee bob")).toBe(0);
  });

  it("finds a row by a keyword, below the same match in its text", () => {
    const keyword = scoreSearchItem({ label: "Main site", keywords: ["github"] }, "git");
    expect(keyword).toBeGreaterThan(0);
    expect(scoreSearchItem({ label: "github" }, "git")).toBeGreaterThan(keyword);
  });
});
