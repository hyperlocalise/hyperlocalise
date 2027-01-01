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

import { askWords, findAskMatch } from "./ask-matrix";
import { buildPlatformMatrix } from "./build-compare-matrix";

const { rows, extras } = (() => {
  const matrix = buildPlatformMatrix("en");
  return { rows: matrix.groups.flatMap((group) => group.rows), extras: matrix.extras };
})();

const answer = (question: string) => findAskMatch(question, [...rows, ...extras])?.id ?? null;

describe("findAskMatch", () => {
  it.each([
    ["it should work on a plane", "offline"],
    ["I want to keep our data in Europe", "dataRegion"],
    ["tell me why the AI chose those words", "why"],
    ["drop in a powerpoint", "docs"],
    ["pay linguists by what they changed", "postedit"],
    ["find keywords in Japan", "seo"],
    ["two people in the same file", "live"],
    ["native iOS SDK", "mobileKits"],
    ["stop flagging things that are not errors", "ignore"],
    ["agent that reviews pull requests", "prbot"],
    ["do you have translation memory", "memory"],
    ["glossary", "glossary"],
    ["can we connect github", "github"],
    ["single sign-on with Okta", "signin"],
    ["export our TMX", "takeout"],
    ["find and replace", "replace"],
    ["does it have webhooks", "webhooks"],
    ["give a job to a translator", "tasks"],
    ["search with regex", "regex"],
    ["filter by fuzzy match score", "matchfilter"],
    ["dark mode", "darkmode"],
    ["Adobe InDesign files", "indesign"],
    ["do you connect to Salesforce", "salesforce"],
    ["add another language to a project", "addlang"],
  ])("answers “%s”", (question, id) => {
    expect(answer(question)).toBe(id);
  });

  it("says nothing when nothing fits", () => {
    expect(answer("make me a sandwich")).toBeNull();
    expect(answer("")).toBeNull();
    expect(answer("🦄 !!!")).toBeNull();
  });

  it("matches scripts without spaces by pairs of letters", () => {
    expect(askWords("翻訳メモリ")).toEqual(["翻訳", "訳メ", "メモ", "モリ"]);
    const entries = [
      { id: "memory", askText: "翻訳メモリ" },
      { id: "offline", askText: "オフラインで作業" },
    ];
    expect(findAskMatch("オフラインで使いたい", entries)?.id).toBe("offline");
  });
});
