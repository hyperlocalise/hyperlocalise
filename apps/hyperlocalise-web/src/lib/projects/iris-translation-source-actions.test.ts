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
import { randomUUID } from "node:crypto";

import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { createAuthTestFixture } from "@/api/test-auth.fixture";
import { db, schema } from "@/lib/database/client";
import {
  createRepositorySourceFileVersion,
  createStoredFile,
  ensureRepositorySourceFile,
} from "@/lib/file-storage/records";
import { TRANSLATION_AS_SOURCE_UPLOAD_SURFACE } from "@/lib/projects/files/translation-as-source-support";
import { uniqueTestProjectIdentifier } from "@/lib/projects/issue-identifier/test-project-identifier";
import { ensureDefaultWorkspaceTeam } from "@/lib/teams/default-workspace-team";

import { runIrisProjectAction } from "./iris-project-actions";

const fixture = createAuthTestFixture();
const SOURCE_PATH = "requests/report.docx";

/** A Chinese project, an English one that can take its English, and an unrelated French one. */
async function seed() {
  const { organization, user } = await fixture.createLocalWorkosIdentity();
  const team = await ensureDefaultWorkspaceTeam(organization.id);
  const insertProject = async (name: string, sourceLocale: string, targetLocales: string[]) => {
    const [project] = await db
      .insert(schema.projects)
      .values({
        id: `project_${randomUUID()}`,
        identifier: uniqueTestProjectIdentifier(),
        organizationId: organization.id,
        teamId: team.id,
        createdByUserId: user.id,
        name,
        source: "native",
        sourceLocale,
        targetLocales,
      })
      .returning();
    return project!;
  };
  const chinese = await insertProject("Chinese", "zh-CN", ["en-US"]);
  const english = await insertProject("English", "en-US", ["de-DE"]);
  const french = await insertProject("French", "fr-FR", ["de-DE"]);

  const addVersion = async (projectId: string, translationSource?: Record<string, string>) => {
    await ensureRepositorySourceFile({
      organizationId: organization.id,
      projectId,
      sourcePath: SOURCE_PATH,
    });
    const storedFile = await createStoredFile({
      organizationId: organization.id,
      projectId,
      createdByUserId: user.id,
      role: "source",
      sourceKind: "repository_file",
      filename: "report.docx",
      contentType: "application/octet-stream",
      content: Buffer.from(randomUUID()),
      metadata: translationSource ? { translationSource } : undefined,
    });
    return createRepositorySourceFileVersion({
      storedFile,
      sourcePath: SOURCE_PATH,
      uploadSurface: translationSource ? TRANSLATION_AS_SOURCE_UPLOAD_SURFACE : undefined,
    });
  };
  const run = (
    action: string,
    project: { id: string },
    visible: { id: string }[],
    payload: Record<string, unknown> = {},
  ) =>
    runIrisProjectAction(
      `translation_source_${action}`,
      {
        ...payload,
        organizationId: organization.id,
        userId: user.id,
        projectId: project.id,
        visibleProjectIds: visible.map(({ id }) => id),
      },
      {
        translationBuildQueue: { enqueue: vi.fn() },
        projectContentSyncQueue: { enqueue: vi.fn() },
        origin: "https://app.example",
      },
    );
  return { chinese, english, french, addVersion, run };
}

describe("runIrisProjectAction translation source", () => {
  afterEach(() => fixture.cleanup());

  it("lists the projects a translation can go to, of the ones the person can open", async () => {
    const { chinese, english, french, run } = await seed();
    expect(await run("destinations", chinese, [chinese, english, french])).toMatchObject({
      status: 200,
      body: { result: { destinations: [{ id: english.id, sourceLocale: "en-US" }] } },
    });
    expect(await run("destinations", chinese, [chinese, french])).toEqual({
      status: 200,
      body: { result: { destinations: [] } },
    });
  });

  it("says what a send would replace in the other project", async () => {
    const { chinese, english, addVersion, run } = await seed();
    const check = (visible = [chinese, english], sourcePath = SOURCE_PATH) =>
      run("destination_file", chinese, visible, { sourcePath, destinationProjectId: english.id });
    await addVersion(chinese.id);
    expect(await check()).toEqual({
      status: 200,
      body: { result: { destinationFile: { state: "empty", path: SOURCE_PATH, addedAt: null } } },
    });
    const replaced = await addVersion(english.id);
    expect(await check()).toMatchObject({
      body: { result: { destinationFile: { state: "other", versionId: replaced.id } } },
    });
    expect(await check([chinese])).toMatchObject({
      status: 404,
      body: { error: "destination_project_not_found" },
    });
    expect(await check(undefined, "requests/other.docx")).toMatchObject({
      status: 404,
      body: { error: "source_file_not_found" },
    });
  });

  it("names where a file came from only to someone who can open that project", async () => {
    const { chinese, english, addVersion, run } = await seed();
    const original = await addVersion(chinese.id);
    await addVersion(english.id, {
      projectId: chinese.id,
      sourcePath: SOURCE_PATH,
      sourceFileVersionId: original.id,
      locale: "en-US",
    });
    const received = (fromProjectName: string | null) => ({
      status: 200,
      body: { result: { received: [{ sourcePath: SOURCE_PATH, fromProjectName }] } },
    });
    expect(await run("received", english, [chinese, english])).toMatchObject(received("Chinese"));
    expect(await run("received", english, [english])).toMatchObject(received(null));
    expect(await run("sent", chinese, [chinese])).toEqual({
      status: 200,
      body: { result: { sends: [] } },
    });
  });
});
