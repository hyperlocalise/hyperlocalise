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

import { COMMON_LOCALES } from "@/lib/i18n/locales";

import { memoryLocaleOptions } from "./memory-locale-options";

describe("memoryLocaleOptions", () => {
  it("has the common locales and those of the memory, each once", () => {
    const options = memoryLocaleOptions(["vi-VN", "en-us", "sw-KE", "", null, undefined]);

    expect(options).toEqual(expect.arrayContaining([...COMMON_LOCALES, "vi-VN", "sw-KE"]));
    expect(options.filter((locale) => locale.toLowerCase() === "en-us")).toEqual(["en-US"]);
    expect(options).not.toContain("ja");
  });
});
