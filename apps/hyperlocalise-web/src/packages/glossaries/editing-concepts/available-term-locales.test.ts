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

import { availableTermLocales } from "./available-term-locales";

describe("availableTermLocales", () => {
  it("keeps the source locale and occupied locales selectable for synonyms", () => {
    const locales = availableTermLocales(["en", "vi-VN", "fr-FR"]);

    expect(locales).toEqual(["en", "vi-VN", "fr-FR"]);
    expect(locales).toContain("en");
  });

  it("offers the full common locale list by default", () => {
    expect(availableTermLocales()).toEqual(COMMON_LOCALES);
  });
});
