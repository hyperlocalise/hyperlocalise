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

const extract = vi.hoisted(() => vi.fn());
vi.mock("@/lib/go-svc/go-svc-server-client", () => ({
  createGoSvcServerClient: () => ({ translationFile: { extract } }),
}));

import { readWorkbookStrings } from "./workbook-strings";
import {
  defaultRepositorySourceFileImportSettings,
  readsWorkbookThroughGoSvc,
} from "./source-file-import-settings-schema";

const importSettings = {
  ...defaultRepositorySourceFileImportSettings(),
  excel: { columns: { source: 7 }, headersFooters: true },
};
const content = new Uint8Array([1]);
const header = { "Sheet1!header:left": { text: "Report" }, __hl_order: ["Sheet1!header:left"] };

beforeEach(() => {
  extract.mockReset();
});

describe("readsWorkbookThroughGoSvc", () => {
  it("is only for .xlsx files with skipped sheets", () => {
    const skipping = (skippedSheets: string[]) => ({
      ...defaultRepositorySourceFileImportSettings(),
      excel: { columns: {}, skippedSheets },
    });
    expect(readsWorkbookThroughGoSvc("book.xlsx", skipping(["Notes"]))).toBe(true);
    expect(readsWorkbookThroughGoSvc("book.xls", skipping(["Notes"]))).toBe(false);
    expect(readsWorkbookThroughGoSvc("book.xlsx", skipping([]))).toBe(false);
  });

  it("is only for .xlsx files with page headers and footers", () => {
    expect(readsWorkbookThroughGoSvc("a/Book.XLSX", importSettings)).toBe(true);
    expect(readsWorkbookThroughGoSvc("a/book.xls", importSettings)).toBe(false);
    expect(readsWorkbookThroughGoSvc("a/book.json", importSettings)).toBe(false);
    expect(readsWorkbookThroughGoSvc("b.xlsx", defaultRepositorySourceFileImportSettings())).toBe(
      false,
    );
    expect(readsWorkbookThroughGoSvc("b.xlsx", null)).toBe(false);
  });
});

describe("readWorkbookStrings", () => {
  it("reads the source with the file's import settings", async () => {
    extract.mockResolvedValue({ "Sheet1!A1": "Total", ...header });
    await expect(
      readWorkbookStrings({ content, sourceLocale: "en", importSettings }),
    ).resolves.toMatchObject({ "Sheet1!A1": "Total" });
    expect(extract).toHaveBeenCalledOnce();
    expect(extract.mock.calls[0]![0].request).toEqual({
      sourcePath: "workbook.xlsx",
      sourceLocale: "en",
      locale: "en",
      importSettings,
    });
  });

  it("drops column filters that find no cell, so a wrong column never empties the file", async () => {
    extract.mockResolvedValueOnce(header).mockResolvedValueOnce({ "Sheet1!A1": "Total" });
    await expect(
      readWorkbookStrings({ content, sourceLocale: "en", importSettings }),
    ).resolves.toEqual({ "Sheet1!A1": "Total" });
    expect(extract.mock.calls[1]![0].request.importSettings.excel).toEqual({
      columns: {},
      headersFooters: true,
    });
  });

  it("keeps skipping sheets when it drops the columns", async () => {
    extract.mockResolvedValueOnce({}).mockResolvedValueOnce({ "Site!A1": "Total" });
    await readWorkbookStrings({
      content,
      sourceLocale: "en",
      importSettings: {
        ...importSettings,
        excel: { columns: { source: 7 }, skippedSheets: ["Notes"] },
      },
    });
    expect(extract.mock.calls[1]![0].request.importSettings.excel).toEqual({
      columns: {},
      skippedSheets: ["Notes"],
    });
  });

  it("reads a translated copy only through the settings", async () => {
    extract.mockResolvedValue(header);
    await readWorkbookStrings({
      content,
      sourceLocale: "en",
      targetLocale: "de",
      importSettings,
    });
    expect(extract).toHaveBeenCalledOnce();
    expect(extract.mock.calls[0]![0].request).toMatchObject({ sourceLocale: "en", locale: "de" });
  });

  it("says when the file cannot be read, and leaves other failures to a retry", async () => {
    const failure = (status: number) =>
      new GoSvcClientError({ code: "extract_failed", message: "no", status });
    const read = () => readWorkbookStrings({ content, sourceLocale: "en", importSettings });
    extract.mockRejectedValueOnce(failure(422));
    await expect(read()).rejects.toThrow(/failed to extract entries.*not a valid Excel workbook/);
    const unavailable = failure(503);
    extract.mockRejectedValueOnce(unavailable);
    await expect(read()).rejects.toBe(unavailable);
  });
});
