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

import { extractHtmlIngestEntries } from "@/lib/projects/files/html-ingest-entries";

const { readTranslatedFileMock, extractSandboxEntriesMock, writeFileToSandboxMock } = vi.hoisted(
  () => ({
    readTranslatedFileMock: vi.fn(),
    extractSandboxEntriesMock: vi.fn(),
    writeFileToSandboxMock: vi.fn(),
  }),
);

vi.mock("@/lib/translation/sandbox", () => ({
  readTranslatedFile: readTranslatedFileMock,
  extractSandboxEntries: extractSandboxEntriesMock,
  writeFileToSandbox: writeFileToSandboxMock,
}));

import { repositorySourceFileImportSettingsSchema } from "@/lib/projects/files/source-file-import-settings-schema";

import { collectFileTranslationPageStep } from "./file-translation-progress";

// The CLI writes sentence keys and copies letterless strings itself.
const sourceHtml =
  '<html><body><p>Get the <b>app</b> today.</p><p>2026</p><p>Broken</p><img src="a.png" alt="App Store"></body></html>';
// "Broken" failed, so the file keeps its source; the alt text stays the same in French.
const targetHtml =
  '<html><body><p>Obtenez l\'<b>application</b> aujourd\'hui.</p><p>2026</p><p>Broken</p><img src="a.png" alt="App Store"></body></html>';

function serveFiles(files: Record<string, string>) {
  readTranslatedFileMock.mockImplementation(async (_sandboxId: string, path: string) => {
    if (path in files) {
      return files[path];
    }
    throw new Error(`unexpected sandbox read: ${path}`);
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  extractSandboxEntriesMock.mockResolvedValue({ ok: false });
});

describe("collectFileTranslationPageStep", () => {
  const sourceEntries = extractHtmlIngestEntries(sourceHtml);
  const keyOf = (text: string) =>
    Object.entries(sourceEntries).find(([, source]) => source.includes(text))![0];

  it("collects exactly the HTML keys the CLI wrote, identical text included", async () => {
    serveFiles({ "page.fr.html": targetHtml });
    const written = [keyOf("Get the"), keyOf("2026"), "html.body.img.alt"];

    const delta = await collectFileTranslationPageStep({
      sandboxId: "sbx_html",
      inputFilename: "page.html",
      outputFilenames: { fr: "page.fr.html" },
      sourceEntries,
      confirmed: {},
      writtenKeysByLocale: { fr: written },
    });

    expect(Object.keys(delta.fr ?? {}).sort()).toEqual([...written].sort());
    expect(delta.fr?.["html.body.img.alt"]).toBe("App Store");
    expect(delta.fr?.[keyOf("2026")]).toBe("2026");
    expect(delta.fr?.[keyOf("Get the")]).toContain("application");
    // A failed string is not collected, though the file has its source text.
    expect(delta.fr).not.toHaveProperty(keyOf("Broken"));
    expect(readTranslatedFileMock).not.toHaveBeenCalledWith("sbx_html", "page.html");
  });

  it("skips confirmed keys and locales the CLI wrote nothing for", async () => {
    serveFiles({ "page.fr.html": targetHtml, "page.de.html": sourceHtml });

    const delta = await collectFileTranslationPageStep({
      sandboxId: "sbx_html",
      inputFilename: "page.html",
      outputFilenames: { fr: "page.fr.html", de: "page.de.html" },
      sourceEntries,
      confirmed: { fr: { [keyOf("Get the")]: "déjà" } },
      writtenKeysByLocale: { fr: [keyOf("Get the"), "html.body.img.alt"], de: [] },
    });

    expect(delta).toEqual({ fr: { "html.body.img.alt": "App Store" } });
  });

  it("collects written keys of other formats from hl entries", async () => {
    serveFiles({});
    extractSandboxEntriesMock.mockResolvedValue({
      ok: true,
      entries: { greeting: "Bonjour", farewell: "Au revoir", brand: "Acme" },
    });

    const delta = await collectFileTranslationPageStep({
      sandboxId: "sbx_json",
      inputFilename: "strings.json",
      outputFilenames: { fr: "strings.fr.json" },
      sourceEntries: { greeting: "Hello", farewell: "Goodbye", brand: "Acme" },
      confirmed: {},
      writtenKeysByLocale: { fr: ["greeting", "brand"] },
    });

    expect(delta).toEqual({ fr: { greeting: "Bonjour", brand: "Acme" } });
  });

  it("reads strings, accepted answers and written keys from the job's sandbox state", async () => {
    serveFiles({
      "/tmp/hl-job-state-source.json": JSON.stringify({
        greeting: "Hello",
        farewell: "Goodbye",
        brand: "Acme",
      }),
      "/tmp/hl-job-state-confirmed.json": JSON.stringify({ fr: { farewell: "Au revoir" } }),
      "/tmp/entries-run.json": JSON.stringify({
        schemaVersion: 1,
        files: [
          {
            source: "strings.json",
            target: "strings.fr.json",
            locale: "fr",
            entries: [
              { key: "greeting", status: "translated", value: "Bonjour" },
              { key: "farewell", status: "reused", value: "Au revoir" },
              { key: "brand", status: "copied", value: "Acme" },
            ],
          },
        ],
      }),
    });
    extractSandboxEntriesMock.mockResolvedValue({
      ok: true,
      entries: { greeting: "Bonjour", farewell: "Au revoir", brand: "Acme" },
    });

    const delta = await collectFileTranslationPageStep({
      sandboxId: "sbx_state",
      inputFilename: "strings.json",
      outputFilenames: { fr: "strings.fr.json" },
      writtenEntriesPath: "/tmp/entries-run.json",
    });

    // The answer accepted on an earlier page is not collected again.
    expect(delta).toEqual({ fr: { greeting: "Bonjour", brand: "Acme" } });
  });

  it("uses workbook keys as the CLI reports them, with no locale suffix to strip", async () => {
    serveFiles({});
    extractSandboxEntriesMock.mockResolvedValue({ ok: true, entries: { "home.title": "Accueil" } });

    const delta = await collectFileTranslationPageStep({
      sandboxId: "sbx_xlsx",
      inputFilename: "strings.xlsx",
      outputFilenames: { "fr-FR": "strings-fr-FR.xlsx" },
      sourceEntries: { "home.title": "Home" },
      sourceLocale: "en-US",
      confirmed: {},
      writtenKeysByLocale: { "fr-FR": ["home.title"] },
    });

    expect(delta).toEqual({ "fr-FR": { "home.title": "Accueil" } });
  });

  it("fails when a key the CLI reports written is missing from the file", async () => {
    serveFiles({});
    extractSandboxEntriesMock.mockResolvedValue({ ok: true, entries: { greeting: "Bonjour" } });

    await expect(
      collectFileTranslationPageStep({
        sandboxId: "sbx_json",
        inputFilename: "strings.json",
        outputFilenames: { fr: "strings.fr.json" },
        sourceEntries: { greeting: "Hello", farewell: "Goodbye" },
        confirmed: {},
        writtenKeysByLocale: { fr: ["greeting", "farewell"] },
      }),
    ).rejects.toThrow("completed translation is missing from output");
  });

  it("does not read hl entries for a locale the CLI wrote nothing for", async () => {
    serveFiles({});

    const delta = await collectFileTranslationPageStep({
      sandboxId: "sbx_json",
      inputFilename: "strings.json",
      outputFilenames: { fr: "strings.fr.json" },
      sourceEntries: { greeting: "Hello" },
      confirmed: {},
      writtenKeysByLocale: { fr: [] },
    });

    expect(delta).toEqual({});
    expect(extractSandboxEntriesMock).not.toHaveBeenCalled();
  });

  it("reads PDF block keys through the JSON hl output", async () => {
    serveFiles({});
    extractSandboxEntriesMock.mockResolvedValue({
      ok: true,
      entries: { "page-1#1": "Rapport annuel", "page-1#2": "Le chiffre a augmenté." },
    });

    const delta = await collectFileTranslationPageStep({
      sandboxId: "sbx_pdf",
      inputFilename: "brochure.json",
      outputFilenames: { "fr-FR": "brochure-fr-FR.json" },
      sourceEntries: { "page-1#1": "Annual report", "page-1#2": "Revenue grew." },
      confirmed: {},
      writtenKeysByLocale: { "fr-FR": ["page-1#1", "page-1#2"] },
    });

    expect(delta).toEqual({
      "fr-FR": { "page-1#1": "Rapport annuel", "page-1#2": "Le chiffre a augmenté." },
    });
    expect(extractSandboxEntriesMock).toHaveBeenCalledWith("sbx_pdf", "brochure-fr-FR.json", {
      sourcePath: "brochure.json",
    });
  });

  it("rereads mapped Excel through the same import settings hl run used", async () => {
    serveFiles({});
    extractSandboxEntriesMock.mockResolvedValue({
      ok: true,
      entries: { "Strings!1:1": "Bon retour" },
    });
    const importSettings = repositorySourceFileImportSettingsSchema.parse({
      excel: {
        firstLineContainsHeader: false,
        columns: { source: 0, targets: { fr: 10 } },
      },
    });

    const delta = await collectFileTranslationPageStep({
      sandboxId: "sbx_xlsx",
      inputFilename: "strings.xlsx",
      outputFilenames: { fr: "strings-fr.xlsx" },
      sourceEntries: { "Strings!1:1": "Welcome back" },
      sourceLocale: "en",
      confirmed: {},
      writtenKeysByLocale: { fr: ["Strings!1:1"] },
      importSettings,
    });

    expect(delta).toEqual({ fr: { "Strings!1:1": "Bon retour" } });
    expect(writeFileToSandboxMock).toHaveBeenCalledWith(
      "sbx_xlsx",
      ".hl-import-settings.json",
      Buffer.from(JSON.stringify(importSettings), "utf8"),
    );
    expect(extractSandboxEntriesMock).toHaveBeenCalledWith("sbx_xlsx", "strings-fr.xlsx", {
      sourcePath: "strings.xlsx",
      sourceLocale: "en",
      locale: "fr",
      importSettingsPath: ".hl-import-settings.json",
    });
  });

  it("reads HTML with extra meta names through hl entries, not the web parser", async () => {
    serveFiles({ "page.fr.html": targetHtml });
    extractSandboxEntriesMock.mockResolvedValue({
      ok: true,
      entries: { "html.head.meta.campaign": "Bienvenue" },
    });
    const importSettings = repositorySourceFileImportSettingsSchema.parse({
      html: { metaNames: ["campaign"] },
    });

    const delta = await collectFileTranslationPageStep({
      sandboxId: "sbx_html",
      inputFilename: "page.html",
      outputFilenames: { fr: "page.fr.html" },
      sourceEntries: { "html.head.meta.campaign": "Welcome" },
      confirmed: {},
      writtenKeysByLocale: { fr: ["html.head.meta.campaign"] },
      importSettings,
    });

    expect(delta).toEqual({ fr: { "html.head.meta.campaign": "Bienvenue" } });
    expect(readTranslatedFileMock).not.toHaveBeenCalled();
    expect(extractSandboxEntriesMock).toHaveBeenCalledWith("sbx_html", "page.fr.html", {
      sourcePath: "page.html",
      importSettingsPath: ".hl-import-settings.json",
    });
  });

  it("does not read an HTML output the CLI wrote nothing for", async () => {
    serveFiles({});

    await expect(
      collectFileTranslationPageStep({
        sandboxId: "sbx_html",
        inputFilename: "page.html",
        outputFilenames: { fr: "page.fr.html" },
        sourceEntries,
        confirmed: {},
        writtenKeysByLocale: {},
      }),
    ).resolves.toEqual({});
    expect(readTranslatedFileMock).not.toHaveBeenCalled();
  });
});
