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

describe("hyperlocalise/no-nested-cards", () => {
  it("allows cards next to each other", () => {
    expect(lint("no-nested-cards", `const a = <Grid><Card /><Card /></Grid>;`)).toEqual([]);
  });

  it("reports a card at any depth inside a card", () => {
    expect(
      lint(
        "no-nested-cards",
        `const a = <Card><CardContent>{items.map((item) => <Card key={item} />)}</CardContent></Card>;`,
      ),
    ).toHaveLength(1);
  });
});
