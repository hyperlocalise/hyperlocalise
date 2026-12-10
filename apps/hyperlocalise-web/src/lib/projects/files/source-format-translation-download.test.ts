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
  loadProjectTranslationsAsPrefilledEntries: vi.fn(),
  listProjectTranslationKeysForFile: vi.fn(),
  findLatestReconciledVersionForFile: vi.fn(),
  getStoredFileContent: vi.fn(),
  render: vi.fn(),
  // Rows each `db.select()` chain resolves to, in call order.
  selectResults: [] as unknown[][],
}));

// A `db.select()` resolves to the next queued rows; every builder step returns the same query.
function selectChain(): unknown {
  const query = Promise.resolve(mocks.selectResults.shift() ?? []);
  const step = () => query;
  return Object.assign(query, { from: step, innerJoin: step, where: step, limit: step });
}

vi.mock("@/lib/database/client", () => ({
  db: { select: () => selectChain() },
  schema: {
    projectTranslationKeys: { key: "key" },
    repositorySourceFileVersions: { id: "id", storedFileId: "stored_file_id" },
    repositorySourceFiles: { id: "id" },
    projects: { sourceLocale: "source_locale" },
  },
}));

vi.mock("drizzle-orm/pg-core", () => ({ alias: () => ({ id: "id", createdAt: "created_at" }) }));

vi.mock("drizzle-orm", () => ({
  and: () => ({}),
  eq: () => ({}),
  sql: () => ({}),
}));

vi.mock("@/lib/projects/translations/project-translation-service", () => ({
  loadProjectTranslationsAsPrefilledEntries: (...args: unknown[]) =>
    mocks.loadProjectTranslationsAsPrefilledEntries(...args),
  listProjectTranslationKeysForFile: (...args: unknown[]) =>
    mocks.listProjectTranslationKeysForFile(...args),
}));

vi.mock("@/lib/projects/files/source-file-segmentation", () => ({
  findLatestReconciledVersionForFile: (...args: unknown[]) =>
    mocks.findLatestReconciledVersionForFile(...args),
}));

vi.mock("@/lib/file-storage/records", () => ({
  getStoredFileContent: (...args: unknown[]) => mocks.getStoredFileContent(...args),
}));

vi.mock("@/lib/go-svc/go-svc-server-client", () => ({
  createGoSvcServerClient: () => ({
    translationFile: { render: (...args: unknown[]) => mocks.render(...args) },
  }),
}));

import { loadProjectSourceFormatTranslationDownload } from "./source-format-translation-download";

const NESTED_SOURCE = '{\n  "advertise": {\n    "mc_otc_ad_about": "About this ad"\n  }\n}\n';
const NESTED_TARGET = '{\n  "advertise": {\n    "mc_otc_ad_about": "Über diese Anzeige"\n  }\n}\n';

function input(sourcePath: string) {
  return {
    organizationId: "org_1",
    projectId: "project_1",
    sourcePath,
    targetLocale: "de",
  };
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.selectResults = [];
  mocks.loadProjectTranslationsAsPrefilledEntries.mockResolvedValue({
    prefilled: { "advertise.mc_otc_ad_about": "Über diese Anzeige" },
    loadedKeyCount: 1,
  });
  mocks.findLatestReconciledVersionForFile.mockResolvedValue({
    repositorySourceFileId: "file_1",
    reconciledSourceFileVersionId: "version_1",
  });
  mocks.getStoredFileContent.mockResolvedValue({
    content: new TextEncoder().encode(NESTED_SOURCE),
    file: { contentType: "application/json" },
  });
  mocks.render.mockResolvedValue({
    blob: new Blob([NESTED_TARGET]),
    warningCount: 0,
  });
});

describe("loadProjectSourceFormatTranslationDownload", () => {
  it.each(["locales/en.json", "locales/en.jsonc"])(
    "writes %s into its stored source file",
    async (sourcePath) => {
      // The template version, then the project; no keys are older than the template.
      mocks.selectResults = [[{ storedFileId: "stored_1" }], [{ sourceLocale: "en" }], []];

      const download = await loadProjectSourceFormatTranslationDownload(input(sourcePath));

      expect(download).toEqual({
        kind: "file",
        content: new TextEncoder().encode(NESTED_TARGET),
        contentType: "application/json",
      });
      expect(mocks.render).toHaveBeenCalledWith(
        {
          source: new TextEncoder().encode(NESTED_SOURCE),
          request: {
            sourcePath: sourcePath.split("/").pop(),
            sourceLocale: "en",
            targetLocale: "de",
            values: { "advertise.mc_otc_ad_about": "Über diese Anzeige" },
            sourceSpans: {},
          },
        },
        expect.anything(),
      );
    },
  );

  it("leaves JSON to the key/value JSON export, unmarked, when go-svc reports keys the file does not have", async () => {
    mocks.selectResults = [[{ storedFileId: "stored_1" }], [{ sourceLocale: "en" }], []];
    mocks.render.mockResolvedValue({ blob: new Blob([NESTED_TARGET]), warningCount: 1 });

    const download = await loadProjectSourceFormatTranslationDownload(input("locales/en.json"));

    // A flat JSON file is still the JSON the source is, so it is not marked as a fallback.
    expect(download).toBeNull();
  });

  it("leaves ARB to the key/value JSON export", async () => {
    const download = await loadProjectSourceFormatTranslationDownload(input("lib/l10n/app_en.arb"));

    expect(download).toBeNull();
    expect(mocks.loadProjectTranslationsAsPrefilledEntries).not.toHaveBeenCalled();
  });
});
