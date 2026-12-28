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

const rule = "no-hover-only";

describe("hyperlocalise/no-hover-only", () => {
  it.each([
    'const a = "opacity-0 group-hover:opacity-100";',
    'const a = <Button className="invisible group-hover/row:visible" />;',
    "const a = `opacity-0 hover:opacity-100 ${b}`;",
  ])("reports %s", (source) => {
    expect(lint(rule, source)).toHaveLength(1);
  });

  it.each([
    'const a = "opacity-0 group-hover:opacity-100 pointer-coarse:opacity-100";',
    'const a = "opacity-0 group-hover:opacity-100 max-md:opacity-100";',
    'const a = "pointer-events-none opacity-0 group-hover:opacity-100";',
    'const a = "opacity-70 hover:opacity-100";',
    'const a = "opacity-0 transition-opacity data-open:opacity-100";',
  ])("allows %s", (source) => {
    expect(lint(rule, source)).toEqual([]);
  });
});
