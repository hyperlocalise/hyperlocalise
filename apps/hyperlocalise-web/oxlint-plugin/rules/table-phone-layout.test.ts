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

const rule = "table-phone-layout";

describe("hyperlocalise/table-phone-layout", () => {
  it.each(["<Table />", '<Table minWidth="large"><TableBody /></Table>'])("reports %s", (jsx) => {
    expect(lint(rule, `const a = ${jsx};`)).toHaveLength(1);
  });

  it.each([
    '<Table stackBelow="small" />',
    "<Table stickyFirstColumn />",
    "<Table {...props} />",
    "<TableBody />",
  ])("allows %s", (jsx) => {
    expect(lint(rule, `const a = ${jsx};`)).toEqual([]);
  });
});
