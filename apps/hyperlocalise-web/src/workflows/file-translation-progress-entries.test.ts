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

const { readTranslatedFileMock, extractSandboxEntriesMock } = vi.hoisted(() => ({
  readTranslatedFileMock: vi.fn(),
  extractSandboxEntriesMock: vi.fn(),
}));

vi.mock("@/lib/translation/sandbox", () => ({
  readTranslatedFile: readTranslatedFileMock,
  extractSandboxEntries: extractSandboxEntriesMock,
}));

import {
  collectFileTranslationPageStep,
  sandboxCliLockfileCopyPath,
  sandboxCliLockfilePath,
} from "./file-translation-progress";

// A CLI with --output-entries writes sentence keys and copies letterless strings itself.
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

function expectLockNeverRead() {
  for (const path of [sandboxCliLockfilePath, sandboxCliLockfileCopyPath]) {
    expect(readTranslatedFileMock).not.toHaveBeenCalledWith(expect.anything(), path);
  }
}

beforeEach(() => {
  vi.clearAllMocks();
  extractSandboxEntriesMock.mockResolvedValue({ ok: false });
});

describe("collectFileTranslationPageStep with hl run --output-entries", () => {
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
      prefills: { fr: { [keyOf("Broken")]: "Cassé" } },
      confirmed: {},
      writtenKeysByLocale: { fr: written },
    });

    expect(Object.keys(delta.fr ?? {}).sort()).toEqual([...written].sort());
    expect(delta.fr?.["html.body.img.alt"]).toBe("App Store");
    expect(delta.fr?.[keyOf("2026")]).toBe("2026");
    expect(delta.fr?.[keyOf("Get the")]).toContain("application");
    // A failed string and an unapplied prefill are not collected, though the file has text.
    expect(delta.fr).not.toHaveProperty(keyOf("Broken"));
    expectLockNeverRead();
    // The source HTML is only needed to guess source fallbacks, which the CLI now reports.
    expect(readTranslatedFileMock).not.toHaveBeenCalledWith("sbx_html", "page.html");
  });

  it("skips confirmed keys and locales the CLI wrote nothing for", async () => {
    serveFiles({ "page.fr.html": targetHtml, "page.de.html": sourceHtml });

    const delta = await collectFileTranslationPageStep({
      sandboxId: "sbx_html",
      inputFilename: "page.html",
      outputFilenames: { fr: "page.fr.html", de: "page.de.html" },
      sourceEntries,
      prefills: {},
      confirmed: { fr: { [keyOf("Get the")]: "déjà" } },
      writtenKeysByLocale: { fr: [keyOf("Get the"), "html.body.img.alt"], de: [] },
    });

    expect(delta).toEqual({ fr: { "html.body.img.alt": "App Store" } });
  });

  it("collects written keys of other formats from hl entries, without the prefill union", async () => {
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
      prefills: { fr: { farewell: "Adieu" } },
      confirmed: {},
      writtenKeysByLocale: { fr: ["greeting", "brand"] },
    });

    expect(delta).toEqual({ fr: { greeting: "Bonjour", brand: "Acme" } });
    expectLockNeverRead();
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
      prefills: {},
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
        // A prefilled key the CLI reports written is not excused as an unapplied prefill.
        prefills: { fr: { farewell: "Adieu" } },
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
      prefills: { fr: { greeting: "Bonjour" } },
      confirmed: {},
      writtenKeysByLocale: { fr: [] },
    });

    expect(delta).toEqual({});
    expect(extractSandboxEntriesMock).not.toHaveBeenCalled();
  });

  it("falls back to the lockfile when the run reported no entries", async () => {
    serveFiles({
      [sandboxCliLockfilePath]: JSON.stringify({
        run_completed: { "strings.fr.json": { greeting: { s: "Hello", t: "x" } } },
      }),
    });
    extractSandboxEntriesMock.mockResolvedValue({ ok: true, entries: { greeting: "Bonjour" } });

    const delta = await collectFileTranslationPageStep({
      sandboxId: "sbx_json",
      inputFilename: "strings.json",
      outputFilenames: { fr: "strings.fr.json" },
      sourceEntries: { greeting: "Hello" },
      prefills: {},
      confirmed: {},
      writtenKeysByLocale: null,
    });

    expect(delta).toEqual({ fr: { greeting: "Bonjour" } });
  });
});
