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

import { GoSvcClientError } from "@/lib/go-svc/go-svc-request";
import { isErr, type Result } from "@/lib/primitives/result/results";
import { applyDocxTranslations, readDocxEntries } from "@/lib/translation/ooxml/docx-document";
import { OOXML_TOKEN_MARKER } from "@/lib/translation/ooxml/ooxml-paragraph";
import { ooxmlFixture } from "@/lib/translation/ooxml/ooxml.fixture";
import { buildXlsxFixture } from "@/lib/translation/xlsx/xlsx-workbook.fixture";

const extractMock = vi.hoisted(() => vi.fn());

vi.mock("@/lib/go-svc/go-svc-server-client", () => ({
  createGoSvcServerClient: () => ({ translationFile: { extract: extractMock } }),
}));

import { readOfficeIngestSourceTexts } from "./ingest-source-texts";
import { officeHlEntries } from "./office-hl-entries.fixture";
import { repositorySourceFileImportSettingsSchema } from "./source-file-import-settings-schema";

beforeEach(() => {
  extractMock.mockReset();
  extractMock.mockImplementation(officeHlEntries);
});

function unwrap<T, E>(result: Result<T, E>): T {
  if (isErr(result)) throw new Error(JSON.stringify(result.error));
  return result.value;
}

describe("readOfficeIngestSourceTexts", () => {
  it("reads a translated Word file with the original's keys, with no locales or segmentation", async () => {
    const original = await ooxmlFixture("docx-basic");
    const entries = unwrap(await readDocxEntries(original));
    // Paragraphs with inline placeholders keep their text; the plain ones are rewritten.
    const plain = Object.fromEntries(
      entries
        .filter((entry) => !entry.text.includes(OOXML_TOKEN_MARKER))
        .map((entry) => [entry.key, `English ${entry.key}`]),
    );
    expect(Object.keys(plain).length).toBeGreaterThan(0);
    const built = unwrap(await applyDocxTranslations(original, plain));

    const readBack = unwrap(
      await readOfficeIngestSourceTexts({
        sourcePath: "requests/report.docx",
        content: built,
        sourceLocale: "en-US",
        importSettings: undefined,
      }),
    );

    expect(extractMock).toHaveBeenCalledWith(
      expect.objectContaining({ request: { sourcePath: "requests/report.docx" } }),
      expect.anything(),
    );
    expect(Object.keys(readBack).toSorted()).toEqual(entries.map((entry) => entry.key).toSorted());
    for (const [key, text] of Object.entries(plain)) {
      expect(readBack[key]).toBe(text);
    }
  });

  it("reads a multilingual workbook's source column for the destination's source language", async () => {
    const content = buildXlsxFixture([
      {
        name: "Sheet1",
        cells: {
          A1: "Key",
          B1: "Chinese",
          C1: "English",
          A2: "home.title",
          B2: "欢迎",
          C2: "Welcome",
        },
      },
    ]);

    const readBack = unwrap(
      await readOfficeIngestSourceTexts({
        sourcePath: "requests/prices.xlsx",
        content,
        sourceLocale: "en-US",
        importSettings: undefined,
      }),
    );

    expect(extractMock).toHaveBeenCalledWith(
      expect.objectContaining({
        request: { sourcePath: "requests/prices.xlsx", sourceLocale: "en-US", locale: "en-US" },
      }),
      expect.anything(),
    );
    expect(readBack).toEqual({ "home.title": "Welcome" });
  });

  it("sends a workbook's import settings to the parser, as ingest does", async () => {
    const content = buildXlsxFixture([
      {
        name: "Sheet1",
        cells: { A1: "id", B1: "text", A2: "greeting", B2: "Hello", A3: "farewell", B3: "Bye" },
      },
    ]);
    const importSettings = repositorySourceFileImportSettingsSchema.parse({
      excel: { firstLineContainsHeader: true, columns: { identifier: 0, source: 1 } },
    });

    const readBack = unwrap(
      await readOfficeIngestSourceTexts({
        sourcePath: "requests/prices.xlsx",
        content,
        sourceLocale: "en-US",
        importSettings,
      }),
    );

    expect(extractMock).toHaveBeenCalledWith(
      expect.objectContaining({
        request: expect.objectContaining({
          sourcePath: "requests/prices.xlsx",
          importSettings: expect.objectContaining({ excel: importSettings.excel }),
        }),
      }),
      expect.anything(),
    );
    expect(readBack).toEqual({ greeting: "Hello", farewell: "Bye" });
  });

  it("refuses formats the sandbox does not read, and a file go-svc cannot read", async () => {
    const xls = await readOfficeIngestSourceTexts({
      sourcePath: "requests/prices.xls",
      content: new Uint8Array(),
      sourceLocale: "en-US",
      importSettings: undefined,
    });
    expect(xls).toEqual({ ok: false, error: { code: "read_failed" } });
    expect(extractMock).not.toHaveBeenCalled();

    extractMock.mockRejectedValue(
      new GoSvcClientError({ code: "extract_failed", message: "unreadable", status: 422 }),
    );
    const unreadable = await readOfficeIngestSourceTexts({
      sourcePath: "requests/report.docx",
      content: new Uint8Array([1, 2, 3]),
      sourceLocale: "en-US",
      importSettings: undefined,
    });
    expect(unreadable).toEqual({ ok: false, error: { code: "read_failed" } });
  });

  it("tells go-svc not answering apart from a file it cannot read", async () => {
    const read = () =>
      readOfficeIngestSourceTexts({
        sourcePath: "requests/report.docx",
        content: new Uint8Array([1, 2, 3]),
        sourceLocale: "en-US",
        importSettings: undefined,
      });
    const unavailable = { ok: false, error: { code: "reader_unavailable" } };

    extractMock.mockRejectedValue(
      new GoSvcClientError({ code: "network_error", message: "Unable to reach go-svc" }),
    );
    expect(await read()).toEqual(unavailable);

    extractMock.mockRejectedValue(
      new GoSvcClientError({ code: "internal_error", message: "boom", status: 502 }),
    );
    expect(await read()).toEqual(unavailable);

    extractMock.mockRejectedValue(new DOMException("timed out", "TimeoutError"));
    expect(await read()).toEqual(unavailable);

    extractMock.mockRejectedValue(
      new GoSvcClientError({ code: "payload_too_large", message: "too large", status: 413 }),
    );
    expect(await read()).toEqual({ ok: false, error: { code: "read_failed" } });
  });
});
