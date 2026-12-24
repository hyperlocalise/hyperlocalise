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

import { matchTmsLanguage } from "./match-tms-language";

describe("matchTmsLanguage", () => {
  it.each([
    ["fr-FR", ["fr", "de"], "fr"],
    ["fr", ["fr-FR", "de-DE"], "fr-FR"],
    ["fr_fr", ["fr-FR", "fr-CA"], "fr-FR"],
    ["zh-Hant", ["zh-CN", "zh-TW"], "zh-TW"],
    ["zh-TW", ["zh"], null],
    ["pt-BR", ["pt-PT"], null],
    // Two regions fit, and only a person knows which one is meant.
    ["es", ["es-ES", "es-MX"], null],
    ["not a code", ["fr"], null],
  ])("%s of %j is %s", (code, available, expected) => {
    expect(matchTmsLanguage(code, available)).toBe(expected);
  });
});
