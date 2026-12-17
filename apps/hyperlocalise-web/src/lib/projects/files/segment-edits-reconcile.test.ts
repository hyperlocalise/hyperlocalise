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

import { asc, eq } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it } from "vite-plus/test";

import { createProjectTestFixture } from "@/api/routes/project/project.fixture";
import { insertStoredSourceFile } from "@/api/routes/public-jobs/public-jobs.fixture";
import { db, schema } from "@/lib/database/client";
import { createRepositorySourceFileVersion } from "@/lib/file-storage/records";

import { reconcileSourceFileTranslationKeys } from "./reconcile-source-file-translation-keys";
import { segmentJoinKey, segmentJoinText, type SegmentEdit } from "./segment-edits";
import { claimSourceFileIngest } from "./source-file-ingest";

const { cleanup, createStoredProjectFixture } = createProjectTestFixture();

beforeAll(async () => {
  await db.$client.query("select 1");
});

afterEach(async () => {
  await cleanup();
});

const SOURCE_PATH = "docs/brochure.docx";

async function ingest(
  scope: { organizationId: string; projectId: string },
  entries: { key: string; text: string; position: number }[],
) {
  const storedFile = await insertStoredSourceFile({
    ...scope,
    filename: `source-${randomUUID()}`,
    contentType: "application/octet-stream",
    sourceKind: "repository_file",
    metadata: { sourcePath: SOURCE_PATH },
  });
  const version = await createRepositorySourceFileVersion({
    storedFile,
    sourcePath: SOURCE_PATH,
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
  });
  return version.repositorySourceFileId;
}

async function visibleKeys(projectId: string) {
  const rows = await db
    .select({
      key: schema.projectTranslationKeys.key,
      sourceText: schema.projectTranslationKeys.sourceText,
      isHidden: schema.projectTranslationKeys.isHidden,
    })
    .from(schema.projectTranslationKeys)
    .where(eq(schema.projectTranslationKeys.projectId, projectId))
    .orderBy(asc(schema.projectTranslationKeys.position));
  return rows.filter((row) => !row.isHidden).map((row) => [row.key, row.sourceText]);
}

const PARAGRAPHS = [
  { key: "word/document.xml#1", text: "The quick brown fox", position: 1 },
  { key: "word/document.xml#2", text: "jumps over the lazy dog.", position: 2 },
  { key: "word/document.xml#3", text: "First sentence. Second sentence.", position: 3 },
];

describe("ingest with saved segment edits", () => {
  it("keeps joined and split segments when the same file is uploaded again", async () => {
    const { organization, project } = await createStoredProjectFixture();
    const scope = { organizationId: organization.id, projectId: project.id };
    const fileId = await ingest(scope, PARAGRAPHS);

    const joinKeys = ["word/document.xml#1", "word/document.xml#2"];
    const edits: SegmentEdit[] = [
      { kind: "join", keys: joinKeys, texts: [PARAGRAPHS[0]!.text, PARAGRAPHS[1]!.text] },
      {
        kind: "split",
        key: "word/document.xml#3",
        parts: ["First sentence. ", "Second sentence."],
      },
    ];
    await db
      .update(schema.repositorySourceFiles)
      .set({ segmentEdits: edits })
      .where(eq(schema.repositorySourceFiles.id, fileId));

    await ingest(scope, PARAGRAPHS);

    expect(await visibleKeys(project.id)).toEqual([
      [segmentJoinKey(joinKeys), segmentJoinText([PARAGRAPHS[0]!.text, PARAGRAPHS[1]!.text])],
      ["word/document.xml#3#srx.0", "First sentence. "],
      ["word/document.xml#3#srx.1", "Second sentence."],
    ]);
  });

  it("goes back to the file's own segments for a paragraph whose text changed", async () => {
    const { organization, project } = await createStoredProjectFixture();
    const scope = { organizationId: organization.id, projectId: project.id };
    const fileId = await ingest(scope, PARAGRAPHS);
    await db
      .update(schema.repositorySourceFiles)
      .set({
        segmentEdits: [
          {
            kind: "split",
            key: "word/document.xml#3",
            parts: ["First sentence. ", "Second sentence."],
          },
        ],
      })
      .where(eq(schema.repositorySourceFiles.id, fileId));

    await ingest(scope, [
      PARAGRAPHS[0]!,
      PARAGRAPHS[1]!,
      { key: "word/document.xml#3", text: "First sentence. A new second sentence.", position: 3 },
    ]);

    expect(await visibleKeys(project.id)).toEqual([
      ["word/document.xml#1", PARAGRAPHS[0]!.text],
      ["word/document.xml#2", PARAGRAPHS[1]!.text],
      ["word/document.xml#3", "First sentence. A new second sentence."],
    ]);
  });
});
