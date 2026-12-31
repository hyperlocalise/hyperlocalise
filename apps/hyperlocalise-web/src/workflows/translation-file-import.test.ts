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

const ingestSteps = vi.hoisted(() => ({
  createSourceIngestSandboxStep: vi.fn(),
  extractWorkbookStringsStep: vi.fn(),
  extractOfficeWithAltTextStep: vi.fn(),
  getProjectSourceLocaleStep: vi.fn(),
  getStoredFileMetadataStep: vi.fn(),
  loadSourceFileImportSettingsByPathStep: vi.fn(),
  prepareSourceIngestSandboxStep: vi.fn(),
  stopSourceIngestSandboxStep: vi.fn(),
  writeImportSettingsStep: vi.fn(),
  writeSourceIngestFileStep: vi.fn(),
}));
const importSteps = vi.hoisted(() => ({
  enqueueFileTranslationsImportedActivityStep: vi.fn(),
  extractTranslationImportEntriesStep: vi.fn(),
  extractOfficeTranslationImportEntriesStep: vi.fn(),
  importTranslationsFromEntriesStep: vi.fn(),
  importBilingualDocumentStep: vi.fn(),
  readXliffUnitKeyAliasesStep: vi.fn(),
  readYamlSourceLocaleRootStep: vi.fn(),
  getSourceIngestReadinessStep: vi.fn(),
  recordTranslationFileImportStateStep: vi.fn(),
}));
const cliRelease = vi.hoisted(() => ({ parsesOffice: false }));
const workflowRuntime = vi.hoisted(() => ({ sleep: vi.fn() }));

vi.mock("workflow", () => workflowRuntime);
vi.mock("./steps/source-file-ingest", () => ingestSteps);
vi.mock("./steps/translation-file-import", () => importSteps);
vi.mock("@/lib/translation/sandbox-cli-version", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/translation/sandbox-cli-version")>()),
  sandboxCliParsesOffice: () => cliRelease.parsesOffice,
}));

import { NOT_UTF8_REASON } from "@/lib/projects/files/text-file-encoding";

import { translationFileImportWorkflow } from "./translation-file-import";

const event = {
  organizationId: "org",
  projectId: "project",
  storedFileId: "stored",
  sourcePath: "copy/strings.xlsx",
  targetLocale: "fr-FR",
  actorUserId: "user",
};

beforeEach(() => {
  vi.resetAllMocks();
  cliRelease.parsesOffice = false;
  ingestSteps.getStoredFileMetadataStep.mockResolvedValue({ filename: "strings.xlsx" });
  ingestSteps.createSourceIngestSandboxStep.mockResolvedValue({ sandboxId: "sandbox" });
  ingestSteps.getProjectSourceLocaleStep.mockResolvedValue("en-US");
  ingestSteps.loadSourceFileImportSettingsByPathStep.mockResolvedValue(null);
  ingestSteps.writeImportSettingsStep.mockResolvedValue(null);
  ingestSteps.stopSourceIngestSandboxStep.mockResolvedValue(undefined);
  importSteps.extractTranslationImportEntriesStep.mockResolvedValue({ "home.title": "Accueil" });
  importSteps.extractOfficeTranslationImportEntriesStep.mockResolvedValue({
    "home.title": "Accueil",
  });
  importSteps.importTranslationsFromEntriesStep.mockResolvedValue({
    matched: 1,
    imported: 1,
    skipped: 0,
    empty: 0,
    unmatched: 0,
  });
  importSteps.getSourceIngestReadinessStep.mockResolvedValue("ready");
  importSteps.recordTranslationFileImportStateStep.mockResolvedValue(undefined);
  workflowRuntime.sleep.mockResolvedValue(undefined);
});

describe("translationFileImportWorkflow for a file that is not UTF-8", () => {
  it("says so, and imports nothing", async () => {
    ingestSteps.writeSourceIngestFileStep.mockResolvedValue({ unreadableText: true });
    importSteps.extractTranslationImportEntriesStep.mockRejectedValue(
      new Error(`failed to extract entries for prices.csv: ${NOT_UTF8_REASON}`),
    );

    await expect(
      translationFileImportWorkflow({ ...event, sourcePath: "copy/prices.csv" }),
    ).rejects.toThrow(NOT_UTF8_REASON);
    expect(importSteps.extractTranslationImportEntriesStep).toHaveBeenCalledWith(
      expect.objectContaining({ unreadableText: true }),
    );
    expect(importSteps.importTranslationsFromEntriesStep).not.toHaveBeenCalled();
    expect(importSteps.recordTranslationFileImportStateStep).toHaveBeenLastCalledWith(
      expect.objectContaining({ state: { status: "failed", error: "file_not_utf8" } }),
    );
  });
});

describe("translationFileImportWorkflow workbooks", () => {
  it("reads workbooks in-process until the sandbox CLI parses them", async () => {
    await expect(translationFileImportWorkflow(event)).resolves.toMatchObject({ imported: 1 });
    expect(importSteps.extractOfficeTranslationImportEntriesStep).toHaveBeenCalledWith({
      organizationId: "org",
      projectId: "project",
      storedFileId: "stored",
      sourcePath: "copy/strings.xlsx",
      targetLocale: "fr-FR",
    });
    expect(ingestSteps.createSourceIngestSandboxStep).not.toHaveBeenCalled();
  });

  it("reads Word documents in-process until the sandbox CLI parses them", async () => {
    await translationFileImportWorkflow({ ...event, sourcePath: "docs/report.docx" });
    expect(importSteps.extractOfficeTranslationImportEntriesStep).toHaveBeenCalledWith(
      expect.objectContaining({ sourcePath: "docs/report.docx" }),
    );
    expect(ingestSteps.createSourceIngestSandboxStep).not.toHaveBeenCalled();
  });

  it("always reads legacy .xls workbooks in-process", async () => {
    cliRelease.parsesOffice = true;

    await translationFileImportWorkflow({ ...event, sourcePath: "copy/legacy.xls" });
    expect(importSteps.extractOfficeTranslationImportEntriesStep).toHaveBeenCalledWith(
      expect.objectContaining({ sourcePath: "copy/legacy.xls" }),
    );
    expect(ingestSteps.createSourceIngestSandboxStep).not.toHaveBeenCalled();
  });

  it("passes the version branch into in-process Office extraction", async () => {
    cliRelease.parsesOffice = true;

    await translationFileImportWorkflow({
      ...event,
      sourcePath: "copy/legacy.xls",
      branchName: "feature-checkout",
    });
    expect(importSteps.extractOfficeTranslationImportEntriesStep).toHaveBeenCalledWith({
      organizationId: "org",
      projectId: "project",
      storedFileId: "stored",
      sourcePath: "copy/legacy.xls",
      targetLocale: "fr-FR",
      branchName: "feature-checkout",
    });
  });

  it("reads workbooks with hl entries and the project source locale", async () => {
    cliRelease.parsesOffice = true;

    await expect(translationFileImportWorkflow(event)).resolves.toMatchObject({ imported: 1 });
    expect(ingestSteps.loadSourceFileImportSettingsByPathStep).toHaveBeenCalledWith({
      organizationId: "org",
      projectId: "project",
      sourcePath: "copy/strings.xlsx",
      branchName: undefined,
    });
    expect(ingestSteps.writeImportSettingsStep).toHaveBeenCalledWith(
      "sandbox",
      "copy/strings.xlsx",
      null,
    );
    expect(importSteps.extractTranslationImportEntriesStep).toHaveBeenCalledWith({
      sandboxId: "sandbox",
      filePath: "strings.xlsx",
      targetLocale: "fr-FR",
      sourceLocale: "en-US",
    });
    expect(importSteps.importTranslationsFromEntriesStep).toHaveBeenCalledWith(
      expect.objectContaining({
        entries: { "home.title": "Accueil" },
        branchName: undefined,
      }),
    );
    expect(importSteps.extractOfficeTranslationImportEntriesStep).not.toHaveBeenCalled();
    expect(ingestSteps.stopSourceIngestSandboxStep).toHaveBeenCalledWith("sandbox");
  });

  it("has hl entries read a mapped workbook through its import settings", async () => {
    cliRelease.parsesOffice = true;
    const importSettings = { excel: { firstLineContainsHeader: false, columns: { source: 0 } } };
    ingestSteps.loadSourceFileImportSettingsByPathStep.mockResolvedValue(importSettings);
    ingestSteps.writeImportSettingsStep.mockResolvedValue(".hl-import-settings.json");

    await translationFileImportWorkflow({ ...event, branchName: "feature-checkout" });
    expect(ingestSteps.loadSourceFileImportSettingsByPathStep).toHaveBeenCalledWith({
      organizationId: "org",
      projectId: "project",
      sourcePath: "copy/strings.xlsx",
      branchName: "feature-checkout",
    });
    expect(ingestSteps.writeImportSettingsStep).toHaveBeenCalledWith(
      "sandbox",
      "copy/strings.xlsx",
      importSettings,
    );
    expect(importSteps.extractTranslationImportEntriesStep).toHaveBeenCalledWith({
      sandboxId: "sandbox",
      filePath: "strings.xlsx",
      targetLocale: "fr-FR",
      sourceLocale: "en-US",
      importSettingsPath: ".hl-import-settings.json",
    });
  });

  it("does not look up the source locale for other formats", async () => {
    cliRelease.parsesOffice = true;
    ingestSteps.getStoredFileMetadataStep.mockResolvedValue({ filename: "fr.json" });

    await translationFileImportWorkflow({ ...event, sourcePath: "locales/en.json" });
    expect(ingestSteps.getProjectSourceLocaleStep).not.toHaveBeenCalled();
    expect(importSteps.extractTranslationImportEntriesStep).toHaveBeenCalledWith(
      expect.objectContaining({ filePath: "en.json", sourceLocale: null }),
    );
  });

  it("passes the chosen status through and records what it saved", async () => {
    importSteps.importTranslationsFromEntriesStep.mockResolvedValue({
      matched: 9,
      imported: 7,
      skipped: 3,
      empty: 2,
      unmatched: 1,
      skippedKeys: { empty: ["a", "b"], unmatched: ["c"] },
    });

    await translationFileImportWorkflow({ ...event, importStatus: "needs_review" });
    expect(importSteps.importTranslationsFromEntriesStep).toHaveBeenCalledWith(
      expect.objectContaining({ status: "needs_review" }),
    );
    expect(
      importSteps.recordTranslationFileImportStateStep.mock.calls.map(([call]) => call.state),
    ).toEqual([
      { status: "importing" },
      {
        status: "imported",
        imported: 7,
        empty: 2,
        unmatched: 1,
        skippedKeys: { empty: ["a", "b"], unmatched: ["c"] },
      },
    ]);
  });

  it("reads an XLIFF upload as XLIFF when the source is another format", async () => {
    cliRelease.parsesOffice = true;
    ingestSteps.getStoredFileMetadataStep.mockResolvedValue({ filename: "client-fr.xliff" });

    await translationFileImportWorkflow({
      ...event,
      sourcePath: "locales/en.json",
      translationFilename: "client-fr.xliff",
    });
    expect(ingestSteps.loadSourceFileImportSettingsByPathStep).not.toHaveBeenCalled();
    expect(importSteps.extractTranslationImportEntriesStep).toHaveBeenCalledWith(
      expect.objectContaining({ filePath: "client-fr.xliff", sourceLocale: null }),
    );
    expect(importSteps.importTranslationsFromEntriesStep).toHaveBeenCalledWith(
      expect.objectContaining({ sourcePath: "locales/en.json" }),
    );
  });

  it("passes XLIFF unit names as key aliases when the source is another format", async () => {
    cliRelease.parsesOffice = true;
    ingestSteps.getStoredFileMetadataStep.mockResolvedValue({ filename: "common_fr.xliff" });
    importSteps.extractTranslationImportEntriesStep.mockResolvedValue({ u610579: "Préférences" });
    importSteps.readXliffUnitKeyAliasesStep.mockResolvedValue({
      u610579: "common.systemDefault",
    });

    await translationFileImportWorkflow({
      ...event,
      sourcePath: "locales/en/common.json",
      translationFilename: "common_fr.xliff",
    });
    expect(importSteps.readXliffUnitKeyAliasesStep).toHaveBeenCalledWith({
      organizationId: "org",
      storedFileId: "stored",
    });
    expect(importSteps.importTranslationsFromEntriesStep).toHaveBeenCalledWith(
      expect.objectContaining({
        entries: { u610579: "Préférences" },
        keyAliases: { u610579: "common.systemDefault" },
      }),
    );
  });

  it("keeps XLIFF unit ids alone when the source is XLIFF too", async () => {
    cliRelease.parsesOffice = true;
    ingestSteps.getStoredFileMetadataStep.mockResolvedValue({ filename: "app-fr.xliff" });

    await translationFileImportWorkflow({
      ...event,
      sourcePath: "locales/app.xliff",
      translationFilename: "app-fr.xliff",
    });
    expect(importSteps.readXliffUnitKeyAliasesStep).not.toHaveBeenCalled();
    expect(importSteps.importTranslationsFromEntriesStep).toHaveBeenCalledWith(
      expect.not.objectContaining({ keyAliases: expect.anything() }),
    );
  });

  it("matches a Rails file's keys to the source's when each starts with its own locale", async () => {
    importSteps.extractTranslationImportEntriesStep.mockResolvedValue({ "fr.title": "Accueil" });
    importSteps.readYamlSourceLocaleRootStep.mockResolvedValue("en");

    await translationFileImportWorkflow({ ...event, sourcePath: "config/locales/en.yml" });
    expect(importSteps.importTranslationsFromEntriesStep).toHaveBeenCalledWith(
      expect.objectContaining({
        entries: { "fr.title": "Accueil" },
        keyAliases: { "fr.title": "en.title" },
      }),
    );
  });

  it("leaves the keys of other YAML files alone", async () => {
    importSteps.extractTranslationImportEntriesStep.mockResolvedValue({ "fr.title": "Accueil" });
    importSteps.readYamlSourceLocaleRootStep.mockResolvedValue(null);

    await translationFileImportWorkflow({ ...event, sourcePath: "locales/messages.yaml" });
    expect(importSteps.importTranslationsFromEntriesStep).toHaveBeenCalledWith(
      expect.not.objectContaining({ keyAliases: expect.anything() }),
    );
  });

  it("matches keys as ingest stores them, without the line break a msgid ends in", async () => {
    importSteps.extractTranslationImportEntriesStep.mockResolvedValue({ "Hello\n": "Bonjour\n" });

    await translationFileImportWorkflow({ ...event, sourcePath: "locales/messages.po" });
    expect(importSteps.importTranslationsFromEntriesStep).toHaveBeenCalledWith(
      expect.objectContaining({ entries: { Hello: "Bonjour\n" } }),
    );
  });

  it("reads the page headers and footers of a workbook whose import settings translate them", async () => {
    cliRelease.parsesOffice = true;
    const importSettings = { excel: { columns: {}, headersFooters: true } };
    ingestSteps.loadSourceFileImportSettingsByPathStep.mockResolvedValue(importSettings);
    ingestSteps.extractWorkbookStringsStep.mockResolvedValue({
      "Sheet1!header:left": { text: "Rapport" },
    });

    await translationFileImportWorkflow(event);
    expect(ingestSteps.extractWorkbookStringsStep).toHaveBeenCalledWith(
      expect.objectContaining({ storedFileId: "stored", targetLocale: "fr-FR", importSettings }),
    );
    expect(importSteps.importTranslationsFromEntriesStep).toHaveBeenCalledWith(
      expect.objectContaining({ entries: { "Sheet1!header:left": "Rapport" } }),
    );
    expect(ingestSteps.createSourceIngestSandboxStep).not.toHaveBeenCalled();
  });

  it("reads the picture descriptions of a deck whose import settings translate them", async () => {
    cliRelease.parsesOffice = true;
    const importSettings = { excel: { columns: {} }, office: { altText: true } };
    ingestSteps.loadSourceFileImportSettingsByPathStep.mockResolvedValue(importSettings);
    ingestSteps.extractOfficeWithAltTextStep.mockResolvedValue({
      "ppt/slides/slide1.xml#alt:2": { text: "Un plan" },
    });

    await translationFileImportWorkflow({ ...event, sourcePath: "decks/launch.pptx" });
    expect(ingestSteps.extractOfficeWithAltTextStep).toHaveBeenCalledWith({
      organizationId: "org",
      storedFileId: "stored",
      sourcePath: "decks/launch.pptx",
      importSettings,
    });
    expect(importSteps.importTranslationsFromEntriesStep).toHaveBeenCalledWith(
      expect.objectContaining({ entries: { "ppt/slides/slide1.xml#alt:2": "Un plan" } }),
    );
    expect(ingestSteps.createSourceIngestSandboxStep).not.toHaveBeenCalled();
  });

  it("reads an XLIFF upload for a workbook source in the sandbox, not as a workbook", async () => {
    await translationFileImportWorkflow({ ...event, translationFilename: "strings-fr.xlf" });
    expect(importSteps.extractOfficeTranslationImportEntriesStep).not.toHaveBeenCalled();
    expect(importSteps.extractTranslationImportEntriesStep).toHaveBeenCalledWith(
      expect.objectContaining({ filePath: "strings-fr.xlf", sourceLocale: null }),
    );
  });

  it("waits for the source file to be read before importing", async () => {
    importSteps.getSourceIngestReadinessStep
      .mockResolvedValueOnce("waiting")
      .mockResolvedValueOnce("waiting")
      .mockResolvedValue("ready");

    await expect(translationFileImportWorkflow(event)).resolves.toMatchObject({ imported: 1 });
    expect(workflowRuntime.sleep).toHaveBeenCalledTimes(2);
    expect(importSteps.recordTranslationFileImportStateStep.mock.calls[0]?.[0].state).toEqual({
      status: "waiting_for_source",
    });
  });

  it("stops without importing when the source file failed to read", async () => {
    importSteps.getSourceIngestReadinessStep.mockResolvedValue("failed");

    await expect(translationFileImportWorkflow(event)).resolves.toEqual({
      status: "failed",
      reason: "source_ingest_failed",
    });
    expect(importSteps.importTranslationsFromEntriesStep).not.toHaveBeenCalled();
    expect(importSteps.recordTranslationFileImportStateStep).toHaveBeenCalledWith({
      organizationId: "org",
      storedFileId: "stored",
      state: { status: "failed", error: "source_ingest_failed" },
    });
  });

  it("records a failed import before rethrowing", async () => {
    importSteps.extractOfficeTranslationImportEntriesStep.mockRejectedValue(new Error("bad file"));

    await expect(translationFileImportWorkflow(event)).rejects.toThrow("bad file");
    expect(importSteps.recordTranslationFileImportStateStep).toHaveBeenLastCalledWith(
      expect.objectContaining({ state: { status: "failed", error: "import_failed" } }),
    );
  });

  it("persists imported translations onto the named version branch", async () => {
    cliRelease.parsesOffice = true;
    ingestSteps.getStoredFileMetadataStep.mockResolvedValue({ filename: "fr.json" });

    await translationFileImportWorkflow({
      ...event,
      sourcePath: "locales/en.json",
      branchName: "feature-checkout",
    });
    expect(importSteps.importTranslationsFromEntriesStep).toHaveBeenCalledWith(
      expect.objectContaining({
        sourcePath: "locales/en.json",
        branchName: "feature-checkout",
      }),
    );
  });
});

describe("translationFileImportWorkflow for a Trados or memoQ file", () => {
  it("imports it with the status and lock of each segment", async () => {
    importSteps.importBilingualDocumentStep.mockResolvedValue({
      matched: 2,
      imported: 2,
      unchanged: 0,
      skipped: 0,
      empty: 0,
      unmatched: 0,
    });

    await expect(
      translationFileImportWorkflow({
        ...event,
        sourcePath: "docs/menu.mqxliff",
        translationFilename: "menu.mqxlz",
        importStatus: "approve_changed",
      }),
    ).resolves.toMatchObject({ status: "imported", imported: 2 });

    expect(importSteps.importBilingualDocumentStep).toHaveBeenCalledWith(
      expect.objectContaining({
        filename: "menu.mqxlz",
        sourcePath: "docs/menu.mqxliff",
        status: "approve_changed",
      }),
    );
    expect(ingestSteps.createSourceIngestSandboxStep).not.toHaveBeenCalled();
  });
});
