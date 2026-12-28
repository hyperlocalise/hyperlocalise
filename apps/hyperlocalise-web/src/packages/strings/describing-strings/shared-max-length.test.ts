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

import { sharedMaxLength } from "./shared-max-length";

describe("sharedMaxLength", () => {
  it("is the limit that every string has", () => {
    expect(sharedMaxLength([{ maxLength: 24 }, { maxLength: 24, otherCopiesMaxLength: 24 }])).toBe(
      24,
    );
  });

  it.each([
    ["no strings", []],
    ["no limit", [{}, { maxLength: null }]],
    ["different limits", [{ maxLength: 24 }, { maxLength: 30 }]],
    ["a string without one", [{ maxLength: 24 }, {}]],
    ["copies with another limit", [{ maxLength: 24, otherCopiesMaxLength: 12 }]],
  ])("is null for %s", (_case, strings) => {
    expect(sharedMaxLength(strings)).toBeNull();
  });
});
