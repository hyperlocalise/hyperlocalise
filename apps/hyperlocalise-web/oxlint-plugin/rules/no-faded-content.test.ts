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

describe("hyperlocalise/no-faded-content", () => {
  it.each([
    '<a className="opacity-0 group-hover:opacity-100" />;',
    '<a className="hover:opacity-80 disabled:opacity-50" />;',
    '<a className="opacity-90 mix-blend-overlay" />;',
  ])("allows fades that are motion, and textures: %s", (source) => {
    expect(lint("no-faded-content", source)).toEqual([]);
  });

  it.each([
    '<a className="opacity-60" />;',
    '<a className={cn("p-2", disabled && "opacity-50")} />;',
    '<a className="opacity-[0.4]" />;',
  ])("reports content that stays faded: %s", (source) => {
    expect(lint("no-faded-content", source)).toHaveLength(1);
  });
});
