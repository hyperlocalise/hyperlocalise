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
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import {
  fetchTranslationImport,
  startTranslationImport,
  translationImportQueryKey,
} from "./translation-import-client";

const startUpload = vi.fn();
const importTranslations = vi.fn();
const translationImport = vi.fn();
const client = {
  storedFile: { startUpload },
  project: { importTranslations, translationImport },
} as unknown as Parameters<typeof startTranslationImport>[0];

const input = {
  organizationSlug: "acme",
  projectId: "project_1",
  file: new File(["{}"], "fr.json", { type: "application/json" }),
  sourcePath: "locales/en.json",
  locale: "fr",
  status: "needs_review" as const,
  fallbackMessage: "Couldn't start the import. Try again.",
};

beforeEach(() => {
  startUpload.mockReset().mockResolvedValue({
    uploadId: "upload-1",
    upload: { url: "https://s3.example/put", method: "PUT", headers: null, expiresAt: "" },
  });
  importTranslations.mockReset().mockResolvedValue({ import: { id: "file_1" } });
  translationImport.mockReset();
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(null, { status: 200 })),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("startTranslationImport", () => {
  it("uploads the file, then queues its import", async () => {
    await expect(
      startTranslationImport(client, {
        ...input,
        branch: " feature ",
        protections: { allowEqualToSource: true, overwriteApproved: false },
      }),
    ).resolves.toEqual({ id: "file_1" });

    expect(startUpload).toHaveBeenCalledWith(
      "acme",
      expect.objectContaining({ purpose: "translation_import", storageProvider: "s3" }),
    );
    expect(importTranslations).toHaveBeenCalledWith("acme", "project_1", {
      uploadId: "upload-1",
      sourcePath: "locales/en.json",
      locale: "fr",
      status: "needs_review",
      allowEqualToSource: true,
      overwriteApproved: false,
      branch: "feature",
      uploadSurface: "files_page_translation_import",
    });
  });

  it("sends no branch when the name is blank", async () => {
    await startTranslationImport(client, { ...input, branch: " " });
    expect(importTranslations).toHaveBeenCalledWith(
      "acme",
      "project_1",
      expect.objectContaining({ branch: null }),
    );
  });

  it("does not queue an import whose upload failed", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(null, { status: 500 })),
    );
    await expect(startTranslationImport(client, input)).rejects.toThrow(input.fallbackMessage);
    expect(importTranslations).not.toHaveBeenCalled();
  });

  it("fails when the answer names no import", async () => {
    importTranslations.mockResolvedValue({});
    await expect(startTranslationImport(client, input)).rejects.toThrow(input.fallbackMessage);
  });
});

describe("fetchTranslationImport", () => {
  it("returns the import's record", async () => {
    const record = { id: "file_1", state: { status: "queued" } };
    translationImport.mockResolvedValue({ import: record });
    await expect(
      fetchTranslationImport(client, {
        organizationSlug: "acme",
        projectId: "project_1",
        importId: "file_1",
      }),
    ).resolves.toBe(record);
    expect(translationImport).toHaveBeenCalledWith("acme", "project_1", "file_1");
  });

  it("caches each import on its own", () => {
    expect(translationImportQueryKey("acme", "project_1", "file_1")).not.toEqual(
      translationImportQueryKey("acme", "project_1", "file_2"),
    );
  });
});
