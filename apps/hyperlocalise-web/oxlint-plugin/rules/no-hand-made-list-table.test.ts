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

const rule = "no-hand-made-list-table";

describe("hyperlocalise/no-hand-made-list-table", () => {
  it("reports a list that writes its own headings", () => {
    const code = `const a = <Table stackBelow="small"><TableHead>Name</TableHead></Table>;`;
    expect(lint(rule, code)).toHaveLength(1);
  });

  it.each([
    // The shared list.
    "<ListTable columns={columns} />",
    // Figures that people compare keep their columns.
    "<Table stickyFirstColumn><TableHead>Words</TableHead></Table>",
    // The parts of the shared table, for a list that needs its own rows.
    '<Table stackBelow="small"><TableColumnHead /><TableHead hideLabel /></Table>',
    // Fields one under the other, without headings.
    '<Table stackBelow="small"><TableBody /></Table>',
  ])("allows %s", (jsx) => {
    expect(lint(rule, `const a = ${jsx};`)).toEqual([]);
  });
});
