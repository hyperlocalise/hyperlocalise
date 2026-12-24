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

import { isProjectLocale, PSEUDO_LOCALE_PATTERN, pseudoLocale } from "./pseudo-translation";

describe("pseudo-locales", () => {
  it("are named after the source language, as the CLI does", () => {
    expect(pseudoLocale("en-US")).toBe("en-XC");
    expect(pseudoLocale("pt_BR", "XA")).toBe("pt-XA");
    expect(pseudoLocale(null, "XD")).toBe("en-XD");
    expect(pseudoLocale("fil-PH")).toMatch(PSEUDO_LOCALE_PATTERN);
    for (const locale of ["en", "en-US", "en-XE", "EN-XA", "../en-XA"]) {
      expect(locale).not.toMatch(PSEUDO_LOCALE_PATTERN);
    }
  });

  it("can be a language of the project, however it is written", () => {
    const project = { sourceLocale: "en-US", targetLocales: ["fr-FR", "en_xb"] };
    expect(isProjectLocale(project, "en-XA")).toBe(false);
    expect(isProjectLocale(project, "en-XB")).toBe(true);
  });
});
