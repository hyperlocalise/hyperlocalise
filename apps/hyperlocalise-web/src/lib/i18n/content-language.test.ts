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
import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vite-plus/test";

import { contentLang, LARGER_TEXT_LANGUAGES, needsLargerText } from "./content-language";

describe("contentLang", () => {
  it("writes the codes in files the way browsers read them", () => {
    expect(contentLang("de-DE")).toBe("de-DE");
    expect(contentLang("zh_Hant_TW")).toBe("zh-Hant-TW");
    expect(contentLang("pt-rBR")).toBe("pt-BR");
  });

  it("says that a language is unknown", () => {
    expect(contentLang(null)).toBe("");
    expect(contentLang(undefined)).toBe("");
  });
});

describe("needsLargerText", () => {
  it("goes by the language, not the country", () => {
    expect(needsLargerText("th-TH")).toBe(true);
    expect(needsLargerText("ZH_CN")).toBe(true);
    expect(needsLargerText("de-DE")).toBe(false);
    expect(needsLargerText("ru")).toBe(false);
    expect(needsLargerText(null)).toBe(false);
  });

  it("knows the same languages as the stylesheet", () => {
    const css = readFileSync(path.join(process.cwd(), "src/app/globals.css"), "utf8");
    const variant = css.match(/@custom-variant larger-text \{([^@]*)@slot/u)?.[1] ?? "";
    const languages = [...variant.matchAll(/:lang\((\w+)\)/gu)].map((match) => match[1]);
    expect(languages).toEqual([...LARGER_TEXT_LANGUAGES]);
  });
});
