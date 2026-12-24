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

const rule = "no-hand-made-scroll-list";

describe("hyperlocalise/no-hand-made-scroll-list", () => {
  it.each([
    `<div className="flex max-h-44 flex-col overflow-y-auto" />`,
    `<div className="max-h-72 overflow-auto" />`,
    `<aside className={cn("overflow-y-auto max-lg:max-h-[50dvh]", !open && "lg:hidden")} />`,
    `<aside className="xl:max-h-[calc(100dvh-2.5rem)] xl:overflow-y-auto" />`,
  ])("reports %s", (code) => {
    expect(lint(rule, `const a = ${code};`)).toHaveLength(1);
  });

  it.each([
    `<ScrollArea maxHeight="medium" />`,
    `<div className="min-h-0 flex-1 overflow-y-auto" />`,
    `<div className="max-h-72 overflow-hidden" />`,
    `<div className="max-h-72 overflow-x-auto" />`,
    `<div className="max-h-none overflow-y-auto" />`,
    `<pre className="max-h-80 overflow-auto" />`,
    `<div className="max-h-80 overflow-auto font-mono" />`,
    `<EditorContent className="max-h-80 resize-y overflow-auto" />`,
  ])("allows %s", (code) => {
    expect(lint(rule, `const a = ${code};`)).toEqual([]);
  });
});
