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

import { isIterableLocalizedCopyName } from "./localized-copy";

describe("isIterableLocalizedCopyName", () => {
  it.each([
    ["HL Welcome (localized)", true],
    ["HL Ticket ready (localized in-app 42)", true],
    ["HL Ticket ready (localized in-app)", true],
    ["Welcome (localized)", false],
    ["HL Welcome", false],
  ])("%s", (name, expected) => {
    expect(isIterableLocalizedCopyName(name)).toBe(expected);
  });
});
