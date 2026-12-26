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

const rule = "require-centered-scroll-gutter";

describe("hyperlocalise/require-centered-scroll-gutter", () => {
  it("allows scrollers that reserve the gutter, hide the scrollbar or do not center", () => {
    expect(
      lint(
        rule,
        `const a = <div className="flex justify-center overflow-y-auto scrollbar-gutter-both" />;
         const b = <div className="overflow-y-auto scrollbar-gutter-stable"><div className="mx-auto" /></div>;
         const c = <div className="flex justify-center overflow-y-auto [scrollbar-width:none]" />;
         const d = <div className="overflow-y-auto"><div className="px-4" /></div>;`,
      ),
    ).toEqual([]);
  });

  it("reports a scroller that centers its row or column", () => {
    expect(
      lint(
        rule,
        `const a = <div className="flex justify-center overflow-y-auto" />;
         const b = <div className="flex flex-col items-center overflow-y-auto" />;`,
      ),
    ).toHaveLength(2);
  });

  it("reports a scroller whose child centers itself with mx-auto", () => {
    expect(
      lint(
        rule,
        `const a = <div className="overflow-y-auto"><div className="mx-auto max-w-3xl" /></div>;`,
      ),
    ).toHaveLength(1);
  });
});
