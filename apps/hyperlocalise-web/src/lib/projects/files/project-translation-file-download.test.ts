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

import { err, ok } from "@/lib/primitives/result/results";

const mocks = vi.hoisted(() => ({
  loadProjectDeliveryRequirement: vi.fn(),
  getRepositorySourceFileByPath: vi.fn(),
  loadProjectFileVariant: vi.fn(),
  documentStringsChangedSince: vi.fn(),
  documentStringsCoverDocument: vi.fn(),
  loadProjectHtmlTranslationDownload: vi.fn(),
  loadProjectMarkupTranslationDownload: vi.fn(),
  loadProjectTxtTranslationDownload: vi.fn(),
}));

vi.mock("@/lib/projects/delivery/delivery-requirement", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/projects/delivery/delivery-requirement")>()),
  loadProjectDeliveryRequirement: (...args: unknown[]) =>
    mocks.loadProjectDeliveryRequirement(...args),
}));

vi.mock("@/lib/projects/translations/project-translation-service", () => ({
  getRepositorySourceFileByPath: (...args: unknown[]) =>
    mocks.getRepositorySourceFileByPath(...args),
  loadProjectTranslationsAsPrefilledEntries: vi.fn(),
}));

vi.mock("./file-variant-download", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./file-variant-download")>()),
  loadProjectFileVariant: (...args: unknown[]) => mocks.loadProjectFileVariant(...args),
}));

vi.mock("./document-strings-changed", () => ({
  documentStringsChangedSince: (...args: unknown[]) => mocks.documentStringsChangedSince(...args),
  documentStringsCoverDocument: (...args: unknown[]) => mocks.documentStringsCoverDocument(...args),
}));

vi.mock("./office-translation-download", () => ({
  loadProjectOfficeTranslationDownload: async () => ({ ok: true, value: null }),
  officeTranslationDownloadFailure: vi.fn(),
  officeTranslationDownloadFilename: vi.fn(),
}));

vi.mock("./pdf-translation-download", () => ({
  loadProjectPdfTranslationDownload: async () => ({ ok: true, value: null }),
  pdfTranslationDownloadFailure: vi.fn(),
}));

vi.mock("./html-translation-download", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./html-translation-download")>()),
  loadProjectHtmlTranslationDownload: (...args: unknown[]) =>
    mocks.loadProjectHtmlTranslationDownload(...args),
}));

vi.mock("./markup-translation-download", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./markup-translation-download")>()),
  loadProjectMarkupTranslationDownload: (...args: unknown[]) =>
    mocks.loadProjectMarkupTranslationDownload(...args),
}));

vi.mock("./txt-translation-download", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./txt-translation-download")>()),
  loadProjectTxtTranslationDownload: (...args: unknown[]) =>
    mocks.loadProjectTxtTranslationDownload(...args),
}));

import { loadProjectTranslationFileDownload } from "./project-translation-file-download";

const SAVED_AT = new Date("2026-12-01T00:00:00Z");

function input(sourcePath: string) {
  return {
    organizationId: "org_1",
    projectId: "project_1",
    sourcePath,
    locale: "fr-FR",
    localeCodeMapping: null,
  };
}

function savedVariant(text: string) {
  const body = new Blob([text]).stream();
  const cancel = vi.spyOn(body, "cancel");
  return {
    body,
    cancel,
    contentType: "text/html",
    storedFilename: "welcome-fr.html",
    savedAt: SAVED_AT,
  };
}

async function text(content: Uint8Array | ReadableStream) {
  return content instanceof ReadableStream
    ? new Response(content).text()
    : new TextDecoder().decode(content);
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.getRepositorySourceFileByPath.mockResolvedValue({ id: "file_1" });
  mocks.documentStringsCoverDocument.mockResolvedValue(true);
  mocks.loadProjectDeliveryRequirement.mockResolvedValue("any");
});

describe("loadProjectTranslationFileDownload for documents", () => {
  it("writes HTML from its strings once one changed after the job's file", async () => {
    const variant = savedVariant("<p>Bonjour</p>");
    mocks.loadProjectFileVariant.mockResolvedValue(variant);
    mocks.documentStringsChangedSince.mockResolvedValue(true);
    mocks.loadProjectHtmlTranslationDownload.mockResolvedValue(
      ok({ content: Buffer.from("<p>Salut</p>"), contentType: "text/html" }),
    );

    const result = await loadProjectTranslationFileDownload(input("pages/welcome.html"));

    expect(mocks.documentStringsChangedSince).toHaveBeenCalledWith(
      expect.objectContaining({
        repositorySourceFileId: "file_1",
        targetLocale: "fr-FR",
        since: SAVED_AT,
      }),
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(await text(result.value.content)).toBe("<p>Salut</p>");
    expect(result.value.filename).toBe("welcome-fr-FR.html");
    expect(result.value.sandbox).toBe(false);
    expect(variant.cancel).toHaveBeenCalled();
  });

  it("keeps the saved file while no string changed after it", async () => {
    mocks.loadProjectFileVariant.mockResolvedValue(savedVariant("<p>Bonjour</p>"));
    mocks.documentStringsChangedSince.mockResolvedValue(false);

    const result = await loadProjectTranslationFileDownload(input("pages/welcome.html"));

    expect(mocks.loadProjectHtmlTranslationDownload).not.toHaveBeenCalled();
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(await text(result.value.content)).toBe("<p>Bonjour</p>");
    expect(result.value.sandbox).toBe(true);
  });

  it("writes HTML from strings after a correction even when not every key is translated", async () => {
    const variant = savedVariant("<p>Bonjour</p><p>Unchanged</p>");
    mocks.loadProjectFileVariant.mockResolvedValue(variant);
    mocks.documentStringsChangedSince.mockResolvedValue(true);
    mocks.documentStringsCoverDocument.mockResolvedValue(false);
    mocks.getRepositorySourceFileByPath.mockResolvedValue({
      id: "file_1",
      importSettings: { html: { excludedElements: ["img"] } },
    });
    mocks.loadProjectHtmlTranslationDownload.mockResolvedValue(
      ok({ content: Buffer.from("<p>Salut</p><p>Unchanged</p>"), contentType: "text/html" }),
    );

    const result = await loadProjectTranslationFileDownload(input("pages/welcome.html"));

    expect(mocks.documentStringsCoverDocument).not.toHaveBeenCalled();
    expect(mocks.loadProjectHtmlTranslationDownload).toHaveBeenCalledWith(
      expect.objectContaining({ excludedElements: ["img"] }),
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(await text(result.value.content)).toBe("<p>Salut</p><p>Unchanged</p>");
    expect(variant.cancel).toHaveBeenCalled();
  });

  it("writes HTML from approved strings when approvedOnly is set instead of returning a saved job file", async () => {
    mocks.loadProjectHtmlTranslationDownload.mockResolvedValue(
      ok({ content: Buffer.from("<p>Approuve</p>"), contentType: "text/html" }),
    );

    const result = await loadProjectTranslationFileDownload({
      ...input("pages/welcome.html"),
      approvedOnly: true,
    });

    expect(mocks.loadProjectFileVariant).not.toHaveBeenCalled();
    expect(mocks.loadProjectHtmlTranslationDownload).toHaveBeenCalledWith(
      expect.objectContaining({ approvedTranslationsOnly: true }),
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(await text(result.value.content)).toBe("<p>Approuve</p>");
  });

  it("writes only what the project delivers, whatever the request asks for", async () => {
    mocks.loadProjectDeliveryRequirement.mockResolvedValue("two_reviews");
    mocks.loadProjectFileVariant.mockResolvedValue(savedVariant("<p>Brouillon</p>"));
    mocks.loadProjectHtmlTranslationDownload.mockResolvedValue(
      ok({ content: Buffer.from("<p>Approuve</p>"), contentType: "text/html" }),
    );

    const result = await loadProjectTranslationFileDownload({
      ...input("pages/welcome.html"),
      approvedOnly: false,
    });

    expect(mocks.loadProjectFileVariant).not.toHaveBeenCalled();
    expect(mocks.loadProjectHtmlTranslationDownload).toHaveBeenCalledWith(
      expect.objectContaining({ approvedTranslationsOnly: true }),
    );
    expect(result.ok && (await text(result.value.content))).toBe("<p>Approuve</p>");
  });

  it("writes a pseudo-translation from the strings, never the saved file or only approved text", async () => {
    mocks.loadProjectDeliveryRequirement.mockResolvedValue("two_reviews");
    mocks.loadProjectFileVariant.mockResolvedValue(savedVariant("<p>Bonjour</p>"));
    mocks.loadProjectHtmlTranslationDownload.mockResolvedValue(
      ok({ content: Buffer.from("<p>[Ĥí]</p>"), contentType: "text/html" }),
    );
    const pseudo = { expansionPercent: 35, accents: true, brackets: true };

    const result = await loadProjectTranslationFileDownload({
      ...input("pages/welcome.html"),
      locale: "en-XA",
      approvedOnly: true,
      skipUntranslatedFiles: true,
      pseudo,
    });

    expect(mocks.loadProjectFileVariant).not.toHaveBeenCalled();
    expect(mocks.loadProjectHtmlTranslationDownload).toHaveBeenCalledWith(
      expect.objectContaining({ approvedTranslationsOnly: false, pseudo }),
    );
    expect(result.ok && result.value.filename).toBe("welcome-en-XA.html");
    expect(result.ok && (await text(result.value.content))).toBe("<p>[Ĥí]</p>");
  });

  it("asks for the project's reviews before it hands over a translated image", async () => {
    mocks.loadProjectDeliveryRequirement.mockResolvedValue("one_review");
    mocks.loadProjectFileVariant.mockResolvedValue(null);

    const result = await loadProjectTranslationFileDownload(input("images/label.png"));

    expect(mocks.loadProjectFileVariant).toHaveBeenCalledWith(
      expect.objectContaining({ requirement: "one_review" }),
    );
    expect(result).toEqual(err({ code: "file_variant_not_found" }));
  });

  it("shows a reviewer the text that waits for them in the editor's preview", async () => {
    mocks.loadProjectDeliveryRequirement.mockResolvedValue("two_reviews");
    mocks.loadProjectFileVariant.mockResolvedValue(null);
    mocks.loadProjectHtmlTranslationDownload.mockResolvedValue(
      ok({ content: Buffer.from("<p>Brouillon</p>"), contentType: "text/html" }),
    );

    await loadProjectTranslationFileDownload({ ...input("pages/welcome.html"), preview: true });

    expect(mocks.loadProjectHtmlTranslationDownload).toHaveBeenCalledWith(
      expect.objectContaining({ approvedTranslationsOnly: false }),
    );
  });

  it("keeps a saved file its strings only partly translate, even after an edit", async () => {
    // A regenerated document: the saved file is translated, its strings mostly are not.
    mocks.loadProjectFileVariant.mockResolvedValue(savedVariant("# Bonjour\n"));
    mocks.documentStringsChangedSince.mockResolvedValue(true);
    mocks.documentStringsCoverDocument.mockResolvedValue(false);

    const result = await loadProjectTranslationFileDownload(input("docs/guide.md"));

    expect(mocks.documentStringsCoverDocument).toHaveBeenCalledWith(
      expect.objectContaining({ repositorySourceFileId: "file_1", targetLocale: "fr-FR" }),
    );
    expect(mocks.loadProjectMarkupTranslationDownload).not.toHaveBeenCalled();
    expect(result.ok && (await text(result.value.content))).toBe("# Bonjour\n");
  });

  it("writes Markdown from its strings once one changed after the job's file", async () => {
    mocks.loadProjectFileVariant.mockResolvedValue(savedVariant("# Bonjour\n"));
    mocks.documentStringsChangedSince.mockResolvedValue(true);
    mocks.loadProjectMarkupTranslationDownload.mockResolvedValue(
      ok({ content: new TextEncoder().encode("# Salut\n"), contentType: "text/markdown" }),
    );

    const result = await loadProjectTranslationFileDownload(input("docs/guide.md"));

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(await text(result.value.content)).toBe("# Salut\n");
    expect(result.value.filename).toBe("guide-fr-FR.md");
  });

  it("writes Markdown from its strings when no file was saved", async () => {
    mocks.loadProjectFileVariant.mockResolvedValue(null);
    mocks.loadProjectMarkupTranslationDownload.mockResolvedValue(
      ok({ content: new TextEncoder().encode("# Salut\n"), contentType: "text/markdown" }),
    );

    const result = await loadProjectTranslationFileDownload(input("docs/guide.mdx"));

    expect(mocks.documentStringsChangedSince).not.toHaveBeenCalled();
    expect(result.ok && (await text(result.value.content))).toBe("# Salut\n");
  });

  it("falls back to the saved file when the document cannot be written", async () => {
    mocks.loadProjectFileVariant.mockResolvedValue(savedVariant("# Bonjour\n"));
    mocks.documentStringsChangedSince.mockResolvedValue(true);
    mocks.loadProjectMarkupTranslationDownload.mockResolvedValue(
      err({ code: "markup_export_failed", message: "failed" }),
    );

    const result = await loadProjectTranslationFileDownload(input("docs/guide.md"));

    expect(result.ok && (await text(result.value.content))).toBe("# Bonjour\n");
  });

  it("reports a writer failure when there is no saved file", async () => {
    mocks.loadProjectFileVariant.mockResolvedValue(null);
    mocks.loadProjectMarkupTranslationDownload.mockResolvedValue(
      err({ code: "markup_export_failed", message: "failed" }),
    );

    const result = await loadProjectTranslationFileDownload(input("docs/guide.adoc"));

    expect(result).toEqual(
      err({
        code: "export_failed",
        errorCode: "markup_export_failed",
        message: "Could not write translations into the document.",
      }),
    );
  });

  it("answers file_variant_not_found for a document with neither strings nor a saved file", async () => {
    mocks.loadProjectFileVariant.mockResolvedValue(null);
    mocks.loadProjectMarkupTranslationDownload.mockResolvedValue(ok(null));

    const result = await loadProjectTranslationFileDownload(input("docs/guide.md"));

    expect(result).toEqual(err({ code: "file_variant_not_found" }));
  });
});
