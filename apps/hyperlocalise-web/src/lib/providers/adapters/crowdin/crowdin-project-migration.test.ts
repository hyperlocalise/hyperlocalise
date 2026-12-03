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

import type { TmsMigrationScope } from "@/lib/providers/contracts/tms-project-migration";

import { CrowdinApiError, type CrowdinApiClient } from "./crowdin-api";
import { CrowdinProjectMigrationSource, crowdinMigrationFiles } from "./crowdin-project-migration";

const scope = {
  organizationId: "org",
  credential: { baseUrl: null },
  secretMaterial: "token",
  externalProjectId: "42",
} as unknown as TmsMigrationScope;

function sourceWith(client: Partial<CrowdinApiClient>) {
  return new CrowdinProjectMigrationSource(() => client as CrowdinApiClient);
}

describe("crowdinMigrationFiles", () => {
  it("builds paths inside each branch and keeps the branch separately", () => {
    const files = crowdinMigrationFiles({
      branchNames: new Map([[9, "release/2.0"]]),
      directories: [
        {
          id: 1,
          branchId: null,
          directoryId: null,
          name: "locales",
          title: null,
          exportPattern: null,
          path: "/locales",
        },
        {
          id: 2,
          branchId: null,
          directoryId: 1,
          name: "en",
          title: null,
          exportPattern: null,
          path: "/locales/en",
        },
        {
          id: 3,
          branchId: 9,
          directoryId: null,
          name: "docs",
          title: null,
          exportPattern: null,
          path: "/release/docs",
        },
      ],
      files: [
        {
          id: 10,
          branchId: null,
          directoryId: 2,
          name: "app.json",
          title: null,
          type: "json",
          path: "",
          status: "active",
          revisionId: 1,
        },
        {
          id: 11,
          branchId: 9,
          directoryId: 3,
          name: "guide.md",
          title: null,
          type: "md",
          path: "",
          status: "active",
          revisionId: 1,
        },
        {
          id: 12,
          branchId: null,
          directoryId: null,
          name: "root.yml",
          title: null,
          type: "yaml",
          path: "",
          status: "active",
          revisionId: 1,
        },
      ],
    });
    expect(files).toEqual([
      {
        externalFileId: "10",
        sourcePath: "locales/en/app.json",
        filename: "app.json",
        branch: null,
        format: "json",
      },
      {
        externalFileId: "11",
        sourcePath: "docs/guide.md",
        filename: "guide.md",
        branch: "release/2.0",
        format: "md",
      },
      {
        externalFileId: "12",
        sourcePath: "root.yml",
        filename: "root.yml",
        branch: null,
        format: "yaml",
      },
    ]);
  });
});

describe("CrowdinProjectMigrationSource", () => {
  it("returns null for a project Crowdin no longer has", async () => {
    const source = sourceWith({
      getProject: vi.fn(async () => {
        throw new CrowdinApiError("not found", 404, null);
      }),
    });
    expect(await source.getInventory(scope)).toBeNull();
  });

  it("exports approved-only translations per file and treats an empty export as nothing", async () => {
    const buildFileTranslation = vi.fn(async () => ({ url: "https://crowdin.test/file" }));
    const downloadUrl = vi
      .fn<(url: string) => Promise<Uint8Array>>()
      .mockResolvedValueOnce(new TextEncoder().encode("{}"))
      .mockResolvedValueOnce(new Uint8Array());
    const source = sourceWith({ buildFileTranslation, downloadUrl });
    const file = {
      externalFileId: "10",
      sourcePath: "app.json",
      filename: "app.json",
      branch: null,
      format: "json",
    };

    expect(await source.downloadTranslationFile(scope, file, "fr", "approved")).not.toBeNull();
    expect(buildFileTranslation).toHaveBeenCalledWith(42, 10, {
      targetLanguageId: "fr",
      exportApprovedOnly: true,
    });
    expect(await source.downloadTranslationFile(scope, file, "de", "all")).toBeNull();
    expect(buildFileTranslation).toHaveBeenLastCalledWith(42, 10, {
      targetLanguageId: "de",
      exportApprovedOnly: false,
    });
  });
});
