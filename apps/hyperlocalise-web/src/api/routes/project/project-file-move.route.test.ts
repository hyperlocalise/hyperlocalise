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
import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";
import { testClient } from "hono/testing";

import { app } from "@/api/app";
import type { AppType } from "@/api/typed-app";
import { insertStoredSourceFile } from "@/api/routes/public-jobs/public-jobs.fixture";
import { db, schema } from "@/lib/database/client";
import { createRepositorySourceFileVersion } from "@/lib/file-storage/records";
import { insertJobs } from "@/lib/job-change-events/job-writes";

import { createProjectTestFixture } from "./project.fixture";

const { resolveApiAuthContextFromSessionMock } = vi.hoisted(() => ({
  resolveApiAuthContextFromSessionMock: vi.fn(
    (options) =>
      globalThis.__resolveTestApiAuthContextFromSession?.(options) ??
      globalThis.__testApiAuthContext ??
      null,
  ),
}));

vi.mock("@/api/auth/workos-session", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/api/auth/workos-session")>();
  return {
    ...actual,
    resolveApiAuthContextFromSession: resolveApiAuthContextFromSessionMock,
  };
});

const client = testClient<AppType>(app);
const projectFixture = createProjectTestFixture();

beforeAll(async () => {
  await db.$client.query("select 1");
});

afterEach(async () => {
  vi.clearAllMocks();
  await projectFixture.cleanup();
});

async function sourceFile(
  scope: { organizationId: string; projectId: string },
  sourcePath: string,
) {
  const storedFile = await insertStoredSourceFile({
    ...scope,
    filename: `source-${randomUUID()}.json`,
    contentType: "application/json",
    sourceKind: "repository_file",
    metadata: { sourcePath },
  });
  const version = await createRepositorySourceFileVersion({
    storedFile,
    sourcePath,
    uploadSurface: "test",
  });
  return version.repositorySourceFileId;
}

describe("moving a project file", () => {
  it("renames the file and keeps its strings and translations", async () => {
    const { identity, organization, project } = await projectFixture.createStoredProjectFixture();
    const headers = await projectFixture.authHeadersFor(identity);
    const scope = { organizationId: organization.id, projectId: project.id };
    const fileId = await sourceFile(scope, "locales/en.json");
    await sourceFile(scope, "locales/taken.json");
    const [key] = await db
      .insert(schema.projectTranslationKeys)
      .values({
        ...scope,
        repositorySourceFileId: fileId,
        key: "greeting",
        sourceText: "Hello",
        normalizedSourceText: "Hello",
      })
      .returning();
    await db.insert(schema.projectTranslations).values({
      ...scope,
      translationKeyId: key!.id,
      targetLocale: "fr",
      text: "Bonjour",
    });

    const move = (sourcePath: string, newSourcePath: string) =>
      client.api.orgs[":organizationSlug"].projects[":projectId"].files.move.$post(
        {
          param: {
            organizationSlug: identity.organization.slug ?? "missing-slug",
            projectId: project.id,
          },
          json: { sourcePath, newSourcePath },
        },
        { headers },
      );

    const response = await move("locales/en.json", "./i18n//en.json");
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ file: { sourcePath: "i18n/en.json" } });

    const [file] = await db
      .select()
      .from(schema.repositorySourceFiles)
      .where(eq(schema.repositorySourceFiles.id, fileId));
    expect(file).toMatchObject({ sourcePath: "i18n/en.json" });
    const versions = await db
      .select({ sourcePath: schema.repositorySourceFileVersions.sourcePath })
      .from(schema.repositorySourceFileVersions)
      .where(eq(schema.repositorySourceFileVersions.repositorySourceFileId, fileId));
    expect(versions).toEqual([{ sourcePath: "i18n/en.json" }]);
    const translations = await db
      .select({
        fileId: schema.projectTranslationKeys.repositorySourceFileId,
        text: schema.projectTranslations.text,
      })
      .from(schema.projectTranslations)
      .innerJoin(
        schema.projectTranslationKeys,
        eq(schema.projectTranslationKeys.id, schema.projectTranslations.translationKeyId),
      )
      .where(eq(schema.projectTranslations.projectId, project.id));
    expect(translations).toEqual([{ fileId, text: "Bonjour" }]);

    const taken = await move("i18n/en.json", "locales/taken.json");
    expect(taken.status).toBe(409);
    expect(await taken.json()).toMatchObject({ error: "source_path_taken" });

    const otherFormat = await move("i18n/en.json", "i18n/en.yaml");
    expect(otherFormat.status).toBe(400);
    expect(await otherFormat.json()).toMatchObject({ error: "source_path_format_mismatch" });

    const missing = await move("locales/en.json", "locales/fr.json");
    expect(missing.status).toBe(404);
    expect(await missing.json()).toMatchObject({ error: "source_file_not_found" });
  });

  it("renames the file on its jobs, and for the jobs made later", async () => {
    const { identity, organization, project } = await projectFixture.createStoredProjectFixture();
    const headers = await projectFixture.authHeadersFor(identity);
    const scope = { organizationId: organization.id, projectId: project.id };
    const versionOf = async (sourcePath: string) => {
      const fileId = await sourceFile(scope, sourcePath);
      const [version] = await db
        .select()
        .from(schema.repositorySourceFileVersions)
        .where(eq(schema.repositorySourceFileVersions.repositorySourceFileId, fileId));
      return version!;
    };
    const jobOn = async (version: { id: string; storedFileId: string }, sourcePath: string) => {
      const id = `job_${randomUUID()}`;
      await insertJobs(db, {
        values: {
          id,
          ...scope,
          kind: "proofread",
          status: "waiting_for_review",
          inputPayload: {
            sourceFileId: version.storedFileId,
            targetLocales: ["fr"],
            metadata: {
              title: "Check the shop",
              sourcePath,
              sourceFilename: sourcePath.split("/").at(-1),
            },
          },
        },
      });
      await db
        .insert(schema.translationJobDetails)
        .values({ jobId: id, type: "file", sourceFileVersionId: version.id });
      return id;
    };
    const readMetadata = async (jobId: string) => {
      const [job] = await db.select().from(schema.jobs).where(eq(schema.jobs.id, jobId));
      return (job!.inputPayload as { metadata: unknown }).metadata;
    };
    const moved = await versionOf("locales/shop.json");
    const other = await versionOf("locales/other.json");
    // Another branch has the same upload of `shared.json`, at the old path.
    const shared = await versionOf("locales/shared.json");
    const [sharedFile] = await db
      .select()
      .from(schema.storedFiles)
      .where(eq(schema.storedFiles.id, shared.storedFileId));
    await createRepositorySourceFileVersion({
      storedFile: sharedFile!,
      sourcePath: "locales/shared.json",
      branchName: "feature",
      uploadSurface: "test",
    });
    const jobId = await jobOn(moved, "locales/shop.json");
    const otherJobId = await jobOn(other, "locales/other.json");

    for (const name of ["shop", "shared"]) {
      const response = await client.api.orgs[":organizationSlug"].projects[
        ":projectId"
      ].files.move.$post(
        {
          param: {
            organizationSlug: identity.organization.slug ?? "missing-slug",
            projectId: project.id,
          },
          json: { sourcePath: `locales/${name}.json`, newSourcePath: `web/${name}-new.json` },
        },
        { headers },
      );
      expect(response.status).toBe(200);
    }

    expect(await readMetadata(jobId)).toEqual({
      title: "Check the shop",
      sourcePath: "web/shop-new.json",
      sourceFilename: "shop-new.json",
    });
    expect(await readMetadata(otherJobId)).toMatchObject({ sourcePath: "locales/other.json" });
    const storedPath = async (fileId: string) => {
      const [file] = await db
        .select()
        .from(schema.storedFiles)
        .where(eq(schema.storedFiles.id, fileId));
      return (file!.metadata as { sourcePath: string }).sourcePath;
    };
    expect(await storedPath(moved.storedFileId)).toBe("web/shop-new.json");
    expect(await storedPath(shared.storedFileId)).toBe("locales/shared.json");
  });

  it("refuses to move a file a content sync keeps in step with a connected app", async () => {
    const { identity, organization, project } = await projectFixture.createStoredProjectFixture();
    const headers = await projectFixture.authHeadersFor(identity);
    const scope = { organizationId: organization.id, projectId: project.id };
    const fileId = await sourceFile(scope, "gdrive/Doc.docx.json");
    await sourceFile(scope, "webflow/site/posts/harbour.json");
    await sourceFile(scope, "locales/plain.json");
    const [automation] = await db
      .insert(schema.workspaceAutomations)
      .values({
        organizationId: organization.id,
        projectId: project.id,
        kind: "content_sync",
        name: "Drive sync",
        instructions: "",
      })
      .returning({ id: schema.workspaceAutomations.id });
    await db.insert(schema.googleDriveFileSyncStates).values({
      ...scope,
      automationId: automation!.id,
      folderId: "folder",
      driveFileId: "drive-file",
      mimeType: "application/json",
      ingestFormat: "json",
      sourcePath: "gdrive/Doc.docx.json",
      sourceContentHash: "hash",
    });
    await db.insert(schema.webflowItemSyncStates).values({
      organizationId: organization.id,
      automationId: automation!.id,
      siteId: "site",
      collectionId: "posts",
      itemId: "item",
      slug: "harbour",
      sourceHash: "hash",
    });

    const move = (sourcePath: string, newSourcePath: string) =>
      client.api.orgs[":organizationSlug"].projects[":projectId"].files.move.$post(
        {
          param: {
            organizationSlug: identity.organization.slug ?? "missing-slug",
            projectId: project.id,
          },
          json: { sourcePath, newSourcePath },
        },
        { headers },
      );

    const synced = await move("gdrive/Doc.docx.json", "docs/Doc.docx.json");
    expect(synced.status).toBe(409);
    expect(await synced.json()).toMatchObject({ error: "source_file_connector_synced" });
    const [file] = await db
      .select({ sourcePath: schema.repositorySourceFiles.sourcePath })
      .from(schema.repositorySourceFiles)
      .where(eq(schema.repositorySourceFiles.id, fileId));
    expect(file).toMatchObject({ sourcePath: "gdrive/Doc.docx.json" });

    const webflow = await move("webflow/site/posts/harbour.json", "posts/harbour.json");
    expect(webflow.status).toBe(409);

    const plain = await move("locales/plain.json", "locales/renamed.json");
    expect(plain.status).toBe(200);
  });
});
