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
import { describe, expect, it, vi } from "vite-plus/test";

import {
  groupCatBilingualImportEntries,
  postCatBilingualImport,
} from "./content-editor-bilingual-import";
import type { ContentEditorFilteredExportRow } from "./content-editor-filtered-export";

function row(
  overrides: Partial<ContentEditorFilteredExportRow> & Pick<ContentEditorFilteredExportRow, "key">,
): ContentEditorFilteredExportRow {
  return {
    sourceText: "Hello",
    targetText: "Bonjour",
    sourceLocale: "en",
    targetLocale: "fr",
    sourcePath: "a.json",
    ...overrides,
  };
}

describe("groupCatBilingualImportEntries", () => {
  it("groups rows by source path and skips empty targets", () => {
    const grouped = groupCatBilingualImportEntries({
      sourcePath: "*",
      targetLocale: "fr",
      rows: [
        row({ key: "keep", sourcePath: "a.json" }),
        row({ key: "empty", targetText: "  ", sourcePath: "a.json" }),
        row({ key: "other", sourcePath: "b.json", targetText: "Autre" }),
      ],
    });

    expect(grouped.skipped).toBe(1);
    expect(grouped.entriesByPath.get("a.json")).toEqual({ keep: "Bonjour" });
    expect(grouped.entriesByPath.get("b.json")).toEqual({ other: "Autre" });
  });

  it("scopes a single-file import and fills missing source paths", () => {
    const grouped = groupCatBilingualImportEntries({
      sourcePath: "a.json",
      targetLocale: "fr",
      rows: [
        row({ key: "from-file", sourcePath: "" }),
        row({ key: "other-file", sourcePath: "b.json" }),
        row({ key: "locale-miss", targetLocale: "de" }),
      ],
    });

    expect(grouped.entriesByPath.get("a.json")).toEqual({ "from-file": "Bonjour" });
    expect(grouped.skipped).toBe(2);
  });
});

function bilingualClient(result: unknown) {
  const startUpload = vi.fn().mockResolvedValue({
    uploadId: "upload-1",
    upload: { url: "https://s3.example/put", method: "PUT", headers: null, expiresAt: "" },
  });
  const importBilingual = vi.fn(async () => {
    if (result instanceof Error) throw result;
    return result;
  });
  return {
    client: { storedFile: { startUpload }, project: { importBilingual } } as never,
    startUpload,
    importBilingual,
  };
}

const putOk = vi.fn(async () => new Response(null, { status: 200 })) as unknown as typeof fetch;

describe("postCatBilingualImport", () => {
  it("uploads the file, imports it by uploadId and reads a missing unchanged count as zero", async () => {
    const { client, startUpload, importBilingual } = bilingualClient({
      import: { matched: 2, imported: 1, skipped: 1, files: 1 },
    });
    const file = new File(["<xliff/>"], "queue-fr.xliff", { type: "application/xliff+xml" });

    await expect(
      postCatBilingualImport(
        client,
        {
          organizationSlug: "acme",
          projectId: "project_1",
          sourcePath: "locales/en.json",
          locale: "fr",
          file,
          fallbackMessage: "import failed",
        },
        putOk,
      ),
    ).resolves.toEqual({
      matched: 2,
      imported: 1,
      unchanged: 0,
      skipped: 1,
      files: 1,
      tagMismatch: 0,
      tagMismatchKeys: [],
    });

    expect(startUpload).toHaveBeenCalledWith("acme", {
      purpose: "bilingual_import",
      storageProvider: "s3",
      filename: "queue-fr.xliff",
      contentType: "application/xliff+xml",
      byteSize: file.size,
      projectId: "project_1",
    });
    expect(importBilingual).toHaveBeenCalledWith("acme", "project_1", {
      uploadId: "upload-1",
      sourcePath: "locales/en.json",
      locale: "fr",
      branch: null,
    });
  });

  it("sends the chosen approval and the open branch", async () => {
    const { client, importBilingual } = bilingualClient({
      import: { matched: 9, imported: 1, unchanged: 8, skipped: 0, files: 1 },
    });

    await expect(
      postCatBilingualImport(
        client,
        {
          organizationSlug: "acme",
          projectId: "project_1",
          sourcePath: "locales/en.json",
          locale: "fr",
          file: new File(["<xliff/>"], "queue-fr.xliff", { type: "application/xliff+xml" }),
          fallbackMessage: "import failed",
          status: "needs_review",
          protections: { allowEqualToSource: false, overwriteApproved: true },
          branch: "feature-checkout",
        },
        putOk,
      ),
    ).resolves.toMatchObject({ unchanged: 8 });
    expect(importBilingual).toHaveBeenCalledWith(
      "acme",
      "project_1",
      expect.objectContaining({
        status: "needs_review",
        allowEqualToSource: false,
        overwriteApproved: true,
        branch: "feature-checkout",
      }),
    );
  });

  it("returns the rows skipped for mismatched inline tags and must-fix QA checks", async () => {
    const { client } = bilingualClient({
      import: {
        matched: 2,
        imported: 1,
        unchanged: 0,
        skipped: 2,
        files: 1,
        tagMismatch: 1,
        tagMismatchKeys: ["html.p.2"],
        qaMustFix: 1,
        qaMustFixKeys: ["html.p.3"],
      },
    });

    await expect(
      postCatBilingualImport(
        client,
        {
          organizationSlug: "acme",
          projectId: "project_1",
          sourcePath: "terms.html",
          locale: "fr",
          file: new File(["<xliff/>"], "terms-fr.xliff", { type: "application/xliff+xml" }),
          fallbackMessage: "import failed",
        },
        putOk,
      ),
    ).resolves.toMatchObject({
      tagMismatch: 1,
      tagMismatchKeys: ["html.p.2"],
      qaMustFix: 1,
      qaMustFixKeys: ["html.p.3"],
    });
  });

  it("throws the go-svc error when the import fails", async () => {
    const { client } = bilingualClient(new Error("bad tags"));

    await expect(
      postCatBilingualImport(
        client,
        {
          organizationSlug: "acme",
          projectId: "project_1",
          sourcePath: "*",
          locale: "fr",
          file: new File(["nope"], "queue-fr.csv", { type: "text/csv" }),
          fallbackMessage: "import failed",
        },
        putOk,
      ),
    ).rejects.toMatchObject({ message: "bad tags" });
  });

  it("reads a storage failure as the fallback message", async () => {
    const { client } = bilingualClient({ import: {} });
    const putFails = vi.fn(
      async () => new Response(null, { status: 403 }),
    ) as unknown as typeof fetch;

    await expect(
      postCatBilingualImport(
        client,
        {
          organizationSlug: "acme",
          projectId: "project_1",
          sourcePath: "*",
          locale: "fr",
          file: new File(["nope"], "queue-fr.csv", { type: "text/csv" }),
          fallbackMessage: "import failed",
        },
        putFails,
      ),
    ).rejects.toMatchObject({ message: "import failed" });
  });
});
