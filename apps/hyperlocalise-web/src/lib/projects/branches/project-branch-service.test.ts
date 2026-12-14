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

import { and, eq } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it } from "vite-plus/test";

import { createAuthTestFixture } from "@/api/test-auth.fixture";
import { db, schema } from "@/lib/database/client";
import { ensureRepositorySourceFile } from "@/lib/file-storage/records";
import { upsertProjectTranslationKeysFromEntries } from "@/lib/projects/translations/project-translation-service";
import { ensureDefaultWorkspaceTeam } from "@/lib/teams/default-workspace-team";

import { projectBranchService } from "./project-branch-service";

const authFixture = createAuthTestFixture();

beforeAll(async () => {
  await db.$client.query("select 1");
});

afterEach(async () => {
  await authFixture.cleanup();
});

describe("ProjectBranchService", () => {
  async function seedProject() {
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
      })
      .returning();

    await projectBranchService.ensureDefaultBranch({
      organizationId: organization.id,
      projectId: project!.id,
      createdByUserId: user.id,
    });

    const sourceFile = await ensureRepositorySourceFile({
      organizationId: organization.id,
      projectId: project!.id,
      sourcePath: "locales/en.json",
      branchName: "main",
    });
    await upsertProjectTranslationKeysFromEntries({
      organizationId: organization.id,
      projectId: project!.id,
      repositorySourceFileId: sourceFile.id,
      entries: [{ key: "greeting", text: "Hello", context: null }],
    });

    return { organization, user, project: project! };
  }

  it("clones files and keys onto a new branch, then merges added strings", async () => {
    const { organization, user, project } = await seedProject();

    const created = await projectBranchService.create({
      organizationId: organization.id,
      projectId: project.id,
      name: "feature/checkout",
      createdByUserId: user.id,
    });
    expect(created.ok).toBe(true);
    if (!created.ok) {
      return;
    }
    expect(created.value.fileCount).toBe(1);
    expect(created.value.keyCount).toBe(1);

    const featureFile = await ensureRepositorySourceFile({
      organizationId: organization.id,
      projectId: project.id,
      sourcePath: "locales/checkout.json",
      branchName: "feature/checkout",
    });
    await upsertProjectTranslationKeysFromEntries({
      organizationId: organization.id,
      projectId: project.id,
      repositorySourceFileId: featureFile.id,
      entries: [{ key: "pay", text: "Pay now", context: null }],
    });

    const preview = await projectBranchService.previewMerge({
      projectId: project.id,
      sourceName: "feature/checkout",
    });
    expect(preview.ok).toBe(true);
    if (!preview.ok) {
      return;
    }
    expect(preview.value.changes.map((change) => change.kind)).toEqual(["added"]);

    const merged = await projectBranchService.merge({
      projectId: project.id,
      sourceName: "feature/checkout",
      strategy: "use_branch",
    });
    expect(merged.ok).toBe(true);

    const mainFiles = await db
      .select({ sourcePath: schema.repositorySourceFiles.sourcePath })
      .from(schema.repositorySourceFiles)
      .where(
        and(
          eq(schema.repositorySourceFiles.projectId, project.id),
          eq(schema.repositorySourceFiles.branchName, "main"),
        ),
      );
    const mainPaths = mainFiles.map((file) => file.sourcePath);
    expect(mainPaths).toContain("locales/en.json");
    expect(mainPaths).toContain("locales/checkout.json");

    const [pay] = await db
      .select({ normalizedSourceText: schema.projectTranslationKeys.normalizedSourceText })
      .from(schema.projectTranslationKeys)
      .where(
        and(
          eq(schema.projectTranslationKeys.projectId, project.id),
          eq(schema.projectTranslationKeys.branchName, "main"),
          eq(schema.projectTranslationKeys.key, "pay"),
        ),
      );
    expect(pay?.normalizedSourceText).toBe("pay now");
  });

  it("keeps plural flags and outdated translations through branch create and merge", async () => {
    const { organization, user, project } = await seedProject();
    const [greeting] = await db
      .update(schema.projectTranslationKeys)
      .set({ pluralCategory: "few", pluralTargetOnly: true })
      .where(
        and(
          eq(schema.projectTranslationKeys.projectId, project.id),
          eq(schema.projectTranslationKeys.branchName, "main"),
          eq(schema.projectTranslationKeys.key, "greeting"),
        ),
      )
      .returning();
    await db.insert(schema.projectTranslations).values({
      organizationId: organization.id,
      projectId: project.id,
      translationKeyId: greeting!.id,
      targetLocale: "fr-FR",
      text: "Bonjour",
      status: "approved",
      sourceOutdated: true,
    });

    const created = await projectBranchService.create({
      organizationId: organization.id,
      projectId: project.id,
      name: "feature/plurals",
      createdByUserId: user.id,
    });
    expect(created.ok).toBe(true);

    const [branchKey] = await db
      .select()
      .from(schema.projectTranslationKeys)
      .where(
        and(
          eq(schema.projectTranslationKeys.projectId, project.id),
          eq(schema.projectTranslationKeys.branchName, "feature/plurals"),
          eq(schema.projectTranslationKeys.key, "greeting"),
        ),
      );
    expect(branchKey?.pluralCategory).toBe("few");
    expect(branchKey?.pluralTargetOnly).toBe(true);
    const [branchTranslation] = await db
      .select({ sourceOutdated: schema.projectTranslations.sourceOutdated })
      .from(schema.projectTranslations)
      .where(eq(schema.projectTranslations.translationKeyId, branchKey!.id));
    expect(branchTranslation?.sourceOutdated).toBe(true);

    await db.insert(schema.projectTranslationKeys).values({
      organizationId: organization.id,
      projectId: project.id,
      repositorySourceFileId: branchKey!.repositorySourceFileId,
      key: "files.many",
      branchName: "feature/plurals",
      sourceText: "{count} files",
      normalizedSourceText: "{count} files",
      pluralCategory: "many",
      pluralTargetOnly: true,
    });
    const merged = await projectBranchService.merge({
      projectId: project.id,
      sourceName: "feature/plurals",
      strategy: "use_branch",
    });
    expect(merged.ok).toBe(true);

    const [mainKey] = await db
      .select()
      .from(schema.projectTranslationKeys)
      .where(
        and(
          eq(schema.projectTranslationKeys.projectId, project.id),
          eq(schema.projectTranslationKeys.branchName, "main"),
          eq(schema.projectTranslationKeys.key, "files.many"),
        ),
      );
    expect(mainKey?.pluralCategory).toBe("many");
    expect(mainKey?.pluralTargetOnly).toBe(true);
  });

  it("keeps translations outdated when a merge carries a source change or an outdated translation", async () => {
    const { organization, user, project } = await seedProject();
    const keyOn = async (branchName: string, key: string) => {
      const [row] = await db
        .select()
        .from(schema.projectTranslationKeys)
        .where(
          and(
            eq(schema.projectTranslationKeys.projectId, project.id),
            eq(schema.projectTranslationKeys.branchName, branchName),
            eq(schema.projectTranslationKeys.key, key),
          ),
        );
      return row!;
    };
    const outdatedOn = async (keyId: string) => {
      const [row] = await db
        .select({ sourceOutdated: schema.projectTranslations.sourceOutdated })
        .from(schema.projectTranslations)
        .where(eq(schema.projectTranslations.translationKeyId, keyId));
      return row?.sourceOutdated;
    };
    const mainGreeting = await keyOn("main", "greeting");
    await upsertProjectTranslationKeysFromEntries({
      organizationId: organization.id,
      projectId: project.id,
      repositorySourceFileId: mainGreeting.repositorySourceFileId!,
      entries: [
        { key: "greeting", text: "Hello", context: null },
        { key: "farewell", text: "Bye", context: null },
      ],
    });
    const mainFarewell = await keyOn("main", "farewell");
    await db.insert(schema.projectTranslations).values([
      {
        organizationId: organization.id,
        projectId: project.id,
        translationKeyId: mainGreeting.id,
        targetLocale: "fr-FR",
        text: "Bonjour",
        status: "approved",
      },
      {
        organizationId: organization.id,
        projectId: project.id,
        translationKeyId: mainFarewell.id,
        targetLocale: "fr-FR",
        text: "Salut",
        status: "approved",
      },
    ]);

    const created = await projectBranchService.create({
      organizationId: organization.id,
      projectId: project.id,
      name: "feature/copy",
      createdByUserId: user.id,
    });
    expect(created.ok).toBe(true);

    // The branch rewrites the greeting's source; its translation is left as it was.
    const branchGreeting = await keyOn("feature/copy", "greeting");
    await db
      .update(schema.projectTranslationKeys)
      .set({ sourceText: "Hello there", normalizedSourceText: "hello there" })
      .where(eq(schema.projectTranslationKeys.id, branchGreeting.id));
    // The farewell's translation changes on the branch and is still outdated there; main's is
    // outdated too.
    const branchFarewell = await keyOn("feature/copy", "farewell");
    await db
      .update(schema.projectTranslations)
      .set({ text: "Au revoir", sourceOutdated: true })
      .where(eq(schema.projectTranslations.translationKeyId, branchFarewell.id));
    await db
      .update(schema.projectTranslations)
      .set({ sourceOutdated: true })
      .where(eq(schema.projectTranslations.translationKeyId, mainFarewell.id));

    const merged = await projectBranchService.merge({
      projectId: project.id,
      sourceName: "feature/copy",
      strategy: "use_branch",
    });
    expect(merged.ok).toBe(true);

    expect((await keyOn("main", "greeting")).sourceText).toBe("Hello there");
    expect(await outdatedOn(mainGreeting.id)).toBe(true);
    const [farewell] = await db
      .select()
      .from(schema.projectTranslations)
      .where(eq(schema.projectTranslations.translationKeyId, mainFarewell.id));
    expect(farewell?.text).toBe("Au revoir");
    expect(farewell?.sourceOutdated).toBe(true);
  });

  it("moves a merged branch's jobs to the branch it merged into", async () => {
    const { organization, user, project } = await seedProject();
    const created = await projectBranchService.create({
      organizationId: organization.id,
      projectId: project.id,
      name: "feature",
      createdByUserId: user.id,
    });
    expect(created.ok).toBe(true);

    const featureFile = await ensureRepositorySourceFile({
      organizationId: organization.id,
      projectId: project.id,
      sourcePath: "locales/checkout.json",
      branchName: "feature",
    });
    const storedFileId = `file_${randomUUID()}`;
    await db.insert(schema.storedFiles).values({
      id: storedFileId,
      organizationId: organization.id,
      projectId: project.id,
      role: "source",
      sourceKind: "repository_file",
      storageProvider: "test",
      storageKey: storedFileId,
      storageUrl: storedFileId,
      filename: "checkout.json",
      contentType: "application/json",
      byteSize: 2,
      sha256: "x",
    });
    const [featureVersion] = await db
      .insert(schema.repositorySourceFileVersions)
      .values({
        repositorySourceFileId: featureFile.id,
        organizationId: organization.id,
        projectId: project.id,
        sourcePath: "locales/checkout.json",
        storedFileId,
        sourceHash: "x",
      })
      .returning();
    await upsertProjectTranslationKeysFromEntries({
      organizationId: organization.id,
      projectId: project.id,
      repositorySourceFileId: featureFile.id,
      entries: [{ key: "pay", text: "Pay now", context: null }],
    });
    const [featureKey] = await db
      .select({ id: schema.projectTranslationKeys.id })
      .from(schema.projectTranslationKeys)
      .where(
        and(
          eq(schema.projectTranslationKeys.projectId, project.id),
          eq(schema.projectTranslationKeys.branchName, "feature"),
          eq(schema.projectTranslationKeys.key, "pay"),
        ),
      );

    const fileJobId = `job_${randomUUID()}`;
    const keyJobId = `job_${randomUUID()}`;
    await db.insert(schema.jobs).values(
      [fileJobId, keyJobId].map((id) => ({
        id,
        organizationId: organization.id,
        projectId: project.id,
        kind: "proofread" as const,
        status: "waiting_for_review" as const,
        inputPayload: { sourceFileId: storedFileId, branch: "feature", targetLocales: ["fr-FR"] },
      })),
    );
    await db.insert(schema.translationJobDetails).values([
      { jobId: fileJobId, type: "file", sourceFileVersionId: featureVersion!.id },
      { jobId: keyJobId, type: "keys", sourceFileVersionId: null },
    ]);
    await db
      .insert(schema.translationJobKeys)
      .values({ jobId: keyJobId, translationKeyId: featureKey!.id });

    const merged = await projectBranchService.merge({
      projectId: project.id,
      sourceName: "feature",
      strategy: "use_branch",
    });
    expect(merged.ok).toBe(true);

    const [fileJob] = await db
      .select({
        sourcePath: schema.repositorySourceFiles.sourcePath,
        branchName: schema.repositorySourceFiles.branchName,
      })
      .from(schema.translationJobDetails)
      .innerJoin(
        schema.repositorySourceFileVersions,
        eq(
          schema.repositorySourceFileVersions.id,
          schema.translationJobDetails.sourceFileVersionId,
        ),
      )
      .innerJoin(
        schema.repositorySourceFiles,
        eq(
          schema.repositorySourceFiles.id,
          schema.repositorySourceFileVersions.repositorySourceFileId,
        ),
      )
      .where(eq(schema.translationJobDetails.jobId, fileJobId));
    expect(fileJob).toEqual({ sourcePath: "locales/checkout.json", branchName: "main" });

    const keyJobKeys = await db
      .select({
        key: schema.projectTranslationKeys.key,
        branchName: schema.projectTranslationKeys.branchName,
      })
      .from(schema.translationJobKeys)
      .innerJoin(
        schema.projectTranslationKeys,
        eq(schema.projectTranslationKeys.id, schema.translationJobKeys.translationKeyId),
      )
      .where(eq(schema.translationJobKeys.jobId, keyJobId));
    expect(keyJobKeys).toEqual([{ key: "pay", branchName: "main" }]);

    const jobs = await db
      .select({ inputPayload: schema.jobs.inputPayload })
      .from(schema.jobs)
      .where(eq(schema.jobs.projectId, project.id));
    expect(jobs.map((job) => (job.inputPayload as { branch?: string }).branch)).toEqual([
      "main",
      "main",
    ]);
  });

  it("blocks writes to a protected branch", async () => {
    const { project } = await seedProject();
    const protectedResult = await projectBranchService.update({
      projectId: project.id,
      name: "main",
      isProtected: true,
    });
    expect(protectedResult.ok).toBe(true);

    const writable = await projectBranchService.assertWritable({
      projectId: project.id,
      branchName: "main",
    });
    expect(writable.ok).toBe(false);
    if (!writable.ok) {
      expect(writable.error).toBe("protected_branch");
    }
  });

  it("syncs added parent keys and keeps conflicted child source when using the base", async () => {
    const { organization, user, project } = await seedProject();
    const created = await projectBranchService.create({
      organizationId: organization.id,
      projectId: project.id,
      name: "feature/checkout",
      createdByUserId: user.id,
    });
    expect(created.ok).toBe(true);

    await db
      .update(schema.projectTranslationKeys)
      .set({ sourceText: "Hello there", normalizedSourceText: "hello there" })
      .where(
        and(
          eq(schema.projectTranslationKeys.projectId, project.id),
          eq(schema.projectTranslationKeys.branchName, "main"),
          eq(schema.projectTranslationKeys.key, "greeting"),
        ),
      );
    await upsertProjectTranslationKeysFromEntries({
      organizationId: organization.id,
      projectId: project.id,
      repositorySourceFileId: (
        await db
          .select({ id: schema.repositorySourceFiles.id })
          .from(schema.repositorySourceFiles)
          .where(
            and(
              eq(schema.repositorySourceFiles.projectId, project.id),
              eq(schema.repositorySourceFiles.branchName, "main"),
            ),
          )
      )[0]!.id,
      entries: [{ key: "farewell", text: "Goodbye", context: null }],
    });
    const featureGreeting = and(
      eq(schema.projectTranslationKeys.projectId, project.id),
      eq(schema.projectTranslationKeys.branchName, "feature/checkout"),
      eq(schema.projectTranslationKeys.key, "greeting"),
    );
    // The branch changed it too, so the sync has a conflict to keep.
    await db
      .update(schema.projectTranslationKeys)
      .set({ sourceText: "Hi", normalizedSourceText: "hi" })
      .where(featureGreeting);

    const kept = await projectBranchService.sync({
      projectId: project.id,
      name: "feature/checkout",
      strategy: "use_base",
    });
    expect(kept.ok).toBe(true);
    if (!kept.ok) {
      return;
    }
    expect(kept.value.lastSyncedAt).toEqual(expect.any(String));

    const featureKeys = await db
      .select({
        key: schema.projectTranslationKeys.key,
        sourceText: schema.projectTranslationKeys.sourceText,
      })
      .from(schema.projectTranslationKeys)
      .where(
        and(
          eq(schema.projectTranslationKeys.projectId, project.id),
          eq(schema.projectTranslationKeys.branchName, "feature/checkout"),
        ),
      );
    const byKey = new Map(featureKeys.map((row) => [row.key, row.sourceText]));
    expect(byKey.get("greeting")).toBe("Hi");
    expect(byKey.get("farewell")).toBe("Goodbye");

    // The sync made the parent's text the base, so the branch's edit now reads as its own change.
    const [rebased] = await db
      .select({ base: schema.projectTranslationKeys.branchBaseSourceText })
      .from(schema.projectTranslationKeys)
      .where(featureGreeting);
    expect(rebased?.base).toBe("Hello there");
    // Put the base back to the branch point to raise the conflict again for use_branch.
    await db
      .update(schema.projectTranslationKeys)
      .set({ branchBaseSourceText: "Hello" })
      .where(featureGreeting);

    const resolved = await projectBranchService.sync({
      projectId: project.id,
      name: "feature/checkout",
      strategy: "use_branch",
    });
    expect(resolved.ok).toBe(true);

    const [greeting] = await db
      .select({ sourceText: schema.projectTranslationKeys.sourceText })
      .from(schema.projectTranslationKeys)
      .where(
        and(
          eq(schema.projectTranslationKeys.projectId, project.id),
          eq(schema.projectTranslationKeys.branchName, "feature/checkout"),
          eq(schema.projectTranslationKeys.key, "greeting"),
        ),
      );
    expect(greeting?.sourceText).toBe("Hello there");
  });

  async function seedScreenshot(input: {
    organizationId: string;
    projectId: string;
    name: string;
    branchName?: string;
  }) {
    const id = randomUUID();
    const storedFileId = `file_${randomUUID()}`;
    const objectKey = `visual-context/${id}/shot.png`;
    await db.insert(schema.storedFiles).values({
      id: storedFileId,
      organizationId: input.organizationId,
      projectId: input.projectId,
      role: "reference",
      sourceKind: "editor_upload",
      storageProvider: "local",
      storageKey: objectKey,
      storageUrl: objectKey,
      filename: "shot.png",
      contentType: "image/png",
      byteSize: 10,
      sha256: "sha",
    });
    const branch = input.branchName
      ? await projectBranchService.getByName(input.projectId, input.branchName)
      : null;
    await db.insert(schema.projectVisualContextScreenshots).values({
      id,
      organizationId: input.organizationId,
      projectId: input.projectId,
      storedFileId,
      name: input.name,
      filename: "shot.png",
      contentType: "image/png",
      objectLocation: "local",
      objectKey,
      status: "ready",
      branchId: branch?.ok ? branch.value.id : null,
    });
    return { id, storedFileId, objectKey };
  }

  async function keyId(projectId: string, branchName: string, key: string) {
    const [row] = await db
      .select({ id: schema.projectTranslationKeys.id })
      .from(schema.projectTranslationKeys)
      .where(
        and(
          eq(schema.projectTranslationKeys.projectId, projectId),
          eq(schema.projectTranslationKeys.branchName, branchName),
          eq(schema.projectTranslationKeys.key, key),
        ),
      );
    return row!.id;
  }

  async function bind(input: {
    organizationId: string;
    projectId: string;
    screenshotId: string;
    translationKeyId: string;
    markerLeft: number;
  }) {
    await db.insert(schema.projectVisualContextBindings).values({
      ...input,
      markerTop: 1,
      markerWidth: 5,
      markerHeight: 5,
      source: "manual",
    });
  }

  async function bindingsOf(screenshotId: string) {
    const rows = await db
      .select({
        branchName: schema.projectTranslationKeys.branchName,
        key: schema.projectTranslationKeys.key,
        markerLeft: schema.projectVisualContextBindings.markerLeft,
        missingFromImage: schema.projectVisualContextBindings.missingFromImage,
      })
      .from(schema.projectVisualContextBindings)
      .innerJoin(
        schema.projectTranslationKeys,
        eq(schema.projectTranslationKeys.id, schema.projectVisualContextBindings.translationKeyId),
      )
      .where(eq(schema.projectVisualContextBindings.screenshotId, screenshotId));
    return rows.sort((a, b) => a.key.localeCompare(b.key));
  }

  it("moves a merged branch's screenshots to main and replaces one with the same name", async () => {
    const { organization, user, project } = await seedProject();
    const base = { organizationId: organization.id, projectId: project.id };
    const home = await seedScreenshot({ ...base, name: "Home" });
    await bind({
      ...base,
      screenshotId: home.id,
      translationKeyId: await keyId(project.id, "main", "greeting"),
      markerLeft: 10,
    });
    const created = await projectBranchService.create({
      ...base,
      name: "feature/home",
      createdByUserId: user.id,
    });
    expect(created.ok).toBe(true);
    const branchHome = await seedScreenshot({ ...base, name: "Home", branchName: "feature/home" });
    await bind({
      ...base,
      screenshotId: branchHome.id,
      translationKeyId: await keyId(project.id, "feature/home", "greeting"),
      markerLeft: 40,
    });
    const settings = await seedScreenshot({
      ...base,
      name: "Settings",
      branchName: "feature/home",
    });
    await bind({
      ...base,
      screenshotId: settings.id,
      translationKeyId: await keyId(project.id, "feature/home", "greeting"),
      markerLeft: 30,
    });

    const merged = await projectBranchService.merge({
      projectId: project.id,
      sourceName: "feature/home",
      strategy: "use_branch",
    });
    expect(merged.ok).toBe(true);

    const shots = await db
      .select({
        id: schema.projectVisualContextScreenshots.id,
        branchId: schema.projectVisualContextScreenshots.branchId,
        objectKey: schema.projectVisualContextScreenshots.objectKey,
        storedFileId: schema.projectVisualContextScreenshots.storedFileId,
      })
      .from(schema.projectVisualContextScreenshots)
      .where(eq(schema.projectVisualContextScreenshots.projectId, project.id));
    expect(shots.map((shot) => shot.id).sort()).toEqual([home.id, settings.id].sort());
    expect(shots.every((shot) => shot.branchId === null)).toBe(true);
    const replaced = shots.find((shot) => shot.id === home.id);
    expect(replaced?.objectKey).toBe(branchHome.objectKey);
    expect(replaced?.storedFileId).toBe(branchHome.storedFileId);
    const [oldFile] = await db
      .select({ id: schema.storedFiles.id })
      .from(schema.storedFiles)
      .where(eq(schema.storedFiles.id, home.storedFileId));
    expect(oldFile).toBeUndefined();
    expect(await bindingsOf(home.id)).toEqual([
      { branchName: "main", key: "greeting", markerLeft: 40, missingFromImage: false },
    ]);
    expect(await bindingsOf(settings.id)).toEqual([
      { branchName: "main", key: "greeting", markerLeft: 30, missingFromImage: false },
    ]);
  });

  it("deletes a branch's own screenshots with the branch", async () => {
    const { organization, user, project } = await seedProject();
    const base = { organizationId: organization.id, projectId: project.id };
    const mainShot = await seedScreenshot({ ...base, name: "Home" });
    const created = await projectBranchService.create({
      ...base,
      name: "scratch",
      createdByUserId: user.id,
    });
    expect(created.ok).toBe(true);
    const branchShot = await seedScreenshot({ ...base, name: "Home", branchName: "scratch" });

    const removed = await projectBranchService.remove({ projectId: project.id, name: "scratch" });
    expect(removed.ok).toBe(true);

    const shots = await db
      .select({ id: schema.projectVisualContextScreenshots.id })
      .from(schema.projectVisualContextScreenshots)
      .where(eq(schema.projectVisualContextScreenshots.projectId, project.id));
    expect(shots.map((shot) => shot.id)).toEqual([mainShot.id]);
    const files = await db
      .select({ id: schema.storedFiles.id })
      .from(schema.storedFiles)
      .where(eq(schema.storedFiles.id, branchShot.storedFileId));
    expect(files).toEqual([]);
  });

  it("merges only the branch's changes, keeping newer translations and approvals on main", async () => {
    const { organization, user, project } = await seedProject();
    const created = await projectBranchService.create({
      organizationId: organization.id,
      projectId: project.id,
      name: "feature/copy",
      createdByUserId: user.id,
    });
    expect(created.ok).toBe(true);

    const keys = await db
      .select({
        id: schema.projectTranslationKeys.id,
        key: schema.projectTranslationKeys.key,
        branchName: schema.projectTranslationKeys.branchName,
      })
      .from(schema.projectTranslationKeys)
      .where(eq(schema.projectTranslationKeys.projectId, project.id));
    const keyOn = (branchName: string) =>
      keys.find((row) => row.key === "greeting" && row.branchName === branchName)!.id;
    const write = (keyId: string, text: string, status: "draft" | "approved") =>
      db
        .insert(schema.projectTranslations)
        .values({
          organizationId: organization.id,
          projectId: project.id,
          translationKeyId: keyId,
          targetLocale: "fr",
          text,
          status,
        })
        .onConflictDoUpdate({
          target: [
            schema.projectTranslations.translationKeyId,
            schema.projectTranslations.targetLocale,
          ],
          set: { text, status },
        });
    // Main approves its French after the branch point; the branch adds German.
    await write(keyOn("main"), "Bonjour", "approved");
    await db.insert(schema.projectTranslations).values({
      organizationId: organization.id,
      projectId: project.id,
      translationKeyId: keyOn("feature/copy"),
      targetLocale: "de",
      text: "Hallo",
      status: "draft",
    });

    const merged = await projectBranchService.merge({
      projectId: project.id,
      sourceName: "feature/copy",
      strategy: "use_base",
      actorUserId: user.id,
    });
    expect(merged.ok).toBe(true);

    const mainTranslations = await db
      .select()
      .from(schema.projectTranslations)
      .where(eq(schema.projectTranslations.translationKeyId, keyOn("main")));
    expect(mainTranslations.find((row) => row.targetLocale === "fr")).toMatchObject({
      text: "Bonjour",
      status: "approved",
    });
    const german = mainTranslations.find((row) => row.targetLocale === "de");
    expect(german).toMatchObject({ text: "Hallo", status: "draft" });
    const revisions = await db
      .select()
      .from(schema.projectTranslationRevisions)
      .where(eq(schema.projectTranslationRevisions.translationId, german!.id));
    expect(revisions).toEqual([
      expect.objectContaining({ text: "Hallo", actorKind: "user", actorUserId: user.id }),
    ]);
  });
});
