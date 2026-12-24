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

describe("hyperlocalise/one-changed-text", () => {
  it("allows ChangedText and text crossed out for another reason", () => {
    expect(
      lint(
        "one-changed-text",
        `const change = <ChangedText before={before} after={after} />;
        const solved = <Text decoration="line-through">{finding}</Text>;`,
      ),
    ).toEqual([]);
  });

  it("reports hand-made marks", () => {
    expect(
      lint("one-changed-text", `const change = <p><del>{before}</del><ins>{after}</ins></p>;`),
    ).toHaveLength(2);
  });
});
