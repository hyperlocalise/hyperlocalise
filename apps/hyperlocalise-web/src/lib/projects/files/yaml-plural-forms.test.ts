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

import type { ProjectSourceStringEntry } from "@/api/routes/project/project.schema";

import { withYamlPluralForms } from "./yaml-plural-forms";

const strings = (...keys: string[]): ProjectSourceStringEntry[] =>
  keys.map((key) => ({ key, text: key, context: null, type: "string" }));

const pluralKeys = (...keys: string[]) =>
  withYamlPluralForms(strings(...keys)).flatMap((entry) => (entry.plural ? [entry.key] : []));

describe("withYamlPluralForms", () => {
  it("marks the forms of a Rails plural", () => {
    expect(withYamlPluralForms(strings("en.title", "en.files.one", "en.files.other"))).toEqual([
      { key: "en.title", text: "en.title", context: null, type: "string" },
      {
        key: "en.files.one",
        text: "en.files.one",
        context: null,
        type: "plural",
        plural: { base: "en.files.", category: "one" },
      },
      {
        key: "en.files.other",
        text: "en.files.other",
        context: null,
        type: "plural",
        plural: { base: "en.files.", category: "other" },
      },
    ]);
  });

  it("marks a plural beside other strings of its parent, and one in a list", () => {
    expect(pluralKeys("en.a.title", "en.a.b.zero", "en.a.b.other")).toEqual([
      "en.a.b.zero",
      "en.a.b.other",
    ]);
    expect(pluralKeys("list[0].one", "list[0].other")).toEqual(["list[0].one", "list[0].other"]);
  });

  it.each([
    ["another key", ["en.size.one", "en.size.other", "en.size.small"]],
    ["a nested value", ["en.size.one", "en.size.other.title"]],
    ["a nested value beside both forms", ["en.size.one", "en.size.other", "en.size.few.title"]],
    ["a list", ["en.size.one", "en.size.other", "en.size.many[0]"]],
    ["no other form", ["en.size.one", "en.size.two"]],
    ["only the other form", ["en.size.other"]],
    ["no parent", ["one", "other"]],
  ])("leaves a mapping with %s as plain strings", (_name, keys) => {
    expect(pluralKeys(...keys)).toEqual([]);
  });
});
