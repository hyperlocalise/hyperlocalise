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

const rule = "no-name-without-role";

describe("hyperlocalise/no-name-without-role", () => {
  it("allows a name on an element with a role", () => {
    expect(
      lint(
        rule,
        `const a = <div role="group" aria-label={label} />;
         const b = <Box role={role} aria-labelledby={id} />;
         const c = <Text tagName="h2" aria-label={label} />;
         const d = <Box render={<nav />} aria-label={label} />;
         const e = <section aria-label={label} />;`,
      ),
    ).toEqual([]);
  });

  it("allows elements that may get a role from elsewhere, and elements without a name", () => {
    expect(
      lint(
        rule,
        `const a = <div {...props} aria-label={label} />;
         const b = <Avatar aria-label={label} />;
         const c = <div aria-describedby={id} />;`,
      ),
    ).toEqual([]);
  });

  it("reports a name on an element without a role", () => {
    expect(
      lint(
        rule,
        `const a = <div aria-label={label} />;
         const b = <Box aria-labelledby={id} />;
         const c = <Text tagName="span" aria-label={label}>3</Text>;
         const d = <Skeleton aria-label={label} />;`,
      ),
    ).toHaveLength(4);
  });
});
