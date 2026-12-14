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
import "dotenv/config";

import { eq } from "drizzle-orm";

import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { createProjectTestFixture } from "@/api/routes/project/project.fixture";
import { insertStoredSourceFile } from "@/api/routes/public-jobs/public-jobs.fixture";
import { db, schema } from "@/lib/database/client";
import { ensureRepositorySourceFile } from "@/lib/file-storage/records";

import { listPullTranslationExportCandidates } from "./github-repository-automation-pull-translations-export";

const mocks = vi.hoisted(() => ({
  loadProjectSourceFormatTranslationDownload: vi.fn(),
}));

vi.mock("@/lib/projects/files/source-format-translation-download", () => ({
  loadProjectSourceFormatTranslationDownload: mocks.loadProjectSourceFormatTranslationDownload,
}));

const projectFixture = createProjectTestFixture();
const SOURCE_PATH = "locales/en.json";
const CONFIG_JSON = {
  locales: { source: "en", targets: ["de", "fr", "es"] },
  buckets: { json: { files: [{ from: "locales/[locale].json", to: "locales/[locale].json" }] } },
};

beforeAll(async () => {
  await db.$client.query("select 1");
});

beforeEach(() => {
  mocks.loadProjectSourceFormatTranslationDownload.mockReset();
  mocks.loadProjectSourceFormatTranslationDownload.mockImplementation(
    async (input: { targetLocale: string }) => ({
      kind: "file",
      content: new TextEncoder().encode(`{"greeting":"${input.targetLocale}"}`),
      contentType: "application/json",
    }),
  );
});

afterEach(async () => {
  await projectFixture.cleanup();
});

async function createRepositoryFile(input: { targetLocales: string[] }) {
  const { organization, project } = await projectFixture.createStoredProjectFixture();
  await db
    .update(schema.projects)
    .set({ targetLocales: input.targetLocales })
    .where(eq(schema.projects.id, project.id));
  const sourceFile = await ensureRepositorySourceFile({
    organizationId: organization.id,
    projectId: project.id,
    sourcePath: SOURCE_PATH,
  });
  const storedSource = await insertStoredSourceFile({
    organizationId: organization.id,
    projectId: project.id,
    filename: "en.json",
    contentType: "application/json",
    sourceKind: "repository_file",
    metadata: { sourcePath: SOURCE_PATH },
  });
  await db.insert(schema.repositorySourceFileVersions).values({
    repositorySourceFileId: sourceFile.id,
    organizationId: organization.id,
    projectId: project.id,
    sourcePath: SOURCE_PATH,
    storedFileId: storedSource.id,
  });
  const [key] = await db
    .insert(schema.projectTranslationKeys)
    .values({
      organizationId: organization.id,
      projectId: project.id,
      repositorySourceFileId: sourceFile.id,
      key: "greeting",
      sourceText: "Hello",
      normalizedSourceText: "hello",
    })
    .returning();

  const addTranslation = (targetLocale: string, status: "approved" | "draft", text: string) =>
    db.insert(schema.projectTranslations).values({
      organizationId: organization.id,
      projectId: project.id,
      translationKeyId: key!.id,
      targetLocale,
      text,
      status,
    });

  return { organizationId: organization.id, projectId: project.id, addTranslation };
}

describe("listPullTranslationExportCandidates", () => {
  it("exports every project locale with approved translations, in the source file's format", async () => {
    const file = await createRepositoryFile({ targetLocales: ["de", "fr", "ja"] });
    await file.addTranslation("de", "approved", "Hallo");
    await file.addTranslation("fr", "approved", "Bonjour");
    // Approved for a locale the repository's config does not list.
    await file.addTranslation("ja", "approved", "こんにちは");

    const candidates = await listPullTranslationExportCandidates({
      organizationId: file.organizationId,
      projectId: file.projectId,
      configJson: CONFIG_JSON,
    });

    expect(
      candidates
        .map((candidate) => ({
          sourcePath: candidate.sourcePath,
          targetPath: candidate.targetPath,
          locale: candidate.locale,
          content: candidate.content.toString("utf-8"),
        }))
        .sort((a, b) => a.locale.localeCompare(b.locale)),
    ).toEqual([
      {
        sourcePath: SOURCE_PATH,
        targetPath: "locales/de.json",
        locale: "de",
        content: '{"greeting":"de"}',
      },
      {
        sourcePath: SOURCE_PATH,
        targetPath: "locales/fr.json",
        locale: "fr",
        content: '{"greeting":"fr"}',
      },
    ]);
    expect(mocks.loadProjectSourceFormatTranslationDownload).toHaveBeenCalledWith(
      expect.objectContaining({
        sourcePath: SOURCE_PATH,
        targetLocale: "de",
        approvedTranslationsOnly: true,
      }),
    );
  });

  it("leaves out a locale with no approved translation", async () => {
    const file = await createRepositoryFile({ targetLocales: ["de", "fr"] });
    await file.addTranslation("de", "approved", "Hallo");
    await file.addTranslation("fr", "draft", "Bonjour");

    const candidates = await listPullTranslationExportCandidates({
      organizationId: file.organizationId,
      projectId: file.projectId,
      configJson: CONFIG_JSON,
    });

    expect(candidates.map((candidate) => candidate.locale)).toEqual(["de"]);
    expect(mocks.loadProjectSourceFormatTranslationDownload).toHaveBeenCalledTimes(1);
  });

  it("leaves the repository's file alone when it cannot be written in its own format", async () => {
    const file = await createRepositoryFile({ targetLocales: ["de"] });
    await file.addTranslation("de", "approved", "Hallo");
    mocks.loadProjectSourceFormatTranslationDownload.mockResolvedValue({ kind: "unavailable" });

    const candidates = await listPullTranslationExportCandidates({
      organizationId: file.organizationId,
      projectId: file.projectId,
      configJson: CONFIG_JSON,
    });

    expect(candidates).toEqual([]);
  });
});
