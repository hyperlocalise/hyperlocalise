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

import { randomUUID } from "node:crypto";

import { eq } from "drizzle-orm";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const { enqueueMock } = vi.hoisted(() => ({ enqueueMock: vi.fn() }));

vi.mock("@/workflows/adapters", () => ({
  createSourceFileIngestQueue: () => ({ enqueue: enqueueMock }),
}));

import { createProjectTestFixture } from "@/api/routes/project/project.fixture";
import { insertStoredSourceFile } from "@/api/routes/public-jobs/public-jobs.fixture";
import { db, schema } from "@/lib/database/client";
import { createRepositorySourceFileVersion } from "@/lib/file-storage/records";
import { importApprovedProjectTranslationsFromEntries } from "@/lib/projects/translations/project-translation-service";

import { reconcileSourceFileTranslationKeys } from "./reconcile-source-file-translation-keys";
import { claimSourceFileIngest } from "./source-file-ingest";
import { updateRepositorySourceFileImportSettings } from "./source-file-import-settings";
import { defaultRepositorySourceFileImportSettings } from "./source-file-import-settings-schema";

const projectFixture = createProjectTestFixture();
const { cleanup, createStoredProjectFixture } = projectFixture;

const SOURCE_PATH = "locales/en.json";

beforeAll(async () => {
  await db.$client.query("select 1");
});

beforeEach(() => {
  vi.clearAllMocks();
  enqueueMock.mockResolvedValue({ ids: ["run_reread"] });
});

afterEach(async () => {
  await cleanup();
});

async function uploadVersion(
  organizationId: string,
  projectId: string,
  options: { deleteMissingKeys?: boolean } = {},
) {
  const storedFile = await insertStoredSourceFile({
    organizationId,
    projectId,
    filename: `source-${randomUUID()}.json`,
    contentType: "application/json",
    sourceKind: "repository_file",
    metadata: { sourcePath: SOURCE_PATH },
  });
  return createRepositorySourceFileVersion({
    storedFile,
    sourcePath: SOURCE_PATH,
    sourceHash: `sha256:${randomUUID()}`,
    uploadSurface: "test",
    ...options,
  });
}

async function ingest(
  version: { id: string; repositorySourceFileId: string },
  input: { organizationId: string; projectId: string; workflowRunId: string },
  entries: { key: string; text: string }[],
) {
  const claim = await claimSourceFileIngest({
    sourceFileVersionId: version.id,
    organizationId: input.organizationId,
    workflowRunId: input.workflowRunId,
  });
  expect(claim).not.toBeNull();
  return reconcileSourceFileTranslationKeys({
    organizationId: input.organizationId,
    projectId: input.projectId,
    repositorySourceFileId: version.repositorySourceFileId,
    sourceFileVersionId: version.id,
    workflowRunId: input.workflowRunId,
    entries: entries.map((entry) => ({ ...entry, context: null })),
  });
}

async function readVersion(id: string) {
  const [row] = await db
    .select()
    .from(schema.repositorySourceFileVersions)
    .where(eq(schema.repositorySourceFileVersions.id, id));
  return row!;
}

function saveSettings(organizationId: string, projectId: string) {
  return updateRepositorySourceFileImportSettings({
    organizationId,
    projectId,
    sourcePath: SOURCE_PATH,
    settings: defaultRepositorySourceFileImportSettings(),
  });
}

describe("re-reading a file after its import settings change", () => {
  it("re-reads the published version, keeping translations of keys that still match and hiding the rest", async () => {
    const { organization, project } = await createStoredProjectFixture();
    const scope = { organizationId: organization.id, projectId: project.id };
    const version = await uploadVersion(organization.id, project.id);
    await ingest(version, { ...scope, workflowRunId: "run_first" }, [
      { key: "keep", text: "Keep" },
      { key: "drop", text: "Drop" },
    ]);
    await importApprovedProjectTranslationsFromEntries({
      ...scope,
      sourcePath: SOURCE_PATH,
      targetLocale: "fr",
      entries: { keep: "Garder", drop: "Lâcher" },
    });

    const result = await saveSettings(organization.id, project.id);
    expect(result).toMatchObject({
      ok: true,
      reingest: { queued: true, sourceFileVersionId: version.id },
    });
    expect(enqueueMock).toHaveBeenCalledWith(
      expect.objectContaining({ sourceFileVersionId: version.id, reingest: true }),
    );
    expect(await readVersion(version.id)).toMatchObject({ ingestState: "pending" });

    // The workflow reads the file again with the new settings, which drop one key and add one.
    await expect(
      ingest(version, { ...scope, workflowRunId: "run_reread" }, [
        { key: "keep", text: "Keep" },
        { key: "added", text: "Added" },
      ]),
    ).resolves.toMatchObject({ status: "ingested" });

    expect(await readVersion(version.id)).toMatchObject({
      ingestState: "ingested",
      ingestError: null,
    });
    const keys = await db
      .select({
        id: schema.projectTranslationKeys.id,
        key: schema.projectTranslationKeys.key,
        isHidden: schema.projectTranslationKeys.isHidden,
      })
      .from(schema.projectTranslationKeys)
      .where(eq(schema.projectTranslationKeys.projectId, project.id));
    expect(
      keys
        .filter((row) => !row.isHidden)
        .map((row) => row.key)
        .sort(),
    ).toEqual(["added", "keep"]);
    // The key the new settings leave out is hidden with its translation, not deleted.
    const dropId = keys.find((row) => row.key === "drop" && row.isHidden)!.id;

    const translations = await db
      .select({
        text: schema.projectTranslations.text,
        translationKeyId: schema.projectTranslations.translationKeyId,
      })
      .from(schema.projectTranslations)
      .where(eq(schema.projectTranslations.projectId, project.id));
    const keepId = keys.find((row) => row.key === "keep")!.id;
    expect(translations).toEqual(
      expect.arrayContaining([
        { text: "Garder", translationKeyId: keepId },
        { text: "Lâcher", translationKeyId: dropId },
      ]),
    );
    expect(translations).toHaveLength(2);
  });

  it("hides the keys new settings leave out, even after an upload that deleted missing keys", async () => {
    const { organization, project } = await createStoredProjectFixture();
    const scope = { organizationId: organization.id, projectId: project.id };
    const first = await uploadVersion(organization.id, project.id);
    await ingest(first, { ...scope, workflowRunId: "run_first" }, [
      { key: "keep", text: "Keep" },
      { key: "filtered", text: "Filtered" },
      { key: "removed", text: "Removed" },
    ]);
    await importApprovedProjectTranslationsFromEntries({
      ...scope,
      sourcePath: SOURCE_PATH,
      targetLocale: "fr",
      entries: { keep: "Garder", filtered: "Filtré", removed: "Retiré" },
    });
    const readStrings = async () =>
      db
        .select({
          key: schema.projectTranslationKeys.key,
          isHidden: schema.projectTranslationKeys.isHidden,
          text: schema.projectTranslations.text,
        })
        .from(schema.projectTranslationKeys)
        .leftJoin(
          schema.projectTranslations,
          eq(schema.projectTranslations.translationKeyId, schema.projectTranslationKeys.id),
        )
        .where(eq(schema.projectTranslationKeys.projectId, project.id))
        .orderBy(schema.projectTranslationKeys.key);

    const second = await uploadVersion(organization.id, project.id, { deleteMissingKeys: true });
    await ingest(second, { ...scope, workflowRunId: "run_second" }, [
      { key: "keep", text: "Keep" },
      { key: "filtered", text: "Filtered" },
    ]);
    expect(await readStrings()).toEqual([
      { key: "filtered", isHidden: false, text: "Filtré" },
      { key: "keep", isHidden: false, text: "Garder" },
    ]);

    await saveSettings(organization.id, project.id);
    await ingest(second, { ...scope, workflowRunId: "run_reread" }, [
      { key: "keep", text: "Keep" },
    ]);
    expect(await readStrings()).toEqual([
      { key: "filtered", isHidden: true, text: "Filtré" },
      { key: "keep", isHidden: false, text: "Garder" },
    ]);
  });

  it("re-reads the newest upload when it failed under the old settings", async () => {
    const { organization, project } = await createStoredProjectFixture();
    const scope = { organizationId: organization.id, projectId: project.id };
    const published = await uploadVersion(organization.id, project.id);
    await ingest(published, { ...scope, workflowRunId: "run_first" }, [{ key: "a", text: "A" }]);
    const failed = await uploadVersion(organization.id, project.id);
    await db
      .update(schema.repositorySourceFileVersions)
      .set({ ingestState: "failed", ingestError: "the file could not be parsed" })
      .where(eq(schema.repositorySourceFileVersions.id, failed.id));

    const result = await saveSettings(organization.id, project.id);

    expect(result).toMatchObject({ reingest: { queued: true, sourceFileVersionId: failed.id } });
    // It never finished reading, so its upload automations have not run yet.
    expect(enqueueMock.mock.calls[0]![0]).not.toHaveProperty("reingest");
    expect(await readVersion(failed.id)).toMatchObject({
      ingestState: "pending",
      ingestError: null,
    });
  });

  it("takes over a read left ingesting, so the old run cannot publish", async () => {
    const { organization, project } = await createStoredProjectFixture();
    const scope = { organizationId: organization.id, projectId: project.id };
    const version = await uploadVersion(organization.id, project.id);
    await claimSourceFileIngest({
      ...scope,
      sourceFileVersionId: version.id,
      workflowRunId: "run_old",
    });

    const result = await saveSettings(organization.id, project.id);

    expect(result).toMatchObject({ reingest: { queued: true, sourceFileVersionId: version.id } });
    expect(await readVersion(version.id)).toMatchObject({
      ingestState: "pending",
      ingestWorkflowRunId: null,
    });
    await expect(
      reconcileSourceFileTranslationKeys({
        ...scope,
        repositorySourceFileId: version.repositorySourceFileId,
        sourceFileVersionId: version.id,
        workflowRunId: "run_old",
        entries: [{ key: "stale", text: "Stale", context: null }],
      }),
    ).rejects.toThrow(/not owned by this workflow/);
  });

  it("puts the version back when the re-read cannot be queued", async () => {
    const { organization, project } = await createStoredProjectFixture();
    const scope = { organizationId: organization.id, projectId: project.id };
    const version = await uploadVersion(organization.id, project.id);
    await ingest(version, { ...scope, workflowRunId: "run_first" }, [{ key: "a", text: "A" }]);
    const before = await readVersion(version.id);
    enqueueMock.mockRejectedValueOnce(new Error("queue unavailable"));

    await expect(saveSettings(organization.id, project.id)).rejects.toThrow("queue unavailable");

    expect(await readVersion(version.id)).toMatchObject({
      ingestState: "ingested",
      ingestWorkflowRunId: before.ingestWorkflowRunId,
      ingestedAt: before.ingestedAt,
    });
  });
});
