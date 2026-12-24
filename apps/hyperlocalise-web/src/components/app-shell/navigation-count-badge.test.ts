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

import { formatNavigationCount } from "./navigation-count-badge";

describe("formatNavigationCount", () => {
  it("hides the badge when there are no unread items", () => {
    expect(formatNavigationCount(0)).toBeNull();
    expect(formatNavigationCount(-1)).toBeNull();
  });

  it("shows exact counts from 1 through 9", () => {
    expect(formatNavigationCount(1)).toBe("1");
    expect(formatNavigationCount(9)).toBe("9");
  });

  it("caps counts above 9 as 9+", () => {
    expect(formatNavigationCount(10)).toBe("9+");
    expect(formatNavigationCount(99)).toBe("9+");
  });
});
