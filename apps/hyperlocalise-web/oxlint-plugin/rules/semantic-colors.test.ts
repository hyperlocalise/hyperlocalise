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

describe("hyperlocalise/semantic-colors", () => {
  it.each([
    '<a className="bg-success-muted text-foreground hover:bg-accent-muted text-sm/6" />;',
    '<a className="bg-background/90 dark:!text-[var(--shiki-dark)]" />;',
    '<a title="Use red 500 for borders" />;',
  ])("allows tokens, and colors a library brings: %s", (source) => {
    expect(lint("semantic-colors", source)).toEqual([]);
  });

  it.each([
    '<a className="text-gray-700" />;',
    '<a className="hover:bg-[#fafafa]" />;',
    '<a className="dark:bg-card" />;',
    '<a className={cn("p-2", active && "bg-muted/40")} />;',
    '<a className="border-border/60" />;',
    '<a className="bg-primary/10" />;',
    '<a className="text-foreground/60" />;',
  ])("reports colors without a meaning and shades of our own: %s", (source) => {
    expect(lint("semantic-colors", source)).toHaveLength(1);
  });
});
