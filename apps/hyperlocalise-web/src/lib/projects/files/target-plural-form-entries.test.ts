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
import "dotenv/config";

import { describe, expect, it } from "vite-plus/test";

import type { ProjectSourceStringEntry } from "@/api/routes/project/project.schema";
import { db } from "@/lib/database/client";

import {
  pluralCategoriesByLocale,
  pluralCategoriesUsedByLocales,
  pluralFormApplies,
  withTargetPluralForms,
} from "./target-plural-form-entries";

const files = (category: string, text: string): ProjectSourceStringEntry => ({
  key: `files.${category}`,
  text,
  context: "Shown in the file list",
  type: "plural",
  maxLength: 40,
  plural: { base: "files.", category },
});

describe("withTargetPluralForms", () => {
  it("adds the forms the target locales use from the other form", () => {
    const entries = [files("one", "%d file"), files("other", "%d files")];
    expect(withTargetPluralForms(entries, new Set(["one", "few", "many"]))).toEqual([
      ...entries,
      {
        key: "files.few",
        text: "%d files",
        context: "Shown in the file list",
        type: "plural",
        maxLength: 40,
        plural: { base: "files.", category: "few", targetOnly: true },
      },
      {
        key: "files.many",
        text: "%d files",
        context: "Shown in the file list",
        type: "plural",
        maxLength: 40,
        plural: { base: "files.", category: "many", targetOnly: true },
      },
    ]);
  });

  it("adds nothing without an other form or when a key is taken", () => {
    const withoutOther = [files("one", "%d file")];
    expect(withTargetPluralForms(withoutOther, new Set(["few"]))).toBe(withoutOther);

    const taken = [
      files("one", "%d file"),
      files("other", "%d files"),
      { key: "files.few", text: "A string", context: null, type: "string" },
    ];
    expect(withTargetPluralForms(taken, new Set(["few"]))).toBe(taken);
  });
});

describe("plural categories by locale", () => {
  it("reads CLDR categories from the database", async () => {
    expect([...(await pluralCategoriesUsedByLocales(db, ["de-DE"]))].sort()).toEqual([
      "one",
      "other",
    ]);
    expect([...(await pluralCategoriesUsedByLocales(db, ["de", "pl_PL"]))].sort()).toEqual([
      "few",
      "many",
      "one",
      "other",
    ]);

    const byLocale = await pluralCategoriesByLocale(db, ["ja", "ru-RU"]);
    expect([...(byLocale.get("ja") ?? [])]).toEqual(["other"]);
    expect([...(byLocale.get("ru-RU") ?? [])].sort()).toEqual(["few", "many", "one", "other"]);
    expect(
      pluralFormApplies({ pluralTargetOnly: true, pluralCategory: "few" }, byLocale.get("ja")),
    ).toBe(false);
    expect(
      pluralFormApplies({ pluralTargetOnly: true, pluralCategory: "few" }, byLocale.get("ru-RU")),
    ).toBe(true);
    expect(
      pluralFormApplies({ pluralTargetOnly: false, pluralCategory: "one" }, byLocale.get("ja")),
    ).toBe(true);
  });
});
