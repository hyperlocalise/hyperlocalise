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

const mocks = vi.hoisted(() => ({
  claimSourceFileIngestStep: vi.fn(),
  getStoredFileMetadataStep: vi.fn(),
  createSourceIngestSandboxStep: vi.fn(),
  prepareSourceIngestSandboxStep: vi.fn(),
  writeSourceIngestFileStep: vi.fn(),
  extractSourceIngestEntriesStep: vi.fn(),
  extractBilingualDocumentEntriesStep: vi.fn(),
  extractWorkbookWithHeadersFootersStep: vi.fn(),
  extractOfficeWithAltTextStep: vi.fn(),
  extractOfficeSourceEntriesStep: vi.fn(),
  loadSourceFileImportSettingsStep: vi.fn(),
  loadSourceFileSegmentationStep: vi.fn(),
  writeSourceFileSegmentationSrxStep: vi.fn(),
  writeImportSettingsStep: vi.fn(),
  parseHlEntriesStep: vi.fn(),
  reconcileSourceFileTranslationKeysStep: vi.fn(),
  markSourceFileIngestStateStep: vi.fn(),
  dispatchSourceUploadAutomationsStep: vi.fn(),
  stopSourceIngestSandboxStep: vi.fn(),
  ensureImageVariantsForSourceFileStep: vi.fn(),
  ensureVideoVariantsForSourceFileStep: vi.fn(),
  markFileVariantsSourceOutdatedStep: vi.fn(),
  getProjectTargetLocalesStep: vi.fn(),
  getProjectSourceLocaleStep: vi.fn(),
  applyFigmaKeyMetadataStep: vi.fn(),
  addFigmaKeyTagsStep: vi.fn(),
}));
const cliRelease = vi.hoisted(() => ({ parsesOffice: false }));
vi.mock("workflow", () => ({ getWorkflowMetadata: () => ({ workflowRunId: "run" }) }));
const readScannedPdf = vi.hoisted(() => vi.fn());
vi.mock("./steps/source-file-ingest", () => mocks);
vi.mock("./steps/scanned-pdf", () => ({ readScannedPdf }));
vi.mock("./steps/translation-job", () => ({ getStoredFileContentStep: vi.fn(async () => "{}") }));
vi.mock("@/lib/translation/mp4-duration", () => ({
  assertMp4DurationSupported: () => ({ ok: true }),
}));
vi.mock("@/lib/translation/sandbox-cli-version", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/translation/sandbox-cli-version")>()),
  sandboxCliParsesOffice: () => cliRelease.parsesOffice,
}));

import { sourceFileIngestWorkflow } from "./source-file-ingest";

const event = {
  organizationId: "org",
  projectId: "project",
  sourceFileVersionId: "version",
  storedFileId: "stored",
  sourcePath: "en.json",
};

beforeEach(() => {
  vi.resetAllMocks();
  cliRelease.parsesOffice = false;
  mocks.claimSourceFileIngestStep.mockResolvedValue({
    repositorySourceFileId: "file",
    sourceHash: "hash",
  });
  mocks.getStoredFileMetadataStep.mockResolvedValue({ filename: "en.json" });
  mocks.createSourceIngestSandboxStep.mockResolvedValue({ sandboxId: "sandbox" });
  mocks.loadSourceFileImportSettingsStep.mockResolvedValue({
    html: { excludedElements: [], icuSubfilter: false },
    json: {
      keyPaths: [],
      excludeKeyPaths: [],
      contextFields: [],
      characterLimitFields: [],
      htmlSubfilter: false,
      icuSubfilter: false,
    },
    excel: { columns: {} },
  });
  mocks.loadSourceFileSegmentationStep.mockResolvedValue({ enabled: false, template: "default" });
  mocks.writeSourceFileSegmentationSrxStep.mockResolvedValue({});
  mocks.writeImportSettingsStep.mockResolvedValue(null);
  mocks.extractSourceIngestEntriesStep.mockResolvedValue({});
  mocks.parseHlEntriesStep.mockResolvedValue([]);
  mocks.reconcileSourceFileTranslationKeysStep.mockResolvedValue({ status: "ingested" });
  mocks.stopSourceIngestSandboxStep.mockResolvedValue(undefined);
});

describe("sourceFileIngestWorkflow reconciliation", () => {
  it("reconciles a valid empty snapshot before dispatching automations", async () => {
    await sourceFileIngestWorkflow(event);
    expect(mocks.writeSourceIngestFileStep).toHaveBeenCalledWith(
      expect.anything(),
      "en.json",
      { id: "stored", organizationId: "org" },
      { sourceTextOnly: true },
    );
    expect(mocks.reconcileSourceFileTranslationKeysStep).toHaveBeenCalledWith({
      organizationId: "org",
      projectId: "project",
      repositorySourceFileId: "file",
      sourceFileVersionId: "version",
      workflowRunId: "run",
      entries: [],
      sourcePath: "en.json",
      storedFileId: "stored",
    });
    expect(mocks.dispatchSourceUploadAutomationsStep).toHaveBeenCalledOnce();
    expect(mocks.markSourceFileIngestStateStep).not.toHaveBeenCalled();
  });

  it("preserves keys when parsing fails", async () => {
    mocks.parseHlEntriesStep.mockRejectedValue(new Error("Invalid input"));
    await expect(sourceFileIngestWorkflow(event)).rejects.toThrow("Invalid input");
    expect(mocks.reconcileSourceFileTranslationKeysStep).not.toHaveBeenCalled();
    expect(mocks.dispatchSourceUploadAutomationsStep).not.toHaveBeenCalled();
    expect(mocks.markSourceFileIngestStateStep).toHaveBeenCalledWith(
      expect.objectContaining({ ingestState: "failed" }),
    );
    expect(mocks.stopSourceIngestSandboxStep).toHaveBeenCalledWith("sandbox");
  });

  it("does not dispatch superseded snapshots", async () => {
    mocks.reconcileSourceFileTranslationKeysStep.mockResolvedValue({ status: "superseded" });
    await expect(sourceFileIngestWorkflow(event)).resolves.toEqual({
      status: "skipped",
      reason: "superseded",
    });
    expect(mocks.dispatchSourceUploadAutomationsStep).not.toHaveBeenCalled();
  });

  it("does not mark committed ingestion failed when downstream dispatch fails", async () => {
    mocks.dispatchSourceUploadAutomationsStep.mockRejectedValue(new Error("Dispatch failed"));
    await expect(sourceFileIngestWorkflow(event)).rejects.toThrow("Dispatch failed");
    expect(mocks.markSourceFileIngestStateStep).not.toHaveBeenCalled();
  });
});

describe("sourceFileIngestWorkflow scanned PDFs", () => {
  beforeEach(() => {
    mocks.getStoredFileMetadataStep.mockResolvedValue({ filename: "scan.pdf" });
    mocks.extractSourceIngestEntriesStep.mockResolvedValue("scanned_pdf");
  });

  it("makes strings of the text read from the scan", async () => {
    readScannedPdf.mockResolvedValue({ ok: true, pages: [["Terms", "Rent"], [], ["Signature"]] });

    await sourceFileIngestWorkflow({ ...event, sourcePath: "scan.pdf" });

    expect(readScannedPdf).toHaveBeenCalledWith({
      organizationId: "org",
      projectId: "project",
      storedFileId: "stored",
    });
    expect(mocks.parseHlEntriesStep).toHaveBeenCalledWith({
      "page-1#1": { text: "Terms", context: "Page 1, block 1", position: 1 },
      "page-1#2": { text: "Rent", context: "Page 1, block 2", position: 2 },
      "page-3#1": { text: "Signature", context: "Page 3, block 1", position: 3 },
    });
    expect(mocks.reconcileSourceFileTranslationKeysStep).toHaveBeenCalledOnce();
  });

  it("fails the import with the reason the scan was not read", async () => {
    readScannedPdf.mockResolvedValue({ ok: false, reason: "this PDF is a scan of 201 pages" });

    await expect(sourceFileIngestWorkflow({ ...event, sourcePath: "scan.pdf" })).rejects.toThrow();

    expect(mocks.markSourceFileIngestStateStep).toHaveBeenCalledWith(
      expect.objectContaining({
        ingestState: "failed",
        ingestError: "this PDF is a scan of 201 pages",
      }),
    );
    expect(mocks.reconcileSourceFileTranslationKeysStep).not.toHaveBeenCalled();
  });
});

describe("sourceFileIngestWorkflow import settings", () => {
  it("has hl entries read a JSON file through its Import filters", async () => {
    mocks.writeSourceFileSegmentationSrxStep.mockResolvedValue({ srxFlag: "default" });
    mocks.writeImportSettingsStep.mockResolvedValue(".hl-import-settings.json");

    await sourceFileIngestWorkflow(event);

    expect(mocks.writeImportSettingsStep).toHaveBeenCalledWith(
      "sandbox",
      event.sourcePath,
      expect.objectContaining({ json: expect.any(Object) }),
    );
    expect(mocks.extractSourceIngestEntriesStep).toHaveBeenCalledWith("sandbox", "en.json", {
      srx: "default",
      importSettingsPath: ".hl-import-settings.json",
    });
  });

  it("has hl entries read a workbook through its column mapping", async () => {
    cliRelease.parsesOffice = true;
    mocks.getStoredFileMetadataStep.mockResolvedValue({ filename: "strings.xlsx" });
    mocks.getProjectSourceLocaleStep.mockResolvedValue("en-US");
    mocks.writeImportSettingsStep.mockResolvedValue(".hl-import-settings.json");

    await sourceFileIngestWorkflow({ ...event, sourcePath: "copy/strings.xlsx" });

    expect(mocks.writeImportSettingsStep).toHaveBeenCalledWith(
      "sandbox",
      "copy/strings.xlsx",
      expect.objectContaining({ excel: expect.any(Object) }),
    );
    expect(mocks.extractSourceIngestEntriesStep).toHaveBeenCalledWith("sandbox", "strings.xlsx", {
      sourceLocale: "en-US",
      locale: "en-US",
      importSettingsPath: ".hl-import-settings.json",
    });
    expect(mocks.parseHlEntriesStep).toHaveBeenCalledWith({});
  });

  it("extracts without import settings when the file has no JSON filters", async () => {
    await sourceFileIngestWorkflow(event);

    expect(mocks.extractSourceIngestEntriesStep).toHaveBeenCalledWith("sandbox", "en.json", {
      srx: undefined,
    });
  });
});

describe("sourceFileIngestWorkflow Figma plugin files", () => {
  const figmaEvent = { ...event, sourcePath: "figma/files/checkout-e0ezstb7/home-0-1.json" };
  const parsed = [{ key: "figma.k.A", text: "Pay now", context: null, type: "string" }];
  const enriched = [{ ...parsed[0]!, context: "Checkout › Payment", maxLength: 12 }];

  it("puts Figma context on entries and labels on keys after reconcile", async () => {
    mocks.parseHlEntriesStep.mockResolvedValue(parsed);
    mocks.applyFigmaKeyMetadataStep.mockResolvedValue({ entries: enriched, tags: ["checkout"] });

    await sourceFileIngestWorkflow(figmaEvent);

    expect(mocks.applyFigmaKeyMetadataStep).toHaveBeenCalledWith({
      storedFileId: "stored",
      organizationId: "org",
      entries: parsed,
    });
    expect(mocks.reconcileSourceFileTranslationKeysStep).toHaveBeenCalledWith(
      expect.objectContaining({ entries: enriched }),
    );
    expect(mocks.addFigmaKeyTagsStep).toHaveBeenCalledWith({
      organizationId: "org",
      projectId: "project",
      repositorySourceFileId: "file",
      keys: ["figma.k.A"],
      tags: ["checkout"],
    });
  });

  it("skips labels when there are none or the snapshot was superseded", async () => {
    mocks.parseHlEntriesStep.mockResolvedValue(parsed);
    mocks.applyFigmaKeyMetadataStep.mockResolvedValue({ entries: parsed, tags: [] });
    await sourceFileIngestWorkflow(figmaEvent);
    expect(mocks.addFigmaKeyTagsStep).not.toHaveBeenCalled();

    mocks.applyFigmaKeyMetadataStep.mockResolvedValue({ entries: parsed, tags: ["checkout"] });
    mocks.reconcileSourceFileTranslationKeysStep.mockResolvedValue({ status: "superseded" });
    await sourceFileIngestWorkflow(figmaEvent);
    expect(mocks.addFigmaKeyTagsStep).not.toHaveBeenCalled();
  });

  it("does not read Figma metadata for other files", async () => {
    await sourceFileIngestWorkflow(event);
    expect(mocks.applyFigmaKeyMetadataStep).not.toHaveBeenCalled();
  });
});

describe("sourceFileIngestWorkflow documents", () => {
  it("extracts markdown keys and still ensures image variants", async () => {
    mocks.getProjectTargetLocalesStep.mockResolvedValue(["fr"]);
    mocks.parseHlEntriesStep.mockResolvedValue([
      { key: "md.Heading[0]", text: "Intro", context: null, type: "string" },
    ]);

    await expect(
      sourceFileIngestWorkflow({ ...event, sourcePath: "docs/intro.md" }),
    ).resolves.toEqual({
      status: "ingested",
      importedKeyCount: 1,
    });
    expect(mocks.ensureImageVariantsForSourceFileStep).toHaveBeenCalledWith(
      expect.objectContaining({ sourcePath: "docs/intro.md" }),
    );
    expect(mocks.extractSourceIngestEntriesStep).toHaveBeenCalled();
    expect(mocks.reconcileSourceFileTranslationKeysStep).toHaveBeenCalledWith(
      expect.objectContaining({
        entries: [{ key: "md.Heading[0]", text: "Intro", context: null, type: "string" }],
      }),
    );
    expect(mocks.ensureVideoVariantsForSourceFileStep).not.toHaveBeenCalled();
  });

  it("stores the HTML keys hl entries reads", async () => {
    mocks.getProjectTargetLocalesStep.mockResolvedValue(["fr"]);
    mocks.parseHlEntriesStep.mockResolvedValue([
      { key: "html.body.p", text: "Hello", context: null, type: "string" },
    ]);

    await expect(
      sourceFileIngestWorkflow({ ...event, sourcePath: "pages/home.html" }),
    ).resolves.toEqual({
      status: "ingested",
      importedKeyCount: 1,
    });
    expect(mocks.parseHlEntriesStep).toHaveBeenCalledWith({});
    // Reconcile gets the source too, to move split-key translations onto sentence keys.
    expect(mocks.reconcileSourceFileTranslationKeysStep).toHaveBeenCalledWith(
      expect.objectContaining({ sourcePath: "pages/home.html", storedFileId: "stored" }),
    );
  });

  it("does not extract keys for binary image files", async () => {
    mocks.getProjectTargetLocalesStep.mockResolvedValue(["fr"]);
    await expect(sourceFileIngestWorkflow({ ...event, sourcePath: "hero.png" })).resolves.toEqual({
      status: "ingested",
      importedKeyCount: 0,
    });
    expect(mocks.ensureImageVariantsForSourceFileStep).toHaveBeenCalled();
    expect(mocks.extractSourceIngestEntriesStep).not.toHaveBeenCalled();
    expect(mocks.reconcileSourceFileTranslationKeysStep).not.toHaveBeenCalled();
  });

  it("marks translated images and videos outdated on a new source file", async () => {
    mocks.getProjectTargetLocalesStep.mockResolvedValue(["fr"]);
    await sourceFileIngestWorkflow({ ...event, sourcePath: "hero.png" });
    expect(mocks.markFileVariantsSourceOutdatedStep).toHaveBeenLastCalledWith({
      kind: "image",
      organizationId: "org",
      projectId: "project",
      sourcePath: "hero.png",
      repositorySourceFileId: "file",
      sourceFileVersionId: "version",
    });
    await sourceFileIngestWorkflow({ ...event, sourcePath: "intro.mp4" });
    expect(mocks.markFileVariantsSourceOutdatedStep).toHaveBeenLastCalledWith(
      expect.objectContaining({ kind: "video", sourcePath: "intro.mp4" }),
    );
  });

  it("marks nothing outdated when a file is read again or holds strings", async () => {
    mocks.getProjectTargetLocalesStep.mockResolvedValue(["fr"]);
    await sourceFileIngestWorkflow({ ...event, sourcePath: "hero.png", reingest: true });
    await sourceFileIngestWorkflow(event);
    expect(mocks.markFileVariantsSourceOutdatedStep).not.toHaveBeenCalled();
  });
});

describe("sourceFileIngestWorkflow Office files", () => {
  const xlsxEntry = { key: "home.title", text: "Home", context: null, type: "string" };

  it("extracts Excel segments in-process and reconciles them without a sandbox", async () => {
    mocks.getProjectTargetLocalesStep.mockResolvedValue(["fr"]);
    mocks.extractOfficeSourceEntriesStep.mockResolvedValue([xlsxEntry]);

    await expect(
      sourceFileIngestWorkflow({ ...event, sourcePath: "copy/strings.xlsx" }),
    ).resolves.toEqual({ status: "ingested", importedKeyCount: 1 });
    expect(mocks.extractOfficeSourceEntriesStep).toHaveBeenCalledWith({
      organizationId: "org",
      projectId: "project",
      storedFileId: "stored",
      sourcePath: "copy/strings.xlsx",
      excelImportSettings: { columns: {} },
    });
    expect(mocks.reconcileSourceFileTranslationKeysStep).toHaveBeenCalledWith(
      expect.objectContaining({ entries: [xlsxEntry] }),
    );
    expect(mocks.dispatchSourceUploadAutomationsStep).toHaveBeenCalledOnce();
    expect(mocks.createSourceIngestSandboxStep).not.toHaveBeenCalled();
    expect(mocks.markSourceFileIngestStateStep).not.toHaveBeenCalled();
  });

  it("re-keys a legacy Office upload without firing upload automations again", async () => {
    mocks.getProjectTargetLocalesStep.mockResolvedValue(["fr"]);
    mocks.extractOfficeSourceEntriesStep.mockResolvedValue([xlsxEntry]);

    await expect(
      sourceFileIngestWorkflow({ ...event, sourcePath: "copy/strings.xlsx", reingest: true }),
    ).resolves.toEqual({ status: "ingested", importedKeyCount: 1 });
    expect(mocks.reconcileSourceFileTranslationKeysStep).toHaveBeenCalledOnce();
    expect(mocks.dispatchSourceUploadAutomationsStep).not.toHaveBeenCalled();
  });

  it("marks the version failed when the workbook cannot be read", async () => {
    mocks.getProjectTargetLocalesStep.mockResolvedValue(["fr"]);
    mocks.extractOfficeSourceEntriesStep.mockRejectedValue(
      new Error("failed to extract entries from the Office file: invalid_xlsx"),
    );

    await expect(
      sourceFileIngestWorkflow({ ...event, sourcePath: "copy/strings.xlsx" }),
    ).rejects.toThrow("invalid_xlsx");
    expect(mocks.reconcileSourceFileTranslationKeysStep).not.toHaveBeenCalled();
    expect(mocks.markSourceFileIngestStateStep).toHaveBeenCalledWith(
      expect.objectContaining({
        ingestState: "failed",
        ingestError: "the file format could not be parsed into translation keys",
      }),
    );
  });

  it("stores the parser's own reason when hl entries cannot parse the file", async () => {
    mocks.extractSourceIngestEntriesStep.mockRejectedValue(
      new Error(
        "failed to extract entries for strings.json: exitCode=1; parser error: json decode: unexpected end of JSON input",
      ),
    );

    await expect(sourceFileIngestWorkflow(event)).rejects.toThrow("failed to extract entries");
    expect(mocks.markSourceFileIngestStateStep).toHaveBeenCalledWith(
      expect.objectContaining({
        ingestState: "failed",
        ingestError: "the file could not be parsed: json decode: unexpected end of JSON input",
      }),
    );
  });

  it("parses Excel segments with hl entries once the sandbox CLI reads workbooks", async () => {
    cliRelease.parsesOffice = true;
    mocks.getStoredFileMetadataStep.mockResolvedValue({ filename: "strings.xlsx" });
    mocks.getProjectSourceLocaleStep.mockResolvedValue("en-US");
    mocks.parseHlEntriesStep.mockResolvedValue([xlsxEntry]);

    await expect(
      sourceFileIngestWorkflow({ ...event, sourcePath: "copy/strings.xlsx" }),
    ).resolves.toEqual({ status: "ingested", importedKeyCount: 1 });
    expect(mocks.extractSourceIngestEntriesStep).toHaveBeenCalledWith("sandbox", "strings.xlsx", {
      sourceLocale: "en-US",
      locale: "en-US",
    });
    expect(mocks.loadSourceFileSegmentationStep).not.toHaveBeenCalled();
    expect(mocks.extractOfficeSourceEntriesStep).not.toHaveBeenCalled();
    expect(mocks.markSourceFileIngestStateStep).not.toHaveBeenCalled();
    expect(mocks.reconcileSourceFileTranslationKeysStep).toHaveBeenCalledWith(
      expect.objectContaining({ entries: [xlsxEntry] }),
    );
    expect(mocks.stopSourceIngestSandboxStep).toHaveBeenCalledWith("sandbox");
  });

  it("always keys legacy .xls workbooks in-process", async () => {
    cliRelease.parsesOffice = true;
    mocks.getProjectTargetLocalesStep.mockResolvedValue(["fr"]);
    mocks.extractOfficeSourceEntriesStep.mockResolvedValue([xlsxEntry]);

    await expect(
      sourceFileIngestWorkflow({ ...event, sourcePath: "copy/strings.xls" }),
    ).resolves.toEqual({ status: "ingested", importedKeyCount: 1 });
    expect(mocks.extractOfficeSourceEntriesStep).toHaveBeenCalledWith(
      expect.objectContaining({ sourcePath: "copy/strings.xls" }),
    );
    expect(mocks.createSourceIngestSandboxStep).not.toHaveBeenCalled();
  });

  it("keys Word and PowerPoint files in-process until the sandbox CLI parses them", async () => {
    mocks.getProjectTargetLocalesStep.mockResolvedValue(["fr"]);
    const paragraph = { key: "word/document.xml#0", text: "Launch plan", context: null };
    mocks.extractOfficeSourceEntriesStep.mockResolvedValue([paragraph]);

    for (const sourcePath of ["docs/report.docx", "decks/launch.pptx"]) {
      await expect(sourceFileIngestWorkflow({ ...event, sourcePath })).resolves.toEqual({
        status: "ingested",
        importedKeyCount: 1,
      });
      expect(mocks.extractOfficeSourceEntriesStep).toHaveBeenCalledWith(
        expect.objectContaining({ sourcePath }),
      );
    }
    expect(mocks.createSourceIngestSandboxStep).not.toHaveBeenCalled();
  });

  it("parses PDF blocks with hl entries and no SRX", async () => {
    mocks.getStoredFileMetadataStep.mockResolvedValue({ filename: "handbook.pdf" });
    const block = { key: "page-1#1", text: "Welcome", context: "Page 1, block 1" };
    mocks.parseHlEntriesStep.mockResolvedValue([block]);

    await expect(
      sourceFileIngestWorkflow({ ...event, sourcePath: "docs/handbook.pdf" }),
    ).resolves.toEqual({ status: "ingested", importedKeyCount: 1 });
    expect(mocks.extractSourceIngestEntriesStep).toHaveBeenCalledWith(
      "sandbox",
      "handbook.pdf",
      {},
    );
    expect(mocks.loadSourceFileSegmentationStep).not.toHaveBeenCalled();
    expect(mocks.extractOfficeSourceEntriesStep).not.toHaveBeenCalled();
  });

  it("parses Word paragraphs with hl entries and no SRX once the CLI reads them", async () => {
    cliRelease.parsesOffice = true;
    const paragraph = { key: "word/document.xml#0", text: "Launch plan", context: null };
    mocks.getStoredFileMetadataStep.mockResolvedValue({ filename: "report.docx" });
    mocks.parseHlEntriesStep.mockResolvedValue([paragraph]);

    await expect(
      sourceFileIngestWorkflow({ ...event, sourcePath: "docs/report.docx" }),
    ).resolves.toEqual({ status: "ingested", importedKeyCount: 1 });
    expect(mocks.extractSourceIngestEntriesStep).toHaveBeenCalledWith("sandbox", "report.docx", {});
    expect(mocks.loadSourceFileSegmentationStep).not.toHaveBeenCalled();
    expect(mocks.getProjectSourceLocaleStep).not.toHaveBeenCalled();
    expect(mocks.extractOfficeSourceEntriesStep).not.toHaveBeenCalled();
  });
});

describe("sourceFileIngestWorkflow for a Trados or memoQ file", () => {
  it("reads it without a sandbox, whose CLI does not know these files", async () => {
    const entries = { "a#segment=1": "One." };
    mocks.extractBilingualDocumentEntriesStep.mockResolvedValue(entries);
    mocks.parseHlEntriesStep.mockResolvedValue([{ key: "a#segment=1", text: "One." }]);
    mocks.reconcileSourceFileTranslationKeysStep.mockResolvedValue({ status: "reconciled" });

    await expect(
      sourceFileIngestWorkflow({ ...event, sourcePath: "docs/menu.sdlxliff" }),
    ).resolves.toEqual({ status: "ingested", importedKeyCount: 1 });

    expect(mocks.parseHlEntriesStep).toHaveBeenCalledWith(entries);
    expect(mocks.createSourceIngestSandboxStep).not.toHaveBeenCalled();
  });
});

describe("sourceFileIngestWorkflow for a workbook with page headers and footers", () => {
  it("reads it without a sandbox, whose CLI does not know the setting", async () => {
    cliRelease.parsesOffice = true;
    const entries = { "Sheet1!header:left": "Report" };
    const importSettings = { excel: { columns: {}, headersFooters: true } };
    mocks.loadSourceFileImportSettingsStep.mockResolvedValue(importSettings);
    mocks.extractWorkbookWithHeadersFootersStep.mockResolvedValue(entries);
    mocks.parseHlEntriesStep.mockResolvedValue([{ key: "Sheet1!header:left", text: "Report" }]);

    await expect(
      sourceFileIngestWorkflow({ ...event, sourcePath: "copy/prices.xlsx" }),
    ).resolves.toEqual({ status: "ingested", importedKeyCount: 1 });

    expect(mocks.extractWorkbookWithHeadersFootersStep).toHaveBeenCalledExactlyOnceWith({
      organizationId: "org",
      projectId: "project",
      storedFileId: "stored",
      importSettings,
    });
    expect(mocks.parseHlEntriesStep).toHaveBeenCalledWith(entries);
    expect(mocks.createSourceIngestSandboxStep).not.toHaveBeenCalled();
  });
});

describe("sourceFileIngestWorkflow for a Word file with picture descriptions", () => {
  it("reads it without a sandbox, whose CLI does not know the setting", async () => {
    cliRelease.parsesOffice = true;
    const entries = { "word/document.xml#alt:0": "A map" };
    const importSettings = { excel: { columns: {} }, office: { altText: true } };
    mocks.loadSourceFileImportSettingsStep.mockResolvedValue(importSettings);
    mocks.extractOfficeWithAltTextStep.mockResolvedValue(entries);
    mocks.parseHlEntriesStep.mockResolvedValue([{ key: "word/document.xml#alt:0", text: "A map" }]);

    await expect(
      sourceFileIngestWorkflow({ ...event, sourcePath: "docs/guide.docx" }),
    ).resolves.toEqual({ status: "ingested", importedKeyCount: 1 });

    expect(mocks.extractOfficeWithAltTextStep).toHaveBeenCalledExactlyOnceWith({
      organizationId: "org",
      storedFileId: "stored",
      sourcePath: "docs/guide.docx",
      importSettings,
    });
    expect(mocks.parseHlEntriesStep).toHaveBeenCalledWith(entries);
    expect(mocks.createSourceIngestSandboxStep).not.toHaveBeenCalled();
  });
});
