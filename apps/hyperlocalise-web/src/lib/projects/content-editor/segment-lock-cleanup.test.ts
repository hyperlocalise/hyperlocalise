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

import { and, eq, inArray } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it } from "vite-plus/test";

import { createProjectTestFixture } from "@/api/routes/project/project.fixture";
import { db, schema } from "@/lib/database/client";

const projectFixture = createProjectTestFixture();

beforeAll(async () => {
  await db.$client.query("select 1");
});

afterEach(async () => {
  await projectFixture.cleanup();
});

async function lockIds(organizationId: string) {
  const rows = await db
    .select({
      projectId: schema.projectContentEditorSegmentLocks.projectId,
      externalStringId: schema.projectContentEditorSegmentLocks.externalStringId,
    })
    .from(schema.projectContentEditorSegmentLocks)
    .where(eq(schema.projectContentEditorSegmentLocks.organizationId, organizationId));
  return rows.map((row) => `${row.projectId}|${row.externalStringId}`).sort();
}

describe("segment locks follow deletes", () => {
  it("removes a key's, a file's and a project's locks with them, and keeps TMS locks", async () => {
    const { organization, project } = await projectFixture.createStoredProjectFixture();
    const files = await db
      .insert(schema.repositorySourceFiles)
      .values(
        ["main", "feature"].map((branchName) => ({
          organizationId: organization.id,
          projectId: project.id,
          sourcePath: "hero.png",
          branchName,
        })),
      )
      .returning({
        id: schema.repositorySourceFiles.id,
        branchName: schema.repositorySourceFiles.branchName,
      });
    const mainFile = files.find((file) => file.branchName === "main")!.id;
    const featureFile = files.find((file) => file.branchName === "feature")!.id;
    const [jsonFile] = await db
      .insert(schema.repositorySourceFiles)
      .values({
        organizationId: organization.id,
        projectId: project.id,
        sourcePath: "en.json",
        branchName: "main",
      })
      .returning({ id: schema.repositorySourceFiles.id });
    const keys = await db
      .insert(schema.projectTranslationKeys)
      .values(
        ["kept", "removed"].map((key) => ({
          organizationId: organization.id,
          projectId: project.id,
          repositorySourceFileId: jsonFile!.id,
          key,
          sourceText: key,
          normalizedSourceText: key,
        })),
      )
      .returning({ id: schema.projectTranslationKeys.id, key: schema.projectTranslationKeys.key });
    const keptKey = keys.find((key) => key.key === "kept")!.id;
    const removedKey = keys.find((key) => key.key === "removed")!.id;
    const externalProjectId = "ext:crowdin:42";
    await db.insert(schema.projectContentEditorSegmentLocks).values(
      [
        [project.id, keptKey],
        [project.id, removedKey],
        [project.id, mainFile],
        [project.id, featureFile],
        [project.id, "image:hero.png"],
        [externalProjectId, "1001"],
      ].map(([projectId, externalStringId]) => ({
        organizationId: organization.id,
        projectId: projectId!,
        targetLocale: "fr-FR",
        externalStringId: externalStringId!,
      })),
    );

    await db
      .delete(schema.projectTranslationKeys)
      .where(eq(schema.projectTranslationKeys.id, removedKey));
    expect(await lockIds(organization.id)).not.toContain(`${project.id}|${removedKey}`);
    expect(await lockIds(organization.id)).toContain(`${project.id}|${keptKey}`);

    // The feature branch's copy goes; main still has hero.png, so its path lock stays.
    await db
      .delete(schema.repositorySourceFiles)
      .where(eq(schema.repositorySourceFiles.id, featureFile));
    expect(await lockIds(organization.id)).toEqual(
      [
        `${project.id}|${keptKey}`,
        `${project.id}|${mainFile}`,
        `${project.id}|image:hero.png`,
        `${externalProjectId}|1001`,
      ].sort(),
    );

    await db
      .delete(schema.repositorySourceFiles)
      .where(
        and(
          eq(schema.repositorySourceFiles.projectId, project.id),
          inArray(schema.repositorySourceFiles.id, [mainFile]),
        ),
      );
    expect(await lockIds(organization.id)).toEqual(
      [`${project.id}|${keptKey}`, `${externalProjectId}|1001`].sort(),
    );

    await db.delete(schema.projects).where(eq(schema.projects.id, project.id));
    expect(await lockIds(organization.id)).toEqual([`${externalProjectId}|1001`]);
  });
});
