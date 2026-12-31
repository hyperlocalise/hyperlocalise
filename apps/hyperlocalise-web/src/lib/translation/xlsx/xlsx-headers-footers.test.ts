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
import { join } from "node:path";

import JSZip from "jszip";
import { describe, expect, it } from "vite-plus/test";

import { isErr, type Result } from "@/lib/primitives/result/results";

import { readXlsxHeadersFooters, translateXlsxHeadersFooters } from "./xlsx-headers-footers";
import { withXlsxHeadersFooters, multilingualXlsxFixture } from "./xlsx-workbook.fixture";
import { loadXlsxWorkbook, readXlsxEntries } from "./xlsx-workbook";
import { applyXlsxTranslations } from "./xlsx-writer";

// The Go parser's tests read the same file, so both implementations keep to it.
const CASES_FILE = join(
  import.meta.dirname,
  "../../../../../../internal/i18n/translationfileparser/testdata/xlsx-headers-footers.json",
);

type Fields = Partial<Record<string, string | boolean>>;
type Case = {
  name: string;
  source: Fields;
  entries: { key: string }[];
  values: Record<string, string>;
  translated: Fields;
};

const cases = JSON.parse(readFileSync(CASES_FILE, "utf8")) as Case[];

function unwrap<T, E>(result: Result<T, E>): T {
  if (isErr(result)) throw new Error(JSON.stringify(result.error));
  return result.value;
}

function headerFooterXml(fields: Fields, prefix = "") {
  const escape = (text: string) =>
    text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  const attributes = Object.entries(fields).flatMap(([name, value]) =>
    value === true ? [` ${name}="1"`] : [],
  );
  const elements = Object.entries(fields).flatMap(([name, value]) =>
    typeof value === "string" ? [`<${prefix}${name}>${escape(value)}</${prefix}${name}>`] : [],
  );
  return `<${prefix}headerFooter${attributes.join("")}>${elements.join("")}</${prefix}headerFooter>`;
}

describe("page headers and footers", () => {
  it.each(cases)("reads and writes $name as Go does", ({ source, entries, values, translated }) => {
    for (const prefix of ["", "x:"]) {
      const xml = `<worksheet><sheetData/>${headerFooterXml(source, prefix)}<drawing/></worksheet>`;
      expect(readXlsxHeadersFooters(xml, "Sheet1")).toEqual(
        entries.map((entry) => ({ ...entry, sheet: "Sheet1" })),
      );
      expect(translateXlsxHeadersFooters(xml, "Sheet1", values)).toBe(
        `<worksheet><sheetData/>${headerFooterXml(translated, prefix)}<drawing/></worksheet>`,
      );
    }
  });

  it("leaves the headers of saved custom views alone", () => {
    const sheet = (header: string) =>
      `<worksheet><customSheetViews><customSheetView><headerFooter><oddHeader>View</oddHeader></headerFooter></customSheetView></customSheetViews><headerFooter><oddHeader>${header}</oddHeader></headerFooter></worksheet>`;
    expect(readXlsxHeadersFooters(sheet("Sheet"), "S").map(({ text }) => text)).toEqual(["Sheet"]);
    expect(translateXlsxHeadersFooters(sheet("Sheet"), "S", { "S!header:center": "Blatt" })).toBe(
      sheet("Blatt"),
    );
  });

  it("reads and writes them in a workbook only when the import settings ask for it", async () => {
    const template = await withXlsxHeadersFooters(multilingualXlsxFixture(), {
      oddHeader: "&LPrice list&RPage &P",
    });
    const headersFooters = { headersFooters: true };
    const read = async (content: Uint8Array, locale: string, options = headersFooters) =>
      readXlsxEntries(unwrap(await loadXlsxWorkbook(content, options)), "en", locale, options);
    const keys = (await read(template, "en")).map(({ key }) => key);
    expect(keys.slice(-2)).toEqual(["Strings!header:left", "Strings!header:right"]);
    expect((await read(template, "en", { headersFooters: false })).map(({ key }) => key)).toEqual(
      keys.slice(0, -2),
    );

    const values = { "home.cta": "Kostenlos testen", "Strings!header:left": "Preisliste" };
    const apply = async (importOptions?: { headersFooters: boolean }) =>
      unwrap(
        await applyXlsxTranslations({
          template,
          values,
          sourceLocale: "en",
          targetLocale: "de",
          importOptions,
        }),
      );
    const texts = Object.fromEntries(
      (await read(await apply(headersFooters), "de")).map(({ key, text }) => [key, text]),
    );
    expect(texts).toMatchObject({
      ...values,
      "Strings!header:right": expect.stringContaining("Page"),
    });

    const untouched = await JSZip.loadAsync(await apply());
    expect(await untouched.file("xl/worksheets/sheet1.xml")?.async("string")).toContain(
      "Price list",
    );
  });
});
