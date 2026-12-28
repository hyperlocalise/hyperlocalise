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

import {
  defaultRepositorySourceFileImportSettings,
  type RepositorySourceFileImportSettings,
} from "@/lib/projects/files/source-file-import-settings-schema";

import {
  chooseAllSheets,
  chooseSheet,
  columnIndex,
  columnLetters,
  importSettingsDraft,
  readImportSettingsDraft,
  skippedSheetsOf,
} from "./import-filters-draft";

const saved = (): RepositorySourceFileImportSettings => ({
  html: {
    excludedElements: ["nav", "footer"],
    excludedAttributes: ["alt"],
    metaNames: ["og:site_name"],
    icuSubfilter: true,
  },
  json: {
    keyPaths: ["messages.**"],
    excludeKeyPaths: ["internal.*"],
    contextFields: ["hint"],
    characterLimitFields: ["room"],
    htmlSubfilter: true,
    icuSubfilter: true,
  },
  excel: {
    firstLineContainsHeader: false,
    columns: { identifier: 0, source: 2, context: null, maxLength: 27, targets: { "fr-FR": 5 } },
    headersFooters: true,
    skippedSheets: ["Notes "],
  },
  office: { altText: true },
});

describe("import settings draft", () => {
  it("writes columns as a spreadsheet does", () => {
    expect([0, 25, 26, 255].map(columnLetters)).toEqual(["A", "Z", "AA", "IV"]);
    expect(["a", " Z ", "AA", "IV"].map(columnIndex)).toEqual([0, 25, 26, 255]);
    expect(["", "3", "IW", "ABC", "É"].map(columnIndex)).toEqual([null, null, null, null, null]);
  });

  it.each(["html", "json", "excel", "office"] as const)("saves what it loaded for %s", (kind) => {
    expect(readImportSettingsDraft(importSettingsDraft(saved()), kind)).toEqual({
      settings: saved(),
      problems: {},
    });
  });

  it("leaves out empty lines", () => {
    const draft = importSettingsDraft(defaultRepositorySourceFileImportSettings());
    draft.lists.keyPaths = "messages.*\n\n  *.text \n";
    expect(readImportSettingsDraft(draft, "json").settings.json.keyPaths).toEqual([
      "messages.*",
      "*.text",
    ]);
  });

  it("names what is wrong, only for this kind of file", () => {
    const draft = importSettingsDraft(defaultRepositorySourceFileImportSettings());
    draft.lists.excludedElements = "aside\n<h1>";
    draft.lists.excludedAttributes = "alt\n".repeat(21);
    draft.lists.contextFields = "x".repeat(65);
    draft.columns.source = "3";
    draft.targets = [{ locale: "de-DE", column: "" }];
    expect(readImportSettingsDraft(draft, "html").problems).toMatchObject({
      excludedElements: { kind: "notAName", name: "<h1>" },
      excludedAttributes: { kind: "tooMany", limit: 20 },
    });
    expect(readImportSettingsDraft(draft, "json").problems.contextFields).toMatchObject({
      kind: "tooLong",
      limit: 64,
    });
    expect(readImportSettingsDraft(draft, "excel").problems).toMatchObject({
      source: { kind: "notAColumn" },
      targets: { kind: "columnMissing", locale: "de-DE" },
    });
  });

  it("chooses sheets, and keeps the names of sheets the file does not have now", () => {
    const sheets = ["App", "Notes ", "Site"];
    const settings = saved();
    settings.excel.skippedSheets = ["Old", "Notes "];
    const draft = chooseSheet(importSettingsDraft(settings), sheets, "App", false);
    expect([...skippedSheetsOf(draft, sheets)]).toEqual(["App", "Notes "]);
    expect(readImportSettingsDraft(draft, "excel", sheets)).toMatchObject({
      settings: { excel: { skippedSheets: ["Old", "Notes ", "App"] } },
      problems: {},
    });
    const all = chooseAllSheets(draft, sheets, true);
    expect(readImportSettingsDraft(all, "excel", sheets).settings.excel).not.toHaveProperty(
      "skippedSheets",
    );
    const none = chooseAllSheets(draft, sheets, false);
    expect(readImportSettingsDraft(none, "excel", sheets).problems.sheets).toEqual({
      kind: "noSheet",
    });
    expect(
      readImportSettingsDraft(chooseSheet(none, sheets, "Site", true), "excel", sheets).problems,
    ).toEqual({});
  });

  it("shows a saved list of every sheet as none, because the file is read that way", () => {
    const settings = saved();
    settings.excel.skippedSheets = ["App", "Notes "];
    const draft = importSettingsDraft(settings);
    const sheets = ["App", "Notes "];
    expect(skippedSheetsOf(draft, sheets).size).toBe(0);
    expect(readImportSettingsDraft(draft, "excel", sheets).problems).toEqual({});
    expect([...skippedSheetsOf(chooseSheet(draft, sheets, "App", false), sheets)]).toEqual(["App"]);
  });
});
