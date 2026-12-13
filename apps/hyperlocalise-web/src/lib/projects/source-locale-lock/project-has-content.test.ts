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

import { sameLocale } from "./project-has-content";

describe("sameLocale", () => {
  it("treats separator and case variants as the same locale", () => {
    expect(sameLocale("en_US", "en-US")).toBe(true);
    expect(sameLocale("en-us", "en-US")).toBe(true);
    expect(sameLocale(" fr ", "fr")).toBe(true);
  });

  it("tells different locales apart", () => {
    expect(sameLocale("en-US", "en-GB")).toBe(false);
    expect(sameLocale("en", "en-US")).toBe(false);
    expect(sameLocale(null, "en")).toBe(false);
  });
});
