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

const SOURCE_PATH = "emails/weekly.html";

beforeAll(async () => {
  await db.$client.query("select 1");
});

afterEach(async () => {
  await cleanup();
});

async function ingest(
  scope: { organizationId: string; projectId: string },
  html: string,
  entries: { key: string; text: string }[],
) {
  const storedFile = await insertStoredSourceFile({
    ...scope,
    filename: `source-${randomUUID()}.html`,
    contentType: "text/html",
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
    sourceHtml: html,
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

describe("re-importing a native HTML file", () => {
  it("keeps approved translations on their sentence when one is added above them", async () => {
    const { organization, project } = await createStoredProjectFixture();
    const scope = { organizationId: organization.id, projectId: project.id };
    // Read before segments were trimmed: the layout whitespace is in the strings.
    await ingest(scope, "<p>\n  Dear trader,\n</p><p>Thanks</p>", [
      { key: "html.p", text: "\n  Dear trader,\n" },
      { key: "html.p.2", text: "Thanks" },
    ]);
    await importApprovedProjectTranslationsFromEntries({
      ...scope,
      sourcePath: SOURCE_PATH,
      targetLocale: "fr",
      entries: { "html.p": "\n  Cher trader,\n", "html.p.2": "Merci" },
    });

    await ingest(scope, "<p>\n  Dear trader,\n</p><p>New line</p><p>Thanks</p>", [
      { key: "html.p", text: "Dear trader," },
      { key: "html.p.2", text: "New line" },
      { key: "html.p.3", text: "Thanks" },
    ]);

    const rows = await readTranslations(project.id);
    expect(Object.keys(rows).sort()).toEqual(["html.p", "html.p.2", "html.p.3"]);
    expect(rows["html.p"]).toMatchObject({
      sourceText: "Dear trader,",
      text: "Cher trader,",
      status: "approved",
    });
    expect(rows["html.p.2"]).toMatchObject({ sourceText: "New line", text: null });
    expect(rows["html.p.3"]).toMatchObject({
      sourceText: "Thanks",
      text: "Merci",
      status: "approved",
    });
  });

  it("moves translations up when a sentence is removed", async () => {
    const { organization, project } = await createStoredProjectFixture();
    const scope = { organizationId: organization.id, projectId: project.id };
    await ingest(scope, "<p>Gone</p><p>Thanks</p>", [
      { key: "html.p", text: "Gone" },
      { key: "html.p.2", text: "Thanks" },
    ]);
    await importApprovedProjectTranslationsFromEntries({
      ...scope,
      sourcePath: SOURCE_PATH,
      targetLocale: "fr",
      entries: { "html.p": "Parti", "html.p.2": "Merci" },
    });

    await ingest(scope, "<p>Thanks</p>", [{ key: "html.p", text: "Thanks" }]);

    const rows = await readTranslations(project.id);
    const visible = Object.values(rows).filter((row) => !row.isHidden);
    expect(visible.map((row) => row.key)).toEqual(["html.p"]);
    expect(rows["html.p"]).toMatchObject({ text: "Merci", status: "approved" });
    // The removed sentence is hidden with its translation, not deleted.
    const removed = Object.values(rows).filter((row) => row.isHidden);
    expect(removed).toEqual([
      expect.objectContaining({ sourceText: "Gone", text: "Parti", status: "approved" }),
    ]);
  });

  it("does not count a change to whitespace inside a sentence as a source change", async () => {
    const { organization, project } = await createStoredProjectFixture();
    const scope = { organizationId: organization.id, projectId: project.id };
    await db
      .update(schema.projects)
      .set({ approvedTranslationsOnSourceChange: "needs_review" })
      .where(eq(schema.projects.id, project.id));
    const first = await ingest(scope, "<p>Keep\n  following\n  the top traders</p>", [
      { key: "html.p", text: "Keep\n  following\n  the top traders" },
    ]);
    await importApprovedProjectTranslationsFromEntries({
      ...scope,
      sourcePath: SOURCE_PATH,
      targetLocale: "fr",
      entries: { "html.p": "Suivez les meilleurs traders" },
    });

    await ingest(scope, "<p>Keep\n  following\n  the top traders</p>", [
      { key: "html.p", text: "Keep following the top traders" },
    ]);

    expect((await readTranslations(project.id))["html.p"]).toMatchObject({
      sourceText: "Keep following the top traders",
      sourceChangedVersionId: first,
      text: "Suivez les meilleurs traders",
      status: "approved",
    });
  });
});
