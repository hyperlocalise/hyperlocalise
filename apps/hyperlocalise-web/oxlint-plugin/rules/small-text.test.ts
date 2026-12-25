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

describe("hyperlocalise/small-text", () => {
  it.each([
    '<a className="text-xs" />;',
    '<a className="rounded-full px-1 text-2xs" />;',
    '<a className="font-mono text-2xs" />;',
    '<a className="size-5 text-2xs" />;',
    '<a className="text-[0px]" />;',
  ])("allows badges, initials, keys and code: %s", (source) => {
    expect(lint("small-text", source)).toEqual([]);
  });

  it.each(['<a className="text-2xs text-muted-foreground" />;', '<a className="text-[11px]" />;'])(
    "reports 11px labels: %s",
    (source) => {
      expect(lint("small-text", source)).toHaveLength(1);
    },
  );
});
