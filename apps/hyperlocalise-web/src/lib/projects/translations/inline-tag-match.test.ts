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

import { inlineTagsMatch } from "./inline-tag-match";

const open = "\x1eHLHTPH_0A1B2C3D4E5F_0\x1f";
const close = "\x1eHLHTPH_9F8E7D6C5B4A_1\x1f";

describe("inlineTagsMatch", () => {
  it("accepts text without tags and tags in another order", () => {
    expect(inlineTagsMatch("plain", "simple")).toBe(true);
    expect(inlineTagsMatch(`a${open}b${close}`, `${close}x${open}`)).toBe(true);
  });

  it("rejects a missing, repeated or added tag", () => {
    expect(inlineTagsMatch(`a${open}b${close}`, `a${open}b`)).toBe(false);
    expect(inlineTagsMatch(`a${open}b${close}`, `a${open}${open}b${close}`)).toBe(false);
    expect(inlineTagsMatch("plain", `with ${open}`)).toBe(false);
    expect(inlineTagsMatch(`a${open}`, "a{HLHTPH_0A1B2C3D4E5F_0}")).toBe(false);
  });
});
