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
import JSZip from "jszip";
import * as XLSX from "xlsx";
import { describe, expect, it, vi } from "vite-plus/test";

import { isOk } from "@/lib/primitives/result/results";

import {
  buildXlsxFixture,
  cellLayoutXlsxFixture,
  multilingualXlsxFixture,
} from "./xlsx-workbook.fixture";
import { loadXlsxWorkbook, readXlsxEntries } from "./xlsx-workbook";
import { applyXlsxTranslations, patchWorksheetXml } from "./xlsx-writer";

async function apply(input: Parameters<typeof applyXlsxTranslations>[0]) {
  const result = await applyXlsxTranslations(input);
  if (!isOk(result)) {
    throw new Error(`expected a workbook, got ${JSON.stringify(result.error)}`);
  }
  return new Uint8Array(result.value);
}

async function entries(content: Uint8Array, sourceLocale: string, locale: string) {
  const workbook = await loadXlsxWorkbook(content);
  if (!isOk(workbook)) {
    throw new Error("expected a workbook");
  }
  return Object.fromEntries(
    readXlsxEntries(workbook.value, sourceLocale, locale).map(({ key, text }) => [key, text]),
  );
}

describe("applyXlsxTranslations", () => {
  it("fills an existing target column and leaves the source column alone", async () => {
    const out = await apply({
      template: multilingualXlsxFixture(),
      values: {
        "home.title": "Accueil v2",
        "home.cta": "Essai gratuit & <plus>",
        "Strings!5:5": "Pas de clé",
        missing: "ignored",
      },
      sourceLocale: "en",
      targetLocale: "fr",
    });
    expect(await entries(out, "en", "fr")).toEqual({
      "home.title": "Accueil v2",
      "home.cta": "Essai gratuit & <plus>",
      "Strings!5:5": "Pas de clé",
    });
    expect((await entries(out, "en", "en"))["home.title"]).toBe("Home");
  });

  it("clears existing non-formula target cells that have no ready value", async () => {
    const template = buildXlsxFixture([
      {
        name: "Strings",
        cells: {
          A1: "Key",
          B1: "French",
          C1: "English",
          A2: "home.title",
          B2: "Accueil",
          C2: "Home",
          A3: "home.cta",
          B3: "Ancien CTA",
          C3: "Start free trial",
          A4: "home.note",
          B4: { formula: 'CONCAT("A","B")', cached: "AB" },
          C4: "Note",
        },
      },
    ]);
    const out = await apply({
      template,
      values: { "home.cta": "Essai gratuit" },
      sourceLocale: "en",
      targetLocale: "fr",
    });
    const sheet = XLSX.read(out, { type: "array", cellFormula: true }).Sheets.Strings!;
    expect(sheet.B2).toBeUndefined();
    expect(sheet.B3?.v).toBe("Essai gratuit");
    expect(sheet.B4?.f).toBe('CONCAT("A","B")');
    expect(await entries(out, "en", "fr")).toEqual({ "home.cta": "Essai gratuit" });
  });

  it("appends a locale column after the last used column and copies the source width", async () => {
    const out = await apply({
      template: multilingualXlsxFixture(),
      values: { "home.cta": "Prueba gratis" },
      sourceLocale: "en",
      targetLocale: "es-419",
    });
    const sheet = XLSX.read(out, { type: "array" }).Sheets.Strings!;
    expect(sheet.G1?.v).toBe("es-419");
    expect(sheet.G3?.v).toBe("Prueba gratis");
    expect(sheet["!ref"]).toBe("A1:G7");
    expect(await entries(out, "en", "es-419")).toEqual({ "home.cta": "Prueba gratis" });

    const xml = await (
      await JSZip.loadAsync(out)
    )
      .file("xl/worksheets/sheet1.xml")!
      .async("string");
    const sourceWidth = /<col min="4" max="4" width="([^"]+)"/.exec(xml)?.[1];
    expect(sourceWidth).toBeDefined();
    expect(xml).toContain(`<col min="7" max="7" width="${sourceWidth}" customWidth="1"/>`);
  });

  it.each([
    { merged: "source text", ranges: ["B2:D2"], column: "E" },
    { merged: "source header", ranges: ["B1:C1"], column: "D" },
    { merged: "a row without text to translate", ranges: ["A3:F3"], column: "C" },
    { merged: "a row up to the last column", ranges: ["A2:XFD2"], column: "C" },
  ])(
    "appends a locale column where merged $merged does not hide it",
    async ({ ranges, column }) => {
      const ws = XLSX.utils.aoa_to_sheet([["Key", "English"], ["a", "Hello"], ["Section"]]);
      ws["!merges"] = ranges.map((range) => XLSX.utils.decode_range(range));
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "Strings");
      const out = await apply({
        template: new Uint8Array(XLSX.write(wb, { type: "array", bookType: "xlsx" })),
        values: { a: "Bonjour" },
        sourceLocale: "en",
        targetLocale: "fr",
      });
      const sheet = XLSX.read(out, { type: "array" }).Sheets.Strings!;
      expect(sheet.B1?.v).toBe("English");
      expect(sheet.B2?.v).toBe("Hello");
      expect(sheet[`${column}1`]?.v).toBe("fr");
      expect(sheet[`${column}2`]?.v).toBe("Bonjour");
    },
  );

  it("does not append a locale column so far away that the workbook can't be read again", async () => {
    const keys = Array.from({ length: 400 }, (_, index) => `key.${index}`);
    const ws = XLSX.utils.aoa_to_sheet([["Key", "English"], ...keys.map((key) => [key, "Hello"])]);
    ws["!merges"] = [XLSX.utils.decode_range("B1:XFC1")];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Strings");
    const out = await apply({
      template: new Uint8Array(XLSX.write(wb, { type: "array", bookType: "xlsx" })),
      values: Object.fromEntries(keys.map((key) => [key, "Bonjour"])),
      sourceLocale: "en",
      targetLocale: "fr",
    });
    const sheet = XLSX.read(out, { type: "array" }).Sheets.Strings!;
    expect(sheet.C1?.v).toBe("fr");
    expect(sheet.C2?.v).toBe("Bonjour");
  });

  it("produces identical bytes for identical input", async () => {
    const template = multilingualXlsxFixture();
    const input = {
      template,
      values: { "home.cta": "Essai gratuit" },
      sourceLocale: "en",
      targetLocale: "fr",
    };
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
      const first = await apply(input);
      vi.setSystemTime(new Date("2026-06-01T12:34:56Z"));
      expect(Buffer.from(await apply(input)).equals(Buffer.from(first))).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it("never writes into the source column for a same-language target", async () => {
    const out = await apply({
      template: multilingualXlsxFixture(),
      values: { "home.cta": "Start your free trial" },
      sourceLocale: "en-US",
      targetLocale: "en-GB",
    });
    expect((await entries(out, "en-US", "en-US"))["home.cta"]).toBe("Start free trial");
    expect(await entries(out, "en-US", "en-GB")).toEqual({ "home.cta": "Start your free trial" });
  });

  it("replaces text cells in place for the cell layout", async () => {
    const out = await apply({
      template: cellLayoutXlsxFixture(),
      values: {
        "Pricing!A2": "Débutant",
        "Pricing!B2": "should not replace a number",
        "Pricing!B3": "should not replace a formula",
        "Lookup!A1": "should not touch hidden sheets",
        "Pricing!Z9": "should not create cells",
        "Pricing!A1": "",
      },
      sourceLocale: "en",
      targetLocale: "fr",
    });
    const workbook = XLSX.read(out, { type: "array", cellFormula: true });
    const pricing = workbook.Sheets.Pricing!;
    expect(pricing.A1?.v).toBe("Plan");
    expect(pricing.A2?.v).toBe("Débutant");
    expect(pricing.B2?.v).toBe(9);
    expect(pricing.B3?.f).toBe("B2*2");
    expect(pricing.Z9).toBeUndefined();
    expect(workbook.Sheets.Lookup!.A1?.v).toBe("Hidden text");
  });

  it("replaces source cells in place when import settings name the source column", async () => {
    const template = buildXlsxFixture([
      {
        name: "Strings",
        cells: {
          A1: "编号",
          B1: "内容",
          C1: "备注",
          A2: "welcome.title",
          B2: "欢迎",
          C2: "首页",
          A3: "welcome.body",
          B3: "正文",
        },
      },
    ]);
    const out = await apply({
      template,
      values: { "welcome.title": "Welcome", "Strings!B3": "not this file's key" },
      sourceLocale: "zh-CN",
      targetLocale: "en-US",
      importOptions: { firstLineContainsHeader: true, columns: { identifier: 0, source: 1 } },
    });
    const sheet = XLSX.read(out, { type: "array" }).Sheets.Strings!;
    expect(sheet.B1?.v).toBe("内容");
    expect(sheet.A2?.v).toBe("welcome.title");
    expect(sheet.B2?.v).toBe("Welcome");
    expect(sheet.C2?.v).toBe("首页");
    expect(sheet.B3?.v).toBe("正文");
    expect(sheet.D1).toBeUndefined();
  });

  it("keeps a column per language when the first row names the source language in the set column", async () => {
    const out = await apply({
      template: buildXlsxFixture([
        {
          name: "Strings",
          cells: {
            A1: "Identifier",
            B1: "English",
            C1: "German",
            A2: "home.title",
            B2: "Home",
            C2: "Alte Startseite",
            A3: "home.cta",
            B3: "Go",
          },
        },
      ]),
      values: { "home.title": "Startseite", "home.cta": "Los" },
      sourceLocale: "en",
      targetLocale: "de",
      importOptions: { columns: { identifier: 0, source: 1 } },
    });
    const sheet = XLSX.read(out, { type: "array" }).Sheets.Strings!;
    expect([sheet.B2?.v, sheet.B3?.v]).toEqual(["Home", "Go"]);
    expect([sheet.C2?.v, sheet.C3?.v]).toEqual(["Startseite", "Los"]);
  });

  it("replaces in place when the first row is not a header, even if it reads as a language", async () => {
    const out = await apply({
      template: buildXlsxFixture([
        {
          name: "Languages",
          cells: { A1: "lang.en", B1: "English", A2: "lang.de", B2: "German" },
        },
      ]),
      values: { "lang.en": "Englisch", "lang.de": "Deutsch" },
      sourceLocale: "en",
      targetLocale: "de",
      importOptions: { firstLineContainsHeader: false, columns: { identifier: 0, source: 1 } },
    });
    const sheet = XLSX.read(out, { type: "array" }).Sheets.Languages!;
    expect([sheet.B1?.v, sheet.B2?.v]).toEqual(["Englisch", "Deutsch"]);
    expect(sheet.C1).toBeUndefined();
  });

  describe("with mapped target columns", () => {
    // Headerless: A key, B English, C context, D limit, E French, F German.
    function headerlessTemplate() {
      return buildXlsxFixture([
        {
          name: "Strings",
          cells: {
            A1: "promo.title",
            B1: "Trade with zero fees for ⟦DAYS1⟧ days",
            C1: "Banner headline",
            D1: "40",
            A2: "promo.cta",
            B2: "Join now",
            C2: "Button",
            D2: "14",
            E2: "Ancien CTA",
            F2: { formula: 'CONCAT("A","B")', cached: "AB" },
            A3: "promo.legal",
            B3: "Terms apply.",
            C3: "Footer small print",
            D3: "120",
            E3: "Conditions existantes",
          },
        },
      ]);
    }
    const headerlessOptions = {
      firstLineContainsHeader: false,
      columns: {
        identifier: 0,
        source: 1,
        context: 2,
        maxLength: 3,
        targets: { fr: 4, de: 5 },
      },
    };

    it("writes each language into its own column and leaves the other columns alone", async () => {
      const out = await apply({
        template: headerlessTemplate(),
        values: {
          "promo.title": "Échange sans frais pendant ⟦DAYS1⟧ jours",
          "promo.cta": "Rejoignez maintenant",
        },
        sourceLocale: "en-US",
        targetLocale: "fr-FR",
        importOptions: headerlessOptions,
      });
      const sheet = XLSX.read(out, { type: "array", cellFormula: true }).Sheets.Strings!;
      expect([sheet.A1?.v, sheet.B1?.v, sheet.C1?.v, sheet.D1?.v]).toEqual([
        "promo.title",
        "Trade with zero fees for ⟦DAYS1⟧ days",
        "Banner headline",
        "40",
      ]);
      expect([sheet.B2?.v, sheet.C2?.v]).toEqual(["Join now", "Button"]);
      expect(sheet.E1?.v).toBe("Échange sans frais pendant ⟦DAYS1⟧ jours");
      expect(sheet.E2?.v).toBe("Rejoignez maintenant");
      // No translation for this row: the existing French stays.
      expect(sheet.E3?.v).toBe("Conditions existantes");
      expect(sheet.F2?.f).toBe('CONCAT("A","B")');
    });

    it("never overwrites a formula in the mapped column", async () => {
      const out = await apply({
        template: headerlessTemplate(),
        values: { "promo.title": "Gebührenfrei", "promo.cta": "Jetzt beitreten" },
        sourceLocale: "en-US",
        targetLocale: "de-DE",
        importOptions: headerlessOptions,
      });
      const sheet = XLSX.read(out, { type: "array", cellFormula: true }).Sheets.Strings!;
      expect(sheet.F1?.v).toBe("Gebührenfrei");
      expect(sheet.F2?.f).toBe('CONCAT("A","B")');
      expect(sheet.B2?.v).toBe("Join now");
    });

    it("prefers a mapping for the exact tag over one for its language", async () => {
      const out = await apply({
        template: headerlessTemplate(),
        values: { "promo.cta": "Joignez-vous" },
        sourceLocale: "en-US",
        targetLocale: "fr-CA",
        importOptions: {
          ...headerlessOptions,
          columns: { ...headerlessOptions.columns, targets: { fr: 4, "fr-CA": 6 } },
        },
      });
      const sheet = XLSX.read(out, { type: "array" }).Sheets.Strings!;
      expect(sheet.G2?.v).toBe("Joignez-vous");
      expect(sheet.E2?.v).toBe("Ancien CTA");
    });

    it("writes the mapped column on a sheet with a header row", async () => {
      const out = await apply({
        template: buildXlsxFixture([
          {
            name: "Requests",
            cells: {
              A1: "key",
              B1: "description",
              C1: "char_limit",
              D1: "en_us",
              E1: "zh_cn",
              F1: "fr",
              A2: "promo.cta",
              B2: "Button",
              C2: "14",
              D2: "Join now",
            },
          },
        ]),
        values: { "promo.cta": "Rejoignez-nous" },
        sourceLocale: "en-US",
        targetLocale: "fr",
        importOptions: {
          firstLineContainsHeader: true,
          columns: { identifier: 0, context: 1, maxLength: 2, source: 3, targets: { fr: 5 } },
        },
      });
      const sheet = XLSX.read(out, { type: "array" }).Sheets.Requests!;
      expect(sheet.D2?.v).toBe("Join now");
      expect(sheet.E2).toBeUndefined();
      expect(sheet.F2?.v).toBe("Rejoignez-nous");
      expect(sheet.F1?.v).toBe("fr");
    });

    function targetsOnlyTemplate() {
      return buildXlsxFixture([
        {
          name: "Requests",
          cells: {
            A1: "key",
            B1: "en_us",
            C1: "fr",
            A2: "promo.cta",
            B2: "Join now",
            C2: "Ancien CTA",
            A3: "promo.legal",
            B3: "Terms apply.",
          },
        },
      ]);
    }

    it("writes the mapped column when the settings map only target columns", async () => {
      const out = await apply({
        template: targetsOnlyTemplate(),
        values: { "promo.cta": "Rejoignez-nous", "promo.legal": "Conditions applicables." },
        sourceLocale: "en-US",
        targetLocale: "fr",
        importOptions: { columns: { targets: { fr: 3 } } },
      });
      const sheet = XLSX.read(out, { type: "array" }).Sheets.Requests!;
      expect(sheet.D2?.v).toBe("Rejoignez-nous");
      expect(sheet.D3?.v).toBe("Conditions applicables.");
      // The column headed "fr" is not the mapped one, and no column is appended.
      expect(sheet.C2?.v).toBe("Ancien CTA");
      expect(sheet.C3).toBeUndefined();
      expect(sheet.E1).toBeUndefined();
      expect([sheet.A2?.v, sheet.B2?.v]).toEqual(["promo.cta", "Join now"]);
    });

    it("refuses a target mapped onto a column the first row names as a role", async () => {
      const result = await applyXlsxTranslations({
        template: targetsOnlyTemplate(),
        values: { "promo.cta": "Rejoignez-nous" },
        sourceLocale: "en-US",
        targetLocale: "fr",
        importOptions: { columns: { targets: { fr: 0 } } },
      });
      expect(isOk(result)).toBe(false);
    });

    it("refuses a target mapped onto the source column", async () => {
      const result = await applyXlsxTranslations({
        template: headerlessTemplate(),
        values: { "promo.cta": "Rejoignez maintenant" },
        sourceLocale: "en-US",
        targetLocale: "fr",
        importOptions: {
          ...headerlessOptions,
          columns: { ...headerlessOptions.columns, targets: { fr: 1 } },
        },
      });
      expect(isOk(result)).toBe(false);
    });
  });

  it("writes by the first row when the set source column has no text", async () => {
    const out = await apply({
      template: multilingualXlsxFixture(),
      values: { "home.cta": "Essai gratuit" },
      sourceLocale: "en",
      targetLocale: "fr",
      // Column G is empty, so ingest keyed the sheet by its first row.
      importOptions: { columns: { source: 6 } },
    });
    expect(await entries(out, "en", "fr")).toEqual({ "home.cta": "Essai gratuit" });
  });

  it("does not write a translation into a row whose source cell is no longer text", async () => {
    const out = await apply({
      template: buildXlsxFixture([
        {
          name: "Strings",
          cells: { A1: "Key", B1: "English", C1: "German", A2: "sale", A3: "home", B3: "Home" },
        },
      ]),
      // "sale" lost its English after it was translated; its key may still be on record.
      values: { sale: "Schlussverkauf", home: "Startseite" },
      sourceLocale: "en",
      targetLocale: "de",
    });
    const sheet = XLSX.read(out, { type: "array" }).Sheets.Strings!;
    expect(sheet.C2).toBeUndefined();
    expect(sheet.C3?.v).toBe("Startseite");
  });
});

describe("patchWorksheetXml", () => {
  it("copies the source style, inserts cells and rows in order, and drops stale spans", () => {
    const xml =
      `<worksheet><dimension ref="A1:B2"/><sheetData>` +
      `<row r="1" spans="1:2"><c r="A1" s="3" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row>` +
      `<row r="3"><c r="A3"><v>5</v></c></row>` +
      `</sheetData></worksheet>`;
    const patched = patchWorksheetXml(xml, {
      writes: [
        { row: 0, column: 2, text: "fr", styleFromColumn: 0 },
        { row: 1, column: 2, text: "_x0041_ & ok", styleFromColumn: 0 },
      ],
      appended: { column: 2, sourceColumn: 0 },
    });
    expect(patched).toBe(
      `<worksheet><dimension ref="A1:C2"/><sheetData>` +
        `<row r="1"><c r="A1" s="3" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c>` +
        `<c r="C1" s="3" t="inlineStr"><is><t xml:space="preserve">fr</t></is></c></row>` +
        `<row r="2"><c r="C2" t="inlineStr"><is><t xml:space="preserve">_x005F_x0041_ &amp; ok</t></is></c></row>` +
        `<row r="3"><c r="A3"><v>5</v></c></row>` +
        `</sheetData></worksheet>`,
    );
  });

  it("clears cell values but keeps their styles", () => {
    const xml =
      `<worksheet><sheetData>` +
      `<row r="2"><c r="A2" t="s"><v>0</v></c><c r="B2" s="4" t="s"><v>1</v></c><c r="C2" t="s"><v>2</v></c></row>` +
      `</sheetData></worksheet>`;
    const patched = patchWorksheetXml(xml, {
      writes: [
        { row: 1, column: 1, text: "" },
        { row: 1, column: 2, text: "" },
      ],
    });
    expect(patched).toBe(
      `<worksheet><sheetData>` +
        `<row r="2"><c r="A2" t="s"><v>0</v></c><c r="B2" s="4"/></row>` +
        `</sheetData></worksheet>`,
    );
  });
});
