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

import { and, desc, eq } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";

vi.mock("@/lib/activity-log/file-segment-events", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/activity-log/file-segment-events")>()),
  enqueueFileJobAgentTranslationActivities: vi.fn(async () => []),
}));

import { createAuthTestFixture } from "@/api/test-auth.fixture";
import { insertStoredSourceFile } from "@/api/routes/public-jobs/public-jobs.fixture";
import { db, schema } from "@/lib/database/client";
import {
  createRepositorySourceFileVersion,
  getRepositorySourceFilePlaceholderPatternsForStoredFile,
  getRepositorySourceFileVersionForStoredFile,
} from "@/lib/file-storage/records";
import { projectBranchService } from "@/lib/projects/branches/project-branch-service";
import { applyProjectSourceText } from "@/lib/projects/files/source-text-editing";
import { ensureDefaultWorkspaceTeam } from "@/lib/teams/default-workspace-team";

import {
  importApprovedProjectTranslationsFromEntries,
  listHiddenProjectTranslationKeysForSourcePath,
  loadProjectTranslationsAsPrefilledEntries,
  persistFileJobTranslations,
  upsertProjectTranslationKeysFromEntries,
} from "./project-translation-service";

const authFixture = createAuthTestFixture();

beforeAll(async () => {
  await db.$client.query("select 1");
});

afterEach(async () => {
  await authFixture.cleanup();
});

async function seedBranchedFile() {
  const { organization, user } = await authFixture.createLocalWorkosIdentity();
  const team = await ensureDefaultWorkspaceTeam(organization.id);
  const [project] = await db
    .insert(schema.projects)
    .values({
      id: `project_${randomUUID()}`,
      organizationId: organization.id,
      teamId: team.id,
      createdByUserId: user.id,
      name: "Website",
      description: "",
      translationContext: "",
      sourceLocale: "en-US",
      targetLocales: ["fr-FR"],
      sourceTextEditable: true,
    })
    .returning();

  await projectBranchService.ensureDefaultBranch({
    organizationId: organization.id,
    projectId: project!.id,
    createdByUserId: user.id,
  });

  const storedFile = await insertStoredSourceFile({
    organizationId: organization.id,
    projectId: project!.id,
    filename: "en.json",
    contentType: "application/json",
    sourceKind: "repository_file",
    metadata: { sourcePath: "locales/en.json" },
  });
  const mainVersion = await createRepositorySourceFileVersion({
    storedFile,
    sourcePath: "locales/en.json",
    branchName: "main",
  });
  await upsertProjectTranslationKeysFromEntries({
    organizationId: organization.id,
    projectId: project!.id,
    repositorySourceFileId: mainVersion.repositorySourceFileId,
    entries: [{ key: "greeting", text: "Hello", context: null }],
  });

  const created = await projectBranchService.create({
    organizationId: organization.id,
    projectId: project!.id,
    name: "feature-checkout",
    createdByUserId: user.id,
  });
  expect(created.ok).toBe(true);
  if (!created.ok) {
    throw new Error("failed to create branch");
  }

  const [branchFile] = await db
    .select({ id: schema.repositorySourceFiles.id })
    .from(schema.repositorySourceFiles)
    .where(
      and(
        eq(schema.repositorySourceFiles.projectId, project!.id),
        eq(schema.repositorySourceFiles.sourcePath, "locales/en.json"),
        eq(schema.repositorySourceFiles.branchName, "feature-checkout"),
      ),
    )
    .limit(1);
  const [branchVersion] = await db
    .select()
    .from(schema.repositorySourceFileVersions)
    .where(eq(schema.repositorySourceFileVersions.repositorySourceFileId, branchFile!.id))
    .orderBy(desc(schema.repositorySourceFileVersions.createdAt))
    .limit(1);

  return {
    organization,
    project: project!,
    storedFile,
    mainVersion,
    branchFile: branchFile!,
    branchVersion: branchVersion!,
  };
}

async function translationOnFile(repositorySourceFileId: string) {
  const [row] = await db
    .select({
      text: schema.projectTranslations.text,
      translationKeyId: schema.projectTranslations.translationKeyId,
    })
    .from(schema.projectTranslations)
    .innerJoin(
      schema.projectTranslationKeys,
      eq(schema.projectTranslationKeys.id, schema.projectTranslations.translationKeyId),
    )
    .where(eq(schema.projectTranslationKeys.repositorySourceFileId, repositorySourceFileId))
    .limit(1);
  return row ?? null;
}

describe("file translation jobs on version branches", () => {
  it("persists completed file jobs onto the branch bound on the job, not main", async () => {
    const seeded = await seedBranchedFile();
    const jobId = `job_${randomUUID()}`;
    await db.insert(schema.jobs).values({
      id: jobId,
      organizationId: seeded.organization.id,
      projectId: seeded.project.id,
      kind: "translation",
      status: "queued",
      inputPayload: { sourceFileId: seeded.storedFile.id },
    });
    await db.insert(schema.translationJobDetails).values({
      jobId,
      type: "file",
      sourceFileVersionId: seeded.branchVersion.id,
    });

    await persistFileJobTranslations({
      organizationId: seeded.organization.id,
      projectId: seeded.project.id,
      jobId,
      sourcePath: "locales/en.json",
      sourceLocale: "en-US",
      targetLocale: "fr-FR",
      sourceEntries: { greeting: "Hello" },
      targetEntries: { greeting: "Bonjour" },
    });

    expect(await translationOnFile(seeded.branchFile.id)).toMatchObject({ text: "Bonjour" });
    expect(await translationOnFile(seeded.mainVersion.repositorySourceFileId)).toBeNull();
  });

  it("falls back to the main file when the job has no source version", async () => {
    const seeded = await seedBranchedFile();
    const jobId = `job_${randomUUID()}`;
    await db.insert(schema.jobs).values({
      id: jobId,
      organizationId: seeded.organization.id,
      projectId: seeded.project.id,
      kind: "translation",
      status: "queued",
      inputPayload: { sourceFileId: seeded.storedFile.id },
    });
    await db.insert(schema.translationJobDetails).values({
      jobId,
      type: "file",
    });

    await persistFileJobTranslations({
      organizationId: seeded.organization.id,
      projectId: seeded.project.id,
      jobId,
      sourcePath: "locales/en.json",
      sourceLocale: "en-US",
      targetLocale: "fr-FR",
      sourceEntries: { greeting: "Hello" },
      targetEntries: { greeting: "Bonjour" },
    });

    expect(await translationOnFile(seeded.mainVersion.repositorySourceFileId)).toMatchObject({
      text: "Bonjour",
    });
    expect(await translationOnFile(seeded.branchFile.id)).toBeNull();
  });

  it("prefers the requested branch when a stored blob is shared after a clone", async () => {
    const seeded = await seedBranchedFile();

    const withoutBranch = await getRepositorySourceFileVersionForStoredFile({
      organizationId: seeded.organization.id,
      projectId: seeded.project.id,
      fileId: seeded.storedFile.id,
    });
    expect(withoutBranch?.id).toBe(seeded.mainVersion.id);

    const onBranch = await getRepositorySourceFileVersionForStoredFile({
      organizationId: seeded.organization.id,
      projectId: seeded.project.id,
      fileId: seeded.storedFile.id,
      branchName: "feature-checkout",
    });
    expect(onBranch?.id).toBe(seeded.branchVersion.id);
  });

  it("reads a shared blob's path and placeholder patterns from the requested branch", async () => {
    const seeded = await seedBranchedFile();
    // What moving the file on the branch does: both branches still share the stored file.
    await db
      .update(schema.repositorySourceFiles)
      .set({ sourcePath: "checkout/en.json", placeholderPatterns: ["branch"] })
      .where(eq(schema.repositorySourceFiles.id, seeded.branchFile.id));
    await db
      .update(schema.repositorySourceFileVersions)
      .set({ sourcePath: "checkout/en.json" })
      .where(eq(schema.repositorySourceFileVersions.id, seeded.branchVersion.id));
    const scope = { organizationId: seeded.organization.id, fileId: seeded.storedFile.id };

    const onBranch = await getRepositorySourceFileVersionForStoredFile({
      ...scope,
      branchName: "feature-checkout",
    });
    expect(onBranch?.sourcePath).toBe("checkout/en.json");
    expect((await getRepositorySourceFileVersionForStoredFile(scope))?.sourcePath).toBe(
      "locales/en.json",
    );
    expect(
      await getRepositorySourceFilePlaceholderPatternsForStoredFile({
        ...scope,
        branchName: "feature-checkout",
      }),
    ).toEqual(["branch"]);
    expect(await getRepositorySourceFilePlaceholderPatternsForStoredFile(scope)).toEqual([]);
  });

  it("lists the hidden keys of the job's branch file, not main's", async () => {
    const seeded = await seedBranchedFile();
    await db
      .update(schema.projectTranslationKeys)
      .set({ isHidden: true })
      .where(eq(schema.projectTranslationKeys.repositorySourceFileId, seeded.branchFile.id));
    const jobId = `job_${randomUUID()}`;
    await db.insert(schema.jobs).values({
      id: jobId,
      organizationId: seeded.organization.id,
      projectId: seeded.project.id,
      kind: "translation",
      status: "queued",
      inputPayload: { sourceFileId: seeded.storedFile.id, branch: "feature-checkout" },
    });
    await db.insert(schema.translationJobDetails).values({
      jobId,
      type: "file",
      sourceFileVersionId: seeded.branchVersion.id,
    });
    const input = {
      projectId: seeded.project.id,
      sourcePath: "locales/en.json",
      keys: ["greeting"],
    };

    expect(await listHiddenProjectTranslationKeysForSourcePath({ ...input, jobId })).toEqual([
      "greeting",
    ]);
    expect(await listHiddenProjectTranslationKeysForSourcePath(input)).toEqual([]);
  });

  it("applies source-text edits from the job's file, not a sibling branch", async () => {
    const seeded = await seedBranchedFile();
    const [mainKey] = await db
      .select({ id: schema.projectTranslationKeys.id })
      .from(schema.projectTranslationKeys)
      .where(
        eq(
          schema.projectTranslationKeys.repositorySourceFileId,
          seeded.mainVersion.repositorySourceFileId,
        ),
      )
      .limit(1);
    const [branchKey] = await db
      .select({ id: schema.projectTranslationKeys.id })
      .from(schema.projectTranslationKeys)
      .where(eq(schema.projectTranslationKeys.repositorySourceFileId, seeded.branchFile.id))
      .limit(1);

    await db
      .update(schema.projectTranslationKeys)
      .set({ sourceText: "Hello main", importedSourceText: "Hello" })
      .where(eq(schema.projectTranslationKeys.id, mainKey!.id));
    await db
      .update(schema.projectTranslationKeys)
      .set({ sourceText: "Hello branch", importedSourceText: "Hello" })
      .where(eq(schema.projectTranslationKeys.id, branchKey!.id));

    const content = Buffer.from('{"greeting":"Hello"}');
    const onMain = await applyProjectSourceText({
      organizationId: seeded.organization.id,
      projectId: seeded.project.id,
      sourcePath: "locales/en.json",
      content,
    });
    expect(onMain.written).toEqual(["greeting"]);
    expect(onMain.content.toString("utf8")).toBe('{"greeting":"Hello main"}');

    const onBranch = await applyProjectSourceText({
      organizationId: seeded.organization.id,
      projectId: seeded.project.id,
      sourcePath: "locales/en.json",
      content,
      repositorySourceFileId: seeded.branchFile.id,
    });
    expect(onBranch.written).toEqual(["greeting"]);
    expect(onBranch.content.toString("utf8")).toBe('{"greeting":"Hello branch"}');
  });

  it("prefills translate-with-agent from the job's bound branch file, not main", async () => {
    const seeded = await seedBranchedFile();
    const mainJobId = `job_${randomUUID()}`;
    const branchJobId = `job_${randomUUID()}`;
    await db.insert(schema.jobs).values([
      {
        id: mainJobId,
        organizationId: seeded.organization.id,
        projectId: seeded.project.id,
        kind: "translation",
        status: "queued",
        inputPayload: { sourceFileId: seeded.storedFile.id },
      },
      {
        id: branchJobId,
        organizationId: seeded.organization.id,
        projectId: seeded.project.id,
        kind: "translation",
        status: "queued",
        inputPayload: { sourceFileId: seeded.storedFile.id, branch: "feature-checkout" },
      },
    ]);
    await db.insert(schema.translationJobDetails).values([
      {
        jobId: mainJobId,
        type: "file",
        sourceFileVersionId: seeded.mainVersion.id,
      },
      {
        jobId: branchJobId,
        type: "file",
        sourceFileVersionId: seeded.branchVersion.id,
      },
    ]);

    await persistFileJobTranslations({
      organizationId: seeded.organization.id,
      projectId: seeded.project.id,
      jobId: mainJobId,
      sourcePath: "locales/en.json",
      sourceLocale: "en-US",
      targetLocale: "fr-FR",
      sourceEntries: { greeting: "Hello" },
      targetEntries: { greeting: "Bonjour" },
    });
    await persistFileJobTranslations({
      organizationId: seeded.organization.id,
      projectId: seeded.project.id,
      jobId: branchJobId,
      sourcePath: "locales/en.json",
      sourceLocale: "en-US",
      targetLocale: "fr-FR",
      sourceEntries: { greeting: "Hello" },
      targetEntries: { greeting: "Salut" },
    });

    const fromPath = await loadProjectTranslationsAsPrefilledEntries({
      organizationId: seeded.organization.id,
      projectId: seeded.project.id,
      sourcePath: "locales/en.json",
      targetLocale: "fr-FR",
    });
    expect(fromPath.prefilled).toEqual({ greeting: "Bonjour" });

    const fromBranchJob = await loadProjectTranslationsAsPrefilledEntries({
      organizationId: seeded.organization.id,
      projectId: seeded.project.id,
      sourcePath: "locales/en.json",
      targetLocale: "fr-FR",
      jobId: branchJobId,
    });
    expect(fromBranchJob.prefilled).toEqual({ greeting: "Salut" });
  });

  it("imports bilingual translations onto the named branch, not a clone on main", async () => {
    const seeded = await seedBranchedFile();

    await importApprovedProjectTranslationsFromEntries({
      organizationId: seeded.organization.id,
      projectId: seeded.project.id,
      sourcePath: "locales/en.json",
      targetLocale: "fr-FR",
      entries: { greeting: "Bonjour" },
      actorUserId: seeded.project.createdByUserId,
    });
    await importApprovedProjectTranslationsFromEntries({
      organizationId: seeded.organization.id,
      projectId: seeded.project.id,
      sourcePath: "locales/en.json",
      targetLocale: "fr-FR",
      entries: { greeting: "Salut" },
      actorUserId: seeded.project.createdByUserId,
      branchName: "feature-checkout",
    });

    expect(await translationOnFile(seeded.mainVersion.repositorySourceFileId)).toMatchObject({
      text: "Bonjour",
    });
    expect(await translationOnFile(seeded.branchFile.id)).toMatchObject({ text: "Salut" });

    await importApprovedProjectTranslationsFromEntries({
      organizationId: seeded.organization.id,
      projectId: seeded.project.id,
      sourcePath: "locales/en.json",
      targetLocale: "fr-FR",
      entries: { greeting: "Encore" },
      actorUserId: seeded.project.createdByUserId,
      branchName: "feature-checkout",
    });

    expect(await translationOnFile(seeded.mainVersion.repositorySourceFileId)).toMatchObject({
      text: "Bonjour",
    });
    expect(await translationOnFile(seeded.branchFile.id)).toMatchObject({ text: "Encore" });
  });
});
