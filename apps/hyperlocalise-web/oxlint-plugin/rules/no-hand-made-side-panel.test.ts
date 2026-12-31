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

const rule = "no-hand-made-side-panel";

describe("hyperlocalise/no-hand-made-side-panel", () => {
  it.each([
    'const a = <aside className="w-80 border-s border-border" />;',
    'const a = <aside className={cn("min-h-0 lg:border-s", b)} />;',
    'const a = <aside className="fixed inset-y-0 end-0" />;',
  ])("reports %s", (source) => {
    expect(lint(rule, source)).toHaveLength(1);
  });

  it.each([
    'const a = <aside className="rounded-lg bg-muted-faint p-4" />;',
    "const a = <aside aria-label={b} />;",
    'const a = <div className="border-s ps-4" />;',
    'const a = <SidePanel label="Details" open onClose={b} />;',
  ])("allows %s", (source) => {
    expect(lint(rule, source)).toEqual([]);
  });
});
