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

const rule = "require-format-locale";

describe("hyperlocalise/require-format-locale", () => {
  it("allows formatting with a locale and reading the device's time zone", () => {
    expect(
      lint(
        rule,
        `const a = value.toLocaleString(intl.locale);
         const b = new Intl.NumberFormat("en-US").format(value);
         const c = new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(date);
         const d = Intl.DateTimeFormat().resolvedOptions().timeZone;
         const e = new Intl.DateTimeFormat(undefined).resolvedOptions().timeZone;`,
      ),
    ).toEqual([]);
  });

  it("reports formatting with no locale", () => {
    expect(
      lint(
        rule,
        `const a = value.toLocaleString();
         const b = date.toLocaleDateString(undefined, { month: "short" });
         const c = date.toLocaleTimeString([]);
         const d = new Intl.NumberFormat().format(value);
         const e = Intl.DateTimeFormat(undefined).format(date);`,
      ),
    ).toHaveLength(5);
  });
});
