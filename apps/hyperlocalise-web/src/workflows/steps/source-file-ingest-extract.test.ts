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

const { extractSandboxEntriesMock, readStoredFileMock, writeFileToSandboxMock } = vi.hoisted(
  () => ({
    extractSandboxEntriesMock: vi.fn(),
    writeFileToSandboxMock: vi.fn(),
    readStoredFileMock: vi.fn(),
  }),
);

vi.mock("./translation-job", () => ({ getStoredFileContentStep: readStoredFileMock }));

vi.mock("@/lib/translation/sandbox", () => ({
  extractSandboxEntries: extractSandboxEntriesMock,
  writeFileToSandbox: writeFileToSandboxMock,
}));

import { extractSourceIngestEntriesStep, writeSourceIngestFileStep } from "./source-file-ingest";

describe("extractSourceIngestEntriesStep", () => {
  beforeEach(() => {
    extractSandboxEntriesMock.mockReset();
  });

  it("reads the file through its import filters", async () => {
    extractSandboxEntriesMock.mockResolvedValue({ ok: true, entries: { "a.content": "Hi" } });

    await expect(
      extractSourceIngestEntriesStep("sandbox", "records.json", {
        importSettingsPath: ".hl-import-settings.json",
      }),
    ).resolves.toEqual({ "a.content": "Hi" });
    expect(extractSandboxEntriesMock).toHaveBeenCalledOnce();
    expect(extractSandboxEntriesMock).toHaveBeenCalledWith(
      "sandbox",
      "records.json",
      expect.objectContaining({ importSettingsPath: ".hl-import-settings.json" }),
    );
  });

  it("keeps the unfiltered reading when the filters read nothing", async () => {
    extractSandboxEntriesMock
      .mockResolvedValueOnce({ ok: true, entries: {} })
      .mockResolvedValueOnce({ ok: true, entries: { "a.content": "Hi", "a.note": "Note" } });

    await expect(
      extractSourceIngestEntriesStep("sandbox", "records.json", {
        importSettingsPath: ".hl-import-settings.json",
      }),
    ).resolves.toEqual({ "a.content": "Hi", "a.note": "Note" });
    expect(extractSandboxEntriesMock).toHaveBeenLastCalledWith(
      "sandbox",
      "records.json",
      expect.objectContaining({ importSettingsPath: undefined }),
    );
  });
});

describe("extractSourceIngestEntriesStep for a PDF", () => {
  it("reports a scan, and still fails for a damaged file", async () => {
    const failWith = (reason: string) =>
      extractSandboxEntriesMock.mockResolvedValue({
        ok: false,
        exitCode: 1,
        output: `Error: translation file parser: parse "scan.pdf": ${reason}`,
      });
    failWith("pdf has no readable text layer");
    await expect(extractSourceIngestEntriesStep("sandbox", "scan.pdf")).resolves.toBe(
      "scanned_pdf",
    );
    failWith("malformed pdf");
    await expect(extractSourceIngestEntriesStep("sandbox", "scan.pdf")).rejects.toThrow(
      "malformed pdf",
    );
  });
});

describe("extractSourceIngestEntriesStep for a file that is not UTF-8", () => {
  const extract = () =>
    extractSourceIngestEntriesStep("sandbox", "prices.csv", { unreadableText: true });

  it("refuses strings that lost letters, with advice", async () => {
    extractSandboxEntriesMock.mockResolvedValue({ ok: true, entries: { title: "Caf\uFFFD" } });
    await expect(extract()).rejects.toThrow("the file is not saved as UTF-8");
  });

  it("gives the same reason when the parser could not read the file", async () => {
    extractSandboxEntriesMock.mockResolvedValue({
      ok: false,
      exitCode: 1,
      output: 'translation file parser: parse "prices.csv": csv key column not found',
    });
    await expect(extract()).rejects.toThrow("the file is not saved as UTF-8");
  });

  it("reads a file whose strings are whole", async () => {
    extractSandboxEntriesMock.mockResolvedValue({ ok: true, entries: { title: "Coffee" } });
    await expect(extract()).resolves.toEqual({ title: "Coffee" });
  });
});

describe("writeSourceIngestFileStep", () => {
  const xliff = Buffer.from("<source>Pay</source><target>Payer</target>");
  const written = async (filename: string, options?: { sourceTextOnly?: boolean }) => {
    writeFileToSandboxMock.mockReset();
    readStoredFileMock.mockResolvedValue(xliff);
    await writeSourceIngestFileStep(
      "sandbox",
      filename,
      { id: "stored", organizationId: "org" },
      options,
    );
    expect(readStoredFileMock).toHaveBeenLastCalledWith("stored", "org");
    return String(writeFileToSandboxMock.mock.calls[0]?.[2]);
  };

  it("leaves the translations out of an XLIFF source file only", async () => {
    expect(await written("checkout.xliff", { sourceTextOnly: true })).toBe("<source>Pay</source>");
    // A translation file is read for its targets.
    expect(await written("checkout.xliff")).toBe(xliff.toString());
    expect(await written("page.html", { sourceTextOnly: true })).toBe(xliff.toString());
  });
});
