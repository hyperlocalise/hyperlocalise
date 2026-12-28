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

import { lint } from "../test/lint.ts";

const rule = "no-hand-made-selection-bar";

describe("hyperlocalise/no-hand-made-selection-bar", () => {
  it.each([
    "{count} selected",
    "{count, number} selected",
    "{count, plural, one {# selected} other {# selected}}",
    "{count, plural, one {# term selected} other {# terms selected}}",
  ])("reports %s", (text) => {
    expect(lint(rule, `const a = { defaultMessage: ${JSON.stringify(text)} };`)).toHaveLength(1);
  });

  it.each([
    "{count} selected · {words}",
    "{count, plural, one {# term} other {# terms}}",
    "Selected",
  ])("allows %s", (text) => {
    expect(lint(rule, `const a = { defaultMessage: ${JSON.stringify(text)} };`)).toEqual([]);
  });
});
