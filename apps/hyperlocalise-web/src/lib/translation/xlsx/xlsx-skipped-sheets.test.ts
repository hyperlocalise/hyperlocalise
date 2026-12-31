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
import * as XLSX from "xlsx";
import { describe, expect, it } from "vite-plus/test";

import { isErr, type Result } from "@/lib/primitives/result/results";

import { buildXlsxFixture, withXlsxHeadersFooters } from "./xlsx-workbook.fixture";
import { loadXlsxWorkbook, readXlsxEntries, type XlsxImportOptions } from "./xlsx-workbook";
import { applyXlsxTranslations } from "./xlsx-writer";

// The same workbook and cases as xlsx-skipped-sheets_test.go, so both implementations agree.
const table = (text: string) => ({ A1: "Key", B1: "English", A2: "title", B2: text });
const workbook = (hidden?: string) =>
  buildXlsxFixture(
    [
      { name: "App", cells: table("Welcome") },
      { name: "Notes & Co", cells: { A1: "Do not translate" } },
      { name: "Site", cells: table("Home") },
    ].map((sheet) => ({ ...sheet, hidden: sheet.name === hidden })),
  );

function unwrap<T, E>(result: Result<T, E>): T {
  if (isErr(result)) throw new Error(JSON.stringify(result.error));
  return result.value;
}

async function read(content: Uint8Array, locale: string, options: XlsxImportOptions) {
  const loaded = unwrap(await loadXlsxWorkbook(content, options));
  return Object.fromEntries(
    readXlsxEntries(loaded, "en", locale, options).map(({ key, text }) => [key, text]),
  );
}

describe("skipped sheets", () => {
  it.each([
    ["columns found by their header", {}],
    ["mapped columns", { source: 1, identifier: 0 }],
  ])("are not read, with %s", async (_, columns) => {
    const readSkipping = (...skippedSheets: string[]) =>
      read(workbook(), "en", { columns, skippedSheets });
    const all = await readSkipping();
    expect(all).toMatchObject({ title: "Welcome", "Site!2:2": "Home" });
    // The other sheets keep their keys, also when the skipped one had the key first.
    expect(await readSkipping("App", "Notes & Co")).toEqual({ "Site!2:2": "Home" });
    expect(await readSkipping("app", "Gone")).toEqual(all);
    expect(await readSkipping("App", "Notes & Co", "Site")).toEqual(all);
  });

  it("are read when only a hidden sheet would be left", async () => {
    const entries = await read(workbook("Site"), "en", { skippedSheets: ["App", "Notes & Co"] });
    expect(Object.keys(entries)).toHaveLength(2);
  });

  it.each([
    ["columns found by their header", {}],
    ["a mapped source column", { source: 1 }],
    ["a mapped target column", { source: 1, targets: { fr: 2 } }],
  ])("are written back unchanged, with %s", async (_, columns) => {
    const template = await withXlsxHeadersFooters(workbook(), { oddHeader: "&LAnnual report" });
    const importOptions = {
      columns,
      headersFooters: true,
      skippedSheets: ["App", "Notes & Co"],
    };
    const out = unwrap(
      await applyXlsxTranslations({
        template,
        values: {
          title: "Bienvenue",
          "App!header:left": "Rapport",
          "Notes & Co!A1": "Ne pas traduire",
          "Site!2:2": "Accueil",
        },
        sourceLocale: "en",
        targetLocale: "fr",
        importOptions,
      }),
    );
    const cells = (content: Uint8Array, name: string) =>
      XLSX.utils.sheet_to_json(XLSX.read(content).Sheets[name]!, { header: 1 });
    expect(cells(out, "App")).toEqual(cells(template, "App"));
    expect(cells(out, "Notes & Co")).toEqual(cells(template, "Notes & Co"));
    expect(cells(out, "Site")).toContainEqual(["title", "Home", "Accueil"]);
    // Read again without the setting, the skipped sheet still has its own header.
    expect(await read(out, "en", { headersFooters: true })).toMatchObject({
      "App!header:left": "Annual report",
    });
  });
});
