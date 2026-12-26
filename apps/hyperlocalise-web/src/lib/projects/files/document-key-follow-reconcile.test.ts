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
import { afterEach, beforeAll, describe, expect, it } from "vite-plus/test";

import { createProjectTestFixture } from "@/api/routes/project/project.fixture";
import { insertStoredSourceFile } from "@/api/routes/public-jobs/public-jobs.fixture";
import { db, schema } from "@/lib/database/client";
import { createRepositorySourceFileVersion } from "@/lib/file-storage/records";
import { importApprovedProjectTranslationsFromEntries } from "@/lib/projects/translations/project-translation-service";

import { reconcileSourceFileTranslationKeys } from "./reconcile-source-file-translation-keys";
import { claimSourceFileIngest } from "./source-file-ingest";

const { cleanup, createStoredProjectFixture } = createProjectTestFixture();

beforeAll(async () => {
  await db.$client.query("select 1");
});

afterEach(async () => {
  await cleanup();
});

async function ingest(
  scope: { organizationId: string; projectId: string },
  sourcePath: string,
  entries: { key: string; text: string }[],
) {
  const storedFile = await insertStoredSourceFile({
    ...scope,
    filename: `source-${randomUUID()}`,
    contentType: "application/octet-stream",
    sourceKind: "repository_file",
    metadata: { sourcePath },
  });
  const version = await createRepositorySourceFileVersion({
    storedFile,
    sourcePath,
    sourceHash: `sha256:${randomUUID()}`,
    uploadSurface: "test",
  });
  const workflowRunId = `run_${randomUUID()}`;
  await claimSourceFileIngest({
    sourceFileVersionId: version.id,
    organizationId: scope.organizationId,
    workflowRunId,
  });
  await reconcileSourceFileTranslationKeys({
    ...scope,
    repositorySourceFileId: version.repositorySourceFileId,
    sourceFileVersionId: version.id,
    workflowRunId,
    entries: entries.map((entry) => ({ ...entry, context: null })),
    sourcePath,
  });
  return version.id;
}

async function readTranslations(projectId: string) {
  const rows = await db
    .select({
      key: schema.projectTranslationKeys.key,
      sourceText: schema.projectTranslationKeys.sourceText,
      sourceChangedVersionId: schema.projectTranslationKeys.sourceChangedVersionId,
      isHidden: schema.projectTranslationKeys.isHidden,
      text: schema.projectTranslations.text,
      status: schema.projectTranslations.status,
    })
    .from(schema.projectTranslationKeys)
    .leftJoin(
      schema.projectTranslations,
      eq(schema.projectTranslations.translationKeyId, schema.projectTranslationKeys.id),
    )
    .where(eq(schema.projectTranslationKeys.projectId, projectId));
  return Object.fromEntries(rows.map((row) => [row.key, row]));
}

const CASES = [
  {
    format: "Markdown",
    sourcePath: "docs/guide.md",
    keys: ["md.paragraph", "md.paragraph.2", "md.paragraph.3", "md.paragraph.4"],
  },
  {
    format: "AsciiDoc",
    sourcePath: "docs/guide.adoc",
    keys: ["adoc.paragraph", "adoc.paragraph.2", "adoc.paragraph.3", "adoc.paragraph.4"],
  },
  {
    format: "plain text",
    sourcePath: "notes/readme.txt",
    keys: ["txt.0001", "txt.0002", "txt.0003", "txt.0004"],
  },
  {
    format: "PDF",
    sourcePath: "brochures/spring.pdf",
    keys: ["page-1#1", "page-1#2", "page-1#3", "page-1#4"],
  },
] as const;

describe("re-importing a positional document file", () => {
  for (const { format, sourcePath, keys } of CASES) {
    it(`keeps each ${format} paragraph's translation when one is inserted at the top`, async () => {
      const { organization, project } = await createStoredProjectFixture();
      const scope = { organizationId: organization.id, projectId: project.id };
      await ingest(scope, sourcePath, [
        { key: keys[0], text: "One" },
        { key: keys[1], text: "Two" },
        { key: keys[2], text: "Three" },
      ]);
      await importApprovedProjectTranslationsFromEntries({
        ...scope,
        sourcePath,
        targetLocale: "fr",
        entries: { [keys[0]]: "Un", [keys[1]]: "Deux", [keys[2]]: "Trois" },
      });

      await ingest(scope, sourcePath, [
        { key: keys[0], text: "New" },
        { key: keys[1], text: "One" },
        { key: keys[2], text: "Two" },
        { key: keys[3], text: "Three" },
      ]);

      const rows = await readTranslations(project.id);
      expect(Object.keys(rows).sort()).toEqual([...keys].sort());
      expect(rows[keys[0]]).toMatchObject({ sourceText: "New", text: null });
      expect(rows[keys[1]]).toMatchObject({ sourceText: "One", text: "Un", status: "approved" });
      expect(rows[keys[2]]).toMatchObject({ sourceText: "Two", text: "Deux", status: "approved" });
      expect(rows[keys[3]]).toMatchObject({
        sourceText: "Three",
        text: "Trois",
        status: "approved",
      });
    });
  }

  it("hides a removed Markdown paragraph with its translation and moves the rest up", async () => {
    const { organization, project } = await createStoredProjectFixture();
    const scope = { organizationId: organization.id, projectId: project.id };
    const sourcePath = "docs/guide.md";
    await ingest(scope, sourcePath, [
      { key: "md.paragraph", text: "Gone" },
      { key: "md.paragraph.2", text: "Thanks" },
    ]);
    await importApprovedProjectTranslationsFromEntries({
      ...scope,
      sourcePath,
      targetLocale: "fr",
      entries: { "md.paragraph": "Parti", "md.paragraph.2": "Merci" },
    });

    await ingest(scope, sourcePath, [{ key: "md.paragraph", text: "Thanks" }]);

    const rows = await readTranslations(project.id);
    const visible = Object.values(rows).filter((row) => !row.isHidden);
    expect(visible.map((row) => row.key)).toEqual(["md.paragraph"]);
    expect(rows["md.paragraph"]).toMatchObject({ text: "Merci", status: "approved" });
    expect(Object.values(rows).filter((row) => row.isHidden)).toEqual([
      expect.objectContaining({ sourceText: "Gone", text: "Parti", status: "approved" }),
    ]);
  });
});
