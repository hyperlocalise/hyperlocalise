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

import type { NotionPage, NotionPropertyValue } from "./client";
import {
  hasLanguageProperty,
  isTranslatedRow,
  newRowProperties,
  rowTexts,
  textProperties,
} from "./row-properties";

const text = (value: string) => [{ plain_text: value }];

function row(properties: Record<string, Omit<NotionPropertyValue, "id">>): NotionPage {
  return {
    id: "tea",
    url: "",
    title: "Tea",
    lastEditedAt: "",
    trashed: false,
    icon: null,
    dataSourceId: "shop",
    properties: Object.fromEntries(
      Object.entries(properties).map(([name, value]) => [name, { id: name, ...value }]),
    ),
  };
}

const language = (name: string) => row({ Language: { type: "select", select: { name } } });

describe("isTranslatedRow", () => {
  it("knows a language by its code, its name and its own name", () => {
    for (const name of ["fr", "FR_fr", "French", "français", "French (France)"]) {
      expect(isTranslatedRow(language(name), "en", ["fr-FR"]), name).toBe(true);
    }
  });

  it("keeps rows in the source language, in another one, or without one", () => {
    for (const name of ["English", "en-US", "Klingon", ""]) {
      expect(isTranslatedRow(language(name), "en-US", ["fr-FR", "en-GB"]), name).toBe(false);
    }
    expect(isTranslatedRow(row({}), "en", ["fr"])).toBe(false);
  });
});

it("translates the texts of a row, but not its language", () => {
  const page = row({
    Summary: { type: "rich_text", rich_text: text("Hot") },
    Empty: { type: "rich_text", rich_text: [] },
    Locale: { type: "rich_text", rich_text: text("en") },
    Stage: { type: "select", select: { name: "Live" } },
  });
  expect(rowTexts(page)).toEqual([{ name: "Summary", text: "Hot" }]);
});

describe("newRowProperties", () => {
  it("starts with the values of the source row, and says which language it is in", () => {
    const source = row({
      Name: { type: "title", title: text("Tea") },
      Price: { type: "number", number: 0 },
      Tags: { type: "multi_select", multi_select: [{ name: "Drinks" }] },
      Made: { type: "created_time" },
      Language: { type: "select", select: { name: "English" } },
    });
    const schema = {
      Language: { id: "l", type: "select", select: { options: [{ name: "French" }] } },
      "Translation of": { id: "t", type: "relation" },
    };
    expect(hasLanguageProperty(schema)).toBe(true);
    expect(newRowProperties({ source, schema, locale: "fr-FR" })).toEqual({
      Price: { number: 0 },
      Tags: { multi_select: [{ name: "Drinks" }] },
      Language: { select: { name: "French" } },
      "Translation of": { relation: [{ id: "tea" }] },
    });
    expect(newRowProperties({ source, schema, locale: "ja-JP" }).Language).toEqual({
      select: { name: "ja-JP" },
    });
  });
});

it("writes the title under the name that the database gives it", () => {
  const page = row({ Name: { type: "title", title: [] } });
  const written = textProperties(page, { title: "Thé", properties: [{ name: "Note", text: "" }] });
  expect(Object.keys(written)).toEqual(["Name", "Note"]);
  expect(Object.keys(textProperties(row({}), { title: "Thé", properties: [] }))).toEqual(["title"]);
});
