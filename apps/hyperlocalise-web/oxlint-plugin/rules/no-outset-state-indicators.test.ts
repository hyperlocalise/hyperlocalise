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

describe("hyperlocalise/no-outset-state-indicators", () => {
  it("allows inset rings, inward outlines and rings that mark no state", () => {
    expect(
      lint(
        "no-outset-state-indicators",
        `const a = <button className="focus-visible:ring-2 focus-visible:ring-inset" />;
        const b = <div className={cn("focus-visible:outline-4", "focus-visible:-outline-offset-4")} />;
        const c = <div className="ring-1 ring-border" />;`,
      ),
    ).toEqual([]);
  });

  it("reports a positive outline offset", () => {
    expect(
      lint("no-outset-state-indicators", `const a = <button className="outline-offset-2" />;`),
    ).toHaveLength(1);
  });

  it("reports a focus ring that is not inset", () => {
    expect(
      lint(
        "no-outset-state-indicators",
        `const a = <button className="focus-visible:ring-2 focus-visible:ring-primary" />;`,
      ),
    ).toHaveLength(1);
  });
});
