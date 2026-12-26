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
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

const readTranslatedFile = vi.hoisted(() => vi.fn());
vi.mock("@/lib/translation/sandbox", () => ({ readTranslatedFile }));

import { defaultRepositorySourceFileImportSettings } from "@/lib/projects/files/source-file-import-settings-schema";
import { loadXlsxWorkbook, readXlsxEntries } from "@/lib/translation/xlsx/xlsx-workbook";
import {
  multilingualXlsxFixture,
  withXlsxHeadersFooters,
} from "@/lib/translation/xlsx/xlsx-workbook.fixture";

import {
  parseWorkbookHlOutputValues,
  renderWorkbookTranslationStep,
  workbookHlSourceContent,
  workbookHlSourceFilename,
} from "./file-translation-workbook";

const headersFooters = { headersFooters: true };

beforeEach(() => {
  readTranslatedFile.mockReset();
});

describe("the JSON copy of a workbook", () => {
  it("is named after the workbook", () => {
    expect(workbookHlSourceFilename("Price_list.XLSX")).toBe("Price_list.json");
    expect(workbookHlSourceFilename("prices")).toBe("prices.json");
  });

  it("keeps comments and length limits for the model, without the Buffer global", () => {
    vi.stubGlobal("Buffer", undefined);
    try {
      expect(
        JSON.parse(
          workbookHlSourceContent({
            "S!A1": "Plain",
            "S!header:left": { text: "Report", context: "Page header", maxLength: 40 },
          }),
        ),
      ).toEqual({
        "S!A1": { defaultMessage: "Plain" },
        "S!header:left": {
          defaultMessage: "Report",
          description: "Page header\nMaximum length: 40 characters.",
        },
      });
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("gives the translations back by key", () => {
    const content = Buffer.from(workbookHlSourceContent({ "S!A1": "Eins", "a.b": "Zwei" }));
    expect(parseWorkbookHlOutputValues(content)).toEqual({ "S!A1": "Eins", "a.b": "Zwei" });
  });
});

describe("renderWorkbookTranslationStep", () => {
  it("writes cells and headers, and leaves out strings without a translation", async () => {
    const template = await withXlsxHeadersFooters(multilingualXlsxFixture(), {
      oddHeader: "&LPrice list",
    });
    readTranslatedFile.mockResolvedValue(
      Buffer.from(
        workbookHlSourceContent({
          "home.title": "Startseite",
          "home.cta": "Start free trial",
          "Strings!header:left": "Preisliste",
        }),
      ),
    );
    const content = await renderWorkbookTranslationStep({
      sandboxId: "sandbox",
      valuesFilename: "prices.de.json",
      template: Buffer.from(template),
      untranslatedKeys: ["home.cta"],
      sourceLocale: "en",
      targetLocale: "de",
      importSettings: {
        ...defaultRepositorySourceFileImportSettings(),
        excel: { columns: {}, ...headersFooters },
      },
    });
    const workbook = await loadXlsxWorkbook(content, headersFooters);
    if (!workbook.ok) throw new Error(workbook.error.code);
    expect(
      readXlsxEntries(workbook.value, "en", "de", headersFooters).map(({ key, text }) => [
        key,
        text,
      ]),
    ).toEqual([
      ["home.title", "Startseite"],
      ["Strings!header:left", "Preisliste"],
    ]);
  });
});
