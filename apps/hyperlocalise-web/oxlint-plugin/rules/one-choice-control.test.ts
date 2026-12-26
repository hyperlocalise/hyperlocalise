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

describe("hyperlocalise/one-choice-control", () => {
  it("allows SegmentedControl, and a ToggleGroup that turns on several", () => {
    expect(
      lint(
        "one-choice-control",
        `const a = <SegmentedControl value={filter} onValueChange={setFilter} />;
        const b = <ToggleGroup multiple value={locales} onValueChange={setLocales} />;
        const c = <ToggleGroup value={mode ? [mode] : []} />;
        const d = <ToggleGroup value={[...chosen]} multiple />;`,
      ),
    ).toEqual([]);
  });

  it("reports a ToggleGroup for one choice", () => {
    expect(
      lint("one-choice-control", `const a = <ToggleGroup value={[filter]} size="sm" />;`),
    ).toHaveLength(1);
  });
});
