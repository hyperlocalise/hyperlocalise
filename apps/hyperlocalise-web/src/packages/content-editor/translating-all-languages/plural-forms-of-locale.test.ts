"use client";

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

import type { ContentEditorSegment } from "@/packages/strings/describing-strings/string-types";

import { keyPluralFormsForLocale } from "./plural-forms-of-locale";

const forms = ["one", "few", "many", "other"].map((category): ContentEditorSegment => ({
  id: `files-${category}`,
  key: `files.${category}`,
  index: 1,
  sourceText: "%d files",
  targetText: "",
  sourceLocale: "en",
  targetLocale: "pl-PL",
  status: "pending",
  pluralBase: "files",
  pluralCategory: category,
}));

describe("keyPluralFormsForLocale", () => {
  it("keeps the source file's forms and the forms the language uses", () => {
    const ids = (locale: string) =>
      keyPluralFormsForLocale(forms, locale, "en").map((entry) => entry.pluralCategory);
    expect(ids("pl-PL")).toEqual(["one", "few", "many", "other"]);
    // German never selects few or many; Japanese still has the file's one form.
    expect(ids("de-DE")).toEqual(["one", "other"]);
    expect(ids("ja-JP")).toEqual(["one", "other"]);
  });
});
