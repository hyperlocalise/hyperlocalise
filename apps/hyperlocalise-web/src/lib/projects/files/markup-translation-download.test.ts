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
  loadProjectTranslationsAsPrefilledEntries: vi.fn(),
  getLatestRepositorySourceFileVersion: vi.fn(),
  getStoredFileContent: vi.fn(),
  render: vi.fn(),
}));

vi.mock("@/lib/projects/translations/project-translation-service", () => ({
  loadProjectTranslationsAsPrefilledEntries: (...args: unknown[]) =>
    mocks.loadProjectTranslationsAsPrefilledEntries(...args),
}));

vi.mock("@/lib/file-storage/records", () => ({
  getLatestRepositorySourceFileVersion: (...args: unknown[]) =>
    mocks.getLatestRepositorySourceFileVersion(...args),
  getStoredFileContent: (...args: unknown[]) => mocks.getStoredFileContent(...args),
}));

vi.mock("@/lib/go-svc/go-svc-server-client", () => ({
  createGoSvcServerClient: () => ({
    translationFile: { render: (...args: unknown[]) => mocks.render(...args) },
  }),
}));

import {
  loadProjectMarkupTranslationDownload,
  markupTranslationDownloadFailure,
} from "./markup-translation-download";

const INPUT = {
  organizationId: "org_1",
  projectId: "project_1",
  sourcePath: "docs/guide.mdx",
  targetLocale: "fr-FR",
};

const SOURCE = new TextEncoder().encode("# Welcome\n");

beforeEach(() => {
  vi.resetAllMocks();
});

function withStrings() {
  mocks.loadProjectTranslationsAsPrefilledEntries.mockResolvedValue({
    prefilled: { "md.h1": "Bienvenue" },
    loadedKeyCount: 1,
    translatedKeyCount: 1,
    editedSegmentSources: {},
  });
  mocks.getLatestRepositorySourceFileVersion.mockResolvedValue({ storedFileId: "stored_1" });
  mocks.getStoredFileContent.mockResolvedValue({ content: SOURCE });
}

describe("loadProjectMarkupTranslationDownload", () => {
  it("returns null for formats it does not write", async () => {
    await expect(
      loadProjectMarkupTranslationDownload({ ...INPUT, sourcePath: "pages/home.html" }),
    ).resolves.toEqual(ok(null));
    expect(mocks.loadProjectTranslationsAsPrefilledEntries).not.toHaveBeenCalled();
  });

  it("returns null when the file has no keyed strings", async () => {
    mocks.loadProjectTranslationsAsPrefilledEntries.mockResolvedValue({
      prefilled: {},
      loadedKeyCount: 0,
      translatedKeyCount: 0,
      editedSegmentSources: {},
    });

    await expect(loadProjectMarkupTranslationDownload(INPUT)).resolves.toEqual(ok(null));
    expect(mocks.render).not.toHaveBeenCalled();
  });

  it("writes the current translations into the source file", async () => {
    withStrings();
    mocks.render.mockResolvedValue({ blob: new Blob(["# Bienvenue\n"]), warningCount: 0 });

    const result = await loadProjectMarkupTranslationDownload({
      ...INPUT,
      approvedTranslationsOnly: true,
    });

    expect(mocks.loadProjectTranslationsAsPrefilledEntries).toHaveBeenCalledWith(
      expect.objectContaining({ readyTranslationsOnly: true, approvedTranslationsOnly: true }),
    );
    expect(mocks.render).toHaveBeenCalledWith(
      {
        source: SOURCE,
        request: {
          sourcePath: "guide.mdx",
          sourceLocale: "",
          targetLocale: "fr-FR",
          values: { "md.h1": "Bienvenue" },
          sourceSpans: {},
        },
      },
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
    expect(result.ok && new TextDecoder().decode(result.value!.content)).toBe("# Bienvenue\n");
    expect(result.ok && result.value!.contentType).toBe("text/markdown; charset=utf-8");
  });

  it("sends one value per paragraph for split segments", async () => {
    withStrings();
    mocks.loadProjectTranslationsAsPrefilledEntries.mockResolvedValue({
      prefilled: { "md.p#srx.0": "Un. ", "md.p#srx.1": "Deux." },
      loadedKeyCount: 2,
      translatedKeyCount: 2,
      editedSegmentSources: { "md.p#srx.0": "One. ", "md.p#srx.1": "Two." },
    });
    mocks.render.mockResolvedValue({ blob: new Blob(["Un. Deux.\n"]), warningCount: 0 });

    await loadProjectMarkupTranslationDownload(INPUT);

    expect(mocks.render).toHaveBeenCalledWith(
      expect.objectContaining({
        request: expect.objectContaining({ values: { "md.p": "Un. Deux." }, sourceSpans: {} }),
      }),
      expect.anything(),
    );
  });

  it("names AsciiDoc as AsciiDoc", async () => {
    withStrings();
    mocks.render.mockResolvedValue({ blob: new Blob(["= Bienvenue\n"]), warningCount: 0 });

    const result = await loadProjectMarkupTranslationDownload({
      ...INPUT,
      sourcePath: "docs/guide.adoc",
    });

    expect(result.ok && result.value!.contentType).toBe("text/asciidoc; charset=utf-8");
  });

  it("reports a missing source file", async () => {
    withStrings();
    mocks.getLatestRepositorySourceFileVersion.mockResolvedValue(null);

    await expect(loadProjectMarkupTranslationDownload(INPUT)).resolves.toEqual(
      err({ code: "source_content_not_found" }),
    );
  });

  it("reports a writer failure", async () => {
    withStrings();
    mocks.render.mockRejectedValue(new Error("unsupported file type"));

    await expect(loadProjectMarkupTranslationDownload(INPUT)).resolves.toEqual(
      err(markupTranslationDownloadFailure()),
    );
  });
});
