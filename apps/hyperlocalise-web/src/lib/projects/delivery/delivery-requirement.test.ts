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

import { eq } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it } from "vite-plus/test";

import { createProjectTestFixture } from "@/api/routes/project/project.fixture";
import type { ApiAuthContext } from "@/api/auth/workos";
import { db, schema } from "@/lib/database/client";
import { getFigmaLocalizationStatus } from "@/lib/figma/localize-file";
import { buildOtaReleaseSnapshot } from "@/lib/ota/snapshot";
import { createWorkflowTaskJob } from "@/lib/projects/jobs/create-workflow-task-job";
import { markTaskDone } from "@/lib/projects/jobs/mark-task-done";
import { openWaitingTasks } from "@/lib/projects/jobs/waiting-task";
import { isErr } from "@/lib/primitives/result/results";
import { loadProjectFileVariant } from "@/lib/projects/files/file-variant-download";
import { updateJobs } from "@/lib/job-change-events/job-writes";
import { loadProjectTranslationsAsPrefilledEntries } from "@/lib/projects/translations/project-translation-service";

import {
  findDeliverableFileVariantIds,
  findDeliverableTranslationIds,
  loadProjectDeliveryRequirement,
  type DeliveryRequirement,
} from "./delivery-requirement";

const fixture = createProjectTestFixture();
const FRENCH = "fr-FR";
const START = Date.UTC(2026, 0, 1);
/** Minutes after the test's start, so each test reads as a timeline. */
const at = (minute: number) => new Date(START + minute * 60_000);

const userIds: string[] = [];

beforeAll(async () => {
  await db.$client.query("select 1");
});

afterEach(async () => {
  await fixture.cleanup();
  for (const id of userIds.splice(0)) {
    await db.delete(schema.users).where(eq(schema.users.id, id));
  }
});

async function addPerson() {
  const id = randomUUID();
  await db
    .insert(schema.users)
    .values({ id, workosUserId: `user_${id}`, email: `${id}@example.com` });
  userIds.push(id);
  return id;
}

type ReviewTask = {
  owner: string | null;
  finishedAt: Date;
  status?: "succeeded" | "running" | "cancelled";
  /** `ai_translation` is a job AI did, with a person as its owner. */
  step?: "edit" | "translate" | "ai_translation";
  afterJobId?: string;
  locales?: string[];
  assigneeType?: "user" | "agent";
  /** The strings of a task on part of a file; the whole file when left out. */
  keyIds?: string[];
};

/** A project with one French translation, approved at minute 10. */
async function setUp(requirement: DeliveryRequirement = "two_reviews") {
  const { organization, project } = await fixture.createStoredProjectFixture();
  const scope = { organizationId: organization.id, projectId: project.id };
  await db
    .update(schema.projects)
    .set({ deliveryRequirement: requirement, sourceLocale: "en-US", targetLocales: [FRENCH] })
    .where(eq(schema.projects.id, project.id));
  const sourcePath = "locales/en.json";

  const addFile = async (path: string) => {
    const [file] = await db
      .insert(schema.repositorySourceFiles)
      .values({ ...scope, sourcePath: path, branchName: "main" })
      .returning({ id: schema.repositorySourceFiles.id });
    return file!.id;
  };
  const addVersion = async (fileId: string, path: string, createdAt: Date) => {
    const storedFileId = `file_${randomUUID()}`;
    await db.insert(schema.storedFiles).values({
      ...scope,
      id: storedFileId,
      role: "source",
      sourceKind: "repository_file",
      storageProvider: "test",
      storageKey: storedFileId,
      storageUrl: "https://files.test/source",
      filename: path,
      contentType: "application/json",
      byteSize: 2,
      sha256: storedFileId,
    });
    const [version] = await db
      .insert(schema.repositorySourceFileVersions)
      .values({
        ...scope,
        repositorySourceFileId: fileId,
        storedFileId,
        sourcePath: path,
        sourceHash: storedFileId,
        createdAt,
      })
      .returning({ id: schema.repositorySourceFileVersions.id });
    return { versionId: version!.id, storedFileId };
  };
  const fileId = await addFile(sourcePath);
  const { versionId, storedFileId } = await addVersion(fileId, sourcePath, at(0));

  const addString = async (key: string, approvedAt: Date) => {
    const [row] = await db
      .insert(schema.projectTranslationKeys)
      .values({
        ...scope,
        repositorySourceFileId: fileId,
        key,
        sourceText: `Source of ${key}`,
        normalizedSourceText: `source of ${key}`,
        createdAt: at(0),
      })
      .returning({ id: schema.projectTranslationKeys.id });
    const [translation] = await db
      .insert(schema.projectTranslations)
      .values({
        ...scope,
        translationKeyId: row!.id,
        targetLocale: FRENCH,
        text: `Texte de ${key}`,
        status: "approved",
        createdAt: at(1),
        reviewedAt: approvedAt,
      })
      .returning({ id: schema.projectTranslations.id });
    return { keyId: row!.id, id: translation!.id };
  };
  const string = await addString("greeting", at(10));

  const addReview = async (task: ReviewTask, version: string = versionId) => {
    const id = `job_${randomUUID()}`;
    await db.insert(schema.jobs).values({
      ...scope,
      id,
      kind:
        task.step === "translate" || task.step === "ai_translation" ? "translation" : "proofread",
      afterJobId: task.afterJobId,
      status: task.status ?? "succeeded",
      ownerUserId: task.owner,
      assigneeType: task.assigneeType ?? (task.owner ? "user" : null),
      completedAt: task.finishedAt,
      inputPayload: {
        targetLocales: task.locales ?? [FRENCH],
        ...(task.step && task.step !== "ai_translation"
          ? { metadata: { workflowTaskStep: task.step } }
          : {}),
      },
    });
    await db.insert(schema.translationJobDetails).values({
      jobId: id,
      type: task.keyIds ? "keys" : "file",
      sourceFileVersionId: version,
    });
    if (task.keyIds) {
      await db
        .insert(schema.translationJobKeys)
        .values(task.keyIds.map((translationKeyId) => ({ jobId: id, translationKeyId })));
    }
    return id;
  };

  const deliverable = async (ids = [string.id]) => {
    const found = await findDeliverableTranslationIds({
      ...scope,
      requirement: await loadProjectDeliveryRequirement(scope),
      translations: await db
        .select({ id: schema.projectTranslations.id, status: schema.projectTranslations.status })
        .from(schema.projectTranslations)
        .where(eq(schema.projectTranslations.projectId, project.id)),
    });
    return ids.map((id) => found.has(id));
  };
  const setTranslation = (values: Partial<typeof schema.projectTranslations.$inferInsert>) =>
    db
      .update(schema.projectTranslations)
      .set(values)
      .where(eq(schema.projectTranslations.id, string.id));

  return {
    scope,
    sourcePath,
    fileId,
    versionId,
    storedFileId,
    string,
    addFile,
    addVersion,
    addString,
    addReview,
    deliverable,
    setTranslation,
  };
}

describe("findDeliverableTranslationIds", () => {
  it("lets everything out of a project that asks for nothing, and only approved text otherwise", async () => {
    const open = await setUp("any");
    await open.setTranslation({ status: "needs_review", reviewedAt: null });
    expect(await open.deliverable()).toEqual([true]);

    const approved = await setUp("approved");
    expect(await approved.deliverable()).toEqual([true]);
    await approved.setTranslation({ status: "needs_review", reviewedAt: null });
    expect(await approved.deliverable()).toEqual([false]);
  });

  it("waits for two people's reviews, and the first review alone is enough for one", async () => {
    const project = await setUp("two_reviews");
    expect(await project.deliverable()).toEqual([false]);

    await project.addReview({ owner: await addPerson(), finishedAt: at(20) });
    expect(await project.deliverable()).toEqual([false]);
    await db
      .update(schema.projects)
      .set({ deliveryRequirement: "one_review" })
      .where(eq(schema.projects.id, project.scope.projectId));
    expect(await project.deliverable()).toEqual([true]);

    await db
      .update(schema.projects)
      .set({ deliveryRequirement: "two_reviews" })
      .where(eq(schema.projects.id, project.scope.projectId));
    await project.addReview({ owner: await addPerson(), finishedAt: at(30) });
    expect(await project.deliverable()).toEqual([true]);
  });

  // The chains of the workflow and job templates "Two-step review" and "TEP".
  it.each([
    { template: "Two-step review", steps: ["proofread", "proofread"], delivers: true },
    { template: "TEP", steps: ["translate", "edit", "proofread"], delivers: true },
    { template: "Edit and proofread", steps: ["edit", "proofread"], delivers: false },
  ] as const)("after everyone in a $template chain is done: $delivers", async (chain) => {
    const project = await setUp("two_reviews");
    const jobIds: string[] = [];
    for (const step of chain.steps) {
      const created = await createWorkflowTaskJob({
        ...project.scope,
        sourceFileId: project.storedFileId,
        sourceLocale: "en-US",
        targetLocales: [FRENCH],
        step,
        afterJobId: jobIds.at(-1),
        differentReviewer: jobIds.length > 0 ? "all_earlier" : undefined,
      });
      if (isErr(created)) throw new Error(created.error.message);
      jobIds.push(created.value.jobId);
    }
    for (const jobId of jobIds) {
      expect(await project.deliverable()).toEqual([false]);
      await openWaitingTasks(db, { organizationId: project.scope.organizationId });
      const person = await addPerson();
      await updateJobs(db, {
        set: { ownerUserId: person, assigneeType: "user" },
        where: eq(schema.jobs.id, jobId),
      });
      const done = await markTaskDone({
        organizationId: project.scope.organizationId,
        jobId,
        actorUserId: person,
        actorMayFinishAnyTask: false,
        accessWhere: undefined,
        activityActor: { actorCredentialId: null, actorKind: "user", actorUserId: person },
      });
      expect(done).toMatchObject({ ok: true });
    }
    expect(await project.deliverable()).toEqual([chain.delivers]);
  });

  it("counts a post-edit only when it checks another person's finished translation", async () => {
    const translator = await addPerson();
    const editor = await addPerson();
    const afterEditOf = async (
      translation: Partial<ReviewTask>,
      between: Array<Partial<ReviewTask>> = [],
    ) => {
      const project = await setUp("one_review");
      let afterJobId = await project.addReview({
        owner: translator,
        finishedAt: at(5),
        step: "translate",
        ...translation,
      });
      for (const task of between) {
        afterJobId = await project.addReview({
          owner: null,
          finishedAt: at(6),
          afterJobId,
          ...task,
        });
      }
      await project.addReview({ owner: editor, finishedAt: at(20), step: "edit", afterJobId });
      return (await project.deliverable())[0];
    };
    expect(await afterEditOf({})).toBe(true);
    expect(await afterEditOf({}, [{ step: "edit" }, { step: "edit" }])).toBe(true);
    expect(await afterEditOf({ owner: editor })).toBe(false);
    expect(await afterEditOf({ owner: null })).toBe(false);
    expect(await afterEditOf({ status: "cancelled" })).toBe(false);
    expect(await afterEditOf({ assigneeType: "agent" })).toBe(false);
    expect(await afterEditOf({ step: "ai_translation" })).toBe(false);
  });

  it("does not count one person twice", async () => {
    const project = await setUp();
    const owner = await addPerson();
    await project.addReview({ owner, finishedAt: at(20) });
    await project.addReview({ owner, finishedAt: at(30) });
    expect(await project.deliverable()).toEqual([false]);
  });

  it("holds reviewed text back while it is not approved", async () => {
    const project = await setUp();
    await project.addReview({ owner: await addPerson(), finishedAt: at(20) });
    await project.addReview({ owner: await addPerson(), finishedAt: at(30) });
    await project.setTranslation({ status: "rejected" });
    expect(await project.deliverable()).toEqual([false]);
  });

  it("counts only finished review tasks that people did, in the translation's language", async () => {
    const project = await setUp("one_review");
    const owner = await addPerson();
    await project.addReview({ owner, finishedAt: at(20), status: "running" });
    await project.addReview({ owner, finishedAt: at(20), status: "cancelled" });
    await project.addReview({ owner, finishedAt: at(20), step: "edit" });
    await project.addReview({ owner, finishedAt: at(20), locales: ["de-DE"] });
    await project.addReview({ owner, finishedAt: at(20), assigneeType: "agent" });
    await project.addReview({ owner: null, finishedAt: at(20) });
    expect(await project.deliverable()).toEqual([false]);

    await project.addReview({ owner, finishedAt: at(20), locales: ["FR_fr"] });
    expect(await project.deliverable()).toEqual([true]);
  });

  it("stops counting a review that is reopened or deleted", async () => {
    const project = await setUp("one_review");
    const taskId = await project.addReview({ owner: await addPerson(), finishedAt: at(20) });
    expect(await project.deliverable()).toEqual([true]);
    await db.delete(schema.jobs).where(eq(schema.jobs.id, taskId));
    expect(await project.deliverable()).toEqual([false]);
  });

  it("covers only the strings a task on part of a file was given", async () => {
    const project = await setUp("one_review");
    const other = await project.addString("farewell", at(10));
    await project.addReview({
      owner: await addPerson(),
      finishedAt: at(20),
      keyIds: [project.string.keyId],
    });
    expect(await project.deliverable([project.string.id, other.id])).toEqual([true, false]);
  });

  it("waits for one more review after a later change was approved", async () => {
    const project = await setUp();
    const first = await addPerson();
    await project.addReview({ owner: first, finishedAt: at(20) });
    await project.addReview({ owner: await addPerson(), finishedAt: at(30) });
    await project.setTranslation({ text: "Salut", reviewedAt: at(40) });
    expect(await project.deliverable()).toEqual([false]);

    await project.addReview({ owner: first, finishedAt: at(50) });
    expect(await project.deliverable()).toEqual([true]);
  });

  it("does not count reviews finished before the string was translated", async () => {
    const project = await setUp();
    await project.addReview({ owner: await addPerson(), finishedAt: at(20) });
    await project.addReview({ owner: await addPerson(), finishedAt: at(30) });
    const added = await project.addString("new", at(45));
    await db
      .update(schema.projectTranslations)
      .set({ createdAt: at(40) })
      .where(eq(schema.projectTranslations.id, added.id));
    await project.addReview({ owner: await addPerson(), finishedAt: at(50) });
    expect(await project.deliverable([project.string.id, added.id])).toEqual([true, false]);

    await project.addReview({ owner: await addPerson(), finishedAt: at(60) });
    expect(await project.deliverable([project.string.id, added.id])).toEqual([true, true]);
  });

  it("starts the reviews over once the translation is approved for a changed source", async () => {
    const project = await setUp();
    const [first, second] = [await addPerson(), await addPerson()];
    await project.addReview({ owner: first, finishedAt: at(20) });
    await project.addReview({ owner: second, finishedAt: at(30) });

    // The database notes when the source changed. A translation that stays approved is delivered
    // as before, as the project chose.
    await db
      .update(schema.projectTranslationKeys)
      .set({ sourceText: "Hello there" })
      .where(eq(schema.projectTranslationKeys.id, project.string.keyId));
    expect(await project.deliverable()).toEqual([true]);

    const [key] = await db
      .select({ changedAt: schema.projectTranslationKeys.sourceTextChangedAt })
      .from(schema.projectTranslationKeys)
      .where(eq(schema.projectTranslationKeys.id, project.string.keyId));
    const later = (minutes: number) => new Date(key!.changedAt!.getTime() + minutes * 60_000);
    await project.setTranslation({ reviewedAt: later(1) });
    await project.addReview({ owner: first, finishedAt: later(2) });
    expect(await project.deliverable()).toEqual([false]);
    await project.addReview({ owner: second, finishedAt: later(3) });
    expect(await project.deliverable()).toEqual([true]);
  });

  it("notes a source change only when the text differs", async () => {
    const project = await setUp();
    const changedAt = async () =>
      (
        await db
          .select({ changedAt: schema.projectTranslationKeys.sourceTextChangedAt })
          .from(schema.projectTranslationKeys)
          .where(eq(schema.projectTranslationKeys.id, project.string.keyId))
      )[0]!.changedAt;
    await db
      .update(schema.projectTranslationKeys)
      .set({ sourceText: "Source of greeting", context: "On the home page" })
      .where(eq(schema.projectTranslationKeys.id, project.string.keyId));
    expect(await changedAt()).toBeNull();
  });
});

describe("the ways out", () => {
  it("writes files with only what the project delivers, and leaves other readers alone", async () => {
    const project = await setUp("one_review");
    const load = (approvedTranslationsOnly: boolean) =>
      loadProjectTranslationsAsPrefilledEntries({
        ...project.scope,
        sourcePath: project.sourcePath,
        targetLocale: FRENCH,
        approvedTranslationsOnly,
        readyTranslationsOnly: true,
      });
    expect((await load(true)).prefilled).toEqual({});
    expect((await load(false)).prefilled).toEqual({ greeting: "Texte de greeting" });

    await project.addReview({ owner: await addPerson(), finishedAt: at(20) });
    expect((await load(true)).prefilled).toEqual({ greeting: "Texte de greeting" });
  });

  it("gives the Figma plugin saved text once it is reviewed, never the job's own file", async () => {
    const project = await setUp("one_review");
    const key = "figma.k.title";
    await project.addString(key, at(10));
    const jobId = `job_${randomUUID()}`;
    await db.insert(schema.jobs).values({
      ...project.scope,
      id: jobId,
      kind: "translation",
      status: "succeeded",
      // There is no such file, so reading it would fail the pull.
      outcomePayload: {
        outputFiles: [{ fileId: "file_unreviewed", locale: FRENCH, filename: "fr.json" }],
      },
      inputPayload: {
        targetLocales: [FRENCH],
        metadata: {
          integration: "figma-plugin",
          figmaFileKey: "design",
          figmaPageId: "1:1",
          sourcePath: project.sourcePath,
        },
      },
    });
    await db.insert(schema.translationJobDetails).values({
      jobId,
      type: "file",
      sourceFileVersionId: project.versionId,
      outcomeKind: "file_result",
    });
    const auth = {
      organization: { localOrganizationId: project.scope.organizationId },
      activeOrganization: { localOrganizationId: project.scope.organizationId },
      membership: { role: "admin" },
    } as ApiAuthContext;
    const pull = async () =>
      (await getFigmaLocalizationStatus({ auth, jobId })).translationsByLocale[FRENCH] ?? {};

    expect(await pull()).toEqual({});
    await project.addReview({ owner: await addPerson(), finishedAt: at(20) });
    expect(await pull()).toEqual({ [key]: `Texte de ${key}` });
  });

  it("leaves a string out of a release until its reviews are done", async () => {
    const project = await setUp("one_review");
    const snapshot = async () => {
      const built = await buildOtaReleaseSnapshot({
        ...project.scope,
        fileIds: [project.fileId],
        locales: [FRENCH],
        format: "json",
        sourceLocale: "en-US",
        approvedTranslationsOnSourceChange: "needs_review",
      });
      if (!built.ok) throw new Error("snapshot failed");
      return built.value.entries[0]!;
    };
    const held = await snapshot();
    expect(held.entries).toEqual([]);
    expect(held.excluded).toEqual([
      { keyId: project.string.keyId, key: "greeting", reason: "waiting_for_reviews" },
    ]);

    await project.addReview({ owner: await addPerson(), finishedAt: at(20) });
    const ready = await snapshot();
    expect(ready.entries.map(({ key }) => key)).toEqual(["greeting"]);
    expect(ready.excluded).toEqual([]);
  });
});

describe("findDeliverableFileVariantIds", () => {
  async function setUpImage() {
    const project = await setUp("two_reviews");
    const sourcePath = "images/label.png";
    const fileId = await project.addFile(sourcePath);
    const { versionId, storedFileId } = await project.addVersion(fileId, sourcePath, at(0));
    const [variant] = await db
      .insert(schema.projectImageVariants)
      .values({
        ...project.scope,
        repositorySourceFileId: fileId,
        sourcePath,
        targetLocale: FRENCH,
        storedFileId,
        status: "approved",
        createdAt: at(1),
        reviewedAt: at(10),
      })
      .returning({ id: schema.projectImageVariants.id });
    const deliverable = async () =>
      (
        await findDeliverableFileVariantIds({
          ...project.scope,
          requirement: "two_reviews",
          kind: "image",
          variants: [{ id: variant!.id, status: "approved" }],
        })
      ).has(variant!.id);
    return { project, sourcePath, fileId, versionId, variantId: variant!.id, deliverable };
  }

  it("holds a translated image back until two people reviewed its file", async () => {
    const image = await setUpImage();
    const load = () =>
      loadProjectFileVariant({
        ...image.project.scope,
        sourcePath: image.sourcePath,
        locale: FRENCH,
        requirement: "two_reviews",
      });
    await image.project.addReview(
      { owner: await addPerson(), finishedAt: at(20) },
      image.versionId,
    );
    // Of another file, so it says nothing about the image.
    await image.project.addReview({ owner: await addPerson(), finishedAt: at(25) });
    expect(await image.deliverable()).toBe(false);
    expect(await load()).toBeNull();

    await image.project.addReview(
      { owner: await addPerson(), finishedAt: at(30) },
      image.versionId,
    );
    expect(await image.deliverable()).toBe(true);
  });

  it("starts over when a new source image was uploaded and its translation approved again", async () => {
    const image = await setUpImage();
    const [first, second] = [await addPerson(), await addPerson()];
    await image.project.addReview({ owner: first, finishedAt: at(20) }, image.versionId);
    await image.project.addReview({ owner: second, finishedAt: at(30) }, image.versionId);

    const next = await image.project.addVersion(image.fileId, image.sourcePath, at(40));
    expect(await image.deliverable()).toBe(true);

    await db
      .update(schema.projectImageVariants)
      .set({ reviewedAt: at(50) })
      .where(eq(schema.projectImageVariants.id, image.variantId));
    await image.project.addReview({ owner: first, finishedAt: at(60) }, next.versionId);
    expect(await image.deliverable()).toBe(false);
    await image.project.addReview({ owner: second, finishedAt: at(70) }, next.versionId);
    expect(await image.deliverable()).toBe(true);
  });
});
