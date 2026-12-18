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

import { keyPluralFormFindings, keyPluralFormTokens } from "./content-editor-key-plural-forms";

const form = (id: string, sourceText: string, targetText: string) => ({
  id,
  sourceText,
  targetText,
});

describe("keyPluralFormFindings", () => {
  it("flags nothing while every form is untranslated", () => {
    expect(
      keyPluralFormFindings([form("one", "%d file", ""), form("other", "%d files", "")]),
    ).toEqual({ one: [], other: [] });
  });

  it("flags empty forms and lost placeholders once one form has text", () => {
    expect(
      keyPluralFormFindings([
        form("one", "%d file for %1$s", "%d plik"),
        form("few", "%d files", ""),
        form("other", "%d files <b>{name}</b>", "%d plików <b>{name}</b>"),
      ]),
    ).toEqual({
      one: [{ kind: "missing-token", token: "%1$s" }],
      few: [{ kind: "empty" }],
      other: [],
    });
  });
});

describe("keyPluralFormTokens", () => {
  it("finds printf, ICU and tag placeholders", () => {
    expect(keyPluralFormTokens("%d of %2$s in {folder} <b>now</b>")).toEqual([
      "%d",
      "%2$s",
      "{folder}",
      "<b>",
      "</b>",
    ]);
  });
});
