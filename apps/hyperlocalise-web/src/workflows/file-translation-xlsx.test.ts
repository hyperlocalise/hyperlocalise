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
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { buildXlsxFixture } from "@/lib/translation/xlsx/xlsx-workbook.fixture";

const { readTranslatedFileMock, getImportSettingsMock } = vi.hoisted(() => ({
  readTranslatedFileMock: vi.fn(),
  getImportSettingsMock: vi.fn(),
}));

vi.mock("@/lib/translation/sandbox", () => ({
  readTranslatedFile: readTranslatedFileMock,
}));

vi.mock("@/lib/projects/files/source-file-import-settings", () => ({
  getRepositorySourceFileImportSettings: getImportSettingsMock,
}));

import {
  parseXlsxHlOutputValues,
  readXlsxColumnMappingSourceStep,
  renderXlsxTranslationStep,
  xlsxColumnMappingImportSettings,
  xlsxHlSourceContent,
  xlsxHlSourceFilename,
} from "./file-translation-xlsx";

const byPositionSettings = {
  firstLineContainsHeader: false,
  columns: { identifier: 0, source: 1, context: 2, maxLength: 3 },
};

// A headerless sheet: key, English source, context note, character limit.
function headerlessWorkbook() {
  return Buffer.from(
    buildXlsxFixture([
      {
        name: "Sheet1",
        cells: {
          A1: "promo.title",
          B1: "Trade with zero fees for ⟦DAYS1⟧ days",
          C1: "Banner headline",
          D1: 40,
          A2: "promo.body",
          B2: "Deposit ⟦AMOUNT1⟧ USDT before ⟦DATE1⟧ to qualify.",
          C2: "Banner body text",
          D2: 80,
          A3: "promo.cta",
          B3: "Join now",
          C3: "Button",
          D3: 14,
          A4: "promo.legal",
          B4: "Terms apply. WEEX may change this offer.",
          C4: "Footer small print",
          D4: 120,
        },
      },
    ]),
  );
}

function readCells(content: Buffer) {
  const workbook = XLSX.read(content, { type: "buffer" });
  const sheet = workbook.Sheets.Sheet1!;
  return XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, raw: true });
}

function settingsRow(excel: unknown) {
  return {
    repositorySourceFileId: "rsf_1",
    sourcePath: "promo.xlsx",
    kind: "xlsx",
    importSettings: {
      html: { excludedElements: [], icuSubfilter: false },
      json: {
        keyPaths: [],
        excludeKeyPaths: [],
        contextFields: [],
        characterLimitFields: [],
        htmlSubfilter: false,
        icuSubfilter: false,
      },
      excel,
    },
  };
}

const readInput = (content: Buffer) => ({
  organizationId: "org_1",
  projectId: "proj_1",
  sourcePath: "promo.xlsx",
  branchName: null,
  content,
});

beforeEach(() => {
  vi.clearAllMocks();
});

describe("xlsxHlSourceFilename", () => {
  it("swaps the workbook extension for .json", () => {
    expect(xlsxHlSourceFilename("promo.xlsx")).toBe("promo.json");
    expect(xlsxHlSourceFilename("LEGACY.XLS")).toBe("LEGACY.json");
    expect(xlsxHlSourceFilename("promo")).toBe("promo.json");
  });
});

describe("xlsxColumnMappingImportSettings", () => {
  it("is set only when the settings name a source column", () => {
    expect(xlsxColumnMappingImportSettings(byPositionSettings)).toBe(byPositionSettings);
    expect(
      xlsxColumnMappingImportSettings({ firstLineContainsHeader: false, columns: {} }),
    ).toBeNull();
    expect(xlsxColumnMappingImportSettings(null)).toBeNull();
  });
});

describe("xlsxHlSourceContent", () => {
  it("puts the context note and limit in the description, never in the message", () => {
    const content = xlsxHlSourceContent([
      { key: "promo.cta", text: "Join now", comment: "Button", maxLength: 14 },
      { key: "promo.plain", text: "Hello", comment: "", maxLength: 0 },
    ]);
    expect(JSON.parse(content)).toEqual({
      "promo.cta": {
        defaultMessage: "Join now",
        description: "Button\nMaximum length: 14 characters.",
      },
      "promo.plain": { defaultMessage: "Hello" },
    });
  });
});

describe("readXlsxColumnMappingSourceStep", () => {
  it("reads only the source column of a headerless sheet, keyed by the key column", async () => {
    getImportSettingsMock.mockResolvedValue(settingsRow(byPositionSettings));

    const result = await readXlsxColumnMappingSourceStep(readInput(headerlessWorkbook()));

    expect(result?.sourceEntries).toEqual({
      "promo.title": "Trade with zero fees for ⟦DAYS1⟧ days",
      "promo.body": "Deposit ⟦AMOUNT1⟧ USDT before ⟦DATE1⟧ to qualify.",
      "promo.cta": "Join now",
      "promo.legal": "Terms apply. WEEX may change this offer.",
    });
    const catalog = JSON.parse(result!.hlSourceContent) as Record<
      string,
      { defaultMessage: string; description?: string }
    >;
    expect(Object.keys(catalog)).toHaveLength(4);
    expect(catalog["promo.title"]).toEqual({
      defaultMessage: "Trade with zero fees for ⟦DAYS1⟧ days",
      description: "Banner headline\nMaximum length: 40 characters.",
    });
    // Context notes are sent as notes, not as strings to translate.
    expect(Object.values(catalog).map((entry) => entry.defaultMessage)).not.toContain(
      "Banner headline",
    );
  });

  it("reads the same keys every run", async () => {
    getImportSettingsMock.mockResolvedValue(settingsRow(byPositionSettings));

    const first = await readXlsxColumnMappingSourceStep(readInput(headerlessWorkbook()));
    const second = await readXlsxColumnMappingSourceStep(readInput(headerlessWorkbook()));

    expect(second).toEqual(first);
  });

  it("leaves files without a column mapping to the default reading", async () => {
    getImportSettingsMock.mockResolvedValue(settingsRow({ columns: {} }));
    await expect(
      readXlsxColumnMappingSourceStep(readInput(headerlessWorkbook())),
    ).resolves.toBeNull();

    getImportSettingsMock.mockResolvedValue(null);
    await expect(
      readXlsxColumnMappingSourceStep(readInput(headerlessWorkbook())),
    ).resolves.toBeNull();
  });
});

describe("parseXlsxHlOutputValues", () => {
  it("reads the translated message of each key", () => {
    const output = Buffer.from(
      JSON.stringify({
        "promo.cta": { defaultMessage: "Rejoignez-nous", description: "Button" },
        "promo.plain": "Bonjour",
      }),
    );
    expect(parseXlsxHlOutputValues(output)).toEqual({
      "promo.cta": "Rejoignez-nous",
      "promo.plain": "Bonjour",
    });
  });
});

describe("renderXlsxTranslationStep", () => {
  it("writes translations to the source column and keeps keys, context and limits", async () => {
    readTranslatedFileMock.mockResolvedValue(
      Buffer.from(
        JSON.stringify({
          "promo.title": { defaultMessage: "Tradez sans frais pendant ⟦DAYS1⟧ jours" },
          "promo.body": { defaultMessage: "Déposez ⟦AMOUNT1⟧ USDT avant le ⟦DATE1⟧." },
          "promo.cta": { defaultMessage: "Rejoignez-nous" },
          "promo.legal": { defaultMessage: "Conditions applicables." },
        }),
      ),
    );

    const content = await renderXlsxTranslationStep({
      sandboxId: "sbx_1",
      valuesFilename: "promo.fr-FR.json",
      template: headerlessWorkbook(),
      sourceLocale: "en-US",
      targetLocale: "fr-FR",
      importSettings: byPositionSettings,
    });

    expect(readCells(content)).toEqual([
      ["promo.title", "Tradez sans frais pendant ⟦DAYS1⟧ jours", "Banner headline", 40],
      ["promo.body", "Déposez ⟦AMOUNT1⟧ USDT avant le ⟦DATE1⟧.", "Banner body text", 80],
      ["promo.cta", "Rejoignez-nous", "Button", 14],
      ["promo.legal", "Conditions applicables.", "Footer small print", 120],
    ]);
  });
});
