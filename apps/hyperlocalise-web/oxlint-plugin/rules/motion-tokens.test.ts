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

describe("hyperlocalise/motion-tokens", () => {
  it.each([
    '<a className="duration-enter ease-out-quint transition-colors" />;',
    '<a className="duration-75" />;',
    "<a onClick={() => a.scrollTo({ behavior: preferredScrollBehavior() })} />;",
  ])("allows the tokens: %s", (source) => {
    expect(lint("motion-tokens", source)).toEqual([]);
  });

  it.each([
    '<a className="ease-in" />;',
    '<a className="transition-all" />;',
    '<a className="duration-300" />;',
    '<a className="motion-safe:animate-spin" />;',
    '<a className="animate-pulse" />;',
    '<a onClick={() => a.scrollTo({ behavior: "smooth" })} />;',
  ])("reports timing and loaders of our own: %s", (source) => {
    expect(lint("motion-tokens", source)).toHaveLength(1);
  });
});
