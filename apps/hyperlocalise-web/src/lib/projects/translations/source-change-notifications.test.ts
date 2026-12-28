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

import { eq, inArray } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it } from "vite-plus/test";

import { createProjectTestFixture } from "@/api/routes/project/project.fixture";
import { db, schema } from "@/lib/database/client";

import { ProjectTranslationService } from "./project-translation-service";
import { runSourceChangeSweep } from "./source-change-notifications";

const fixture = createProjectTestFixture();

beforeAll(async () => {
  await db.$client.query("select 1");
});

afterEach(async () => {
  await fixture.cleanup();
});

const MINUTE_MS = 60_000;
/** A moment by which every change made until now has settled. */
const later = (minutes = 11) => new Date(Date.now() + minutes * MINUTE_MS);

async function setup() {
  const { identity, organization, project } = await fixture.createStoredProjectFixture();
  const scope = { organizationId: organization.id, projectId: project.id };

  async function account() {
    const created = await fixture.createLocalWorkosIdentity(
      fixture.createWorkosIdentityForOrganization(identity.organization, "translator"),
    );
    return created.user.id;
  }
  async function join(teamId: string, userId: string) {
    await db.insert(schema.teamMemberships).values({ teamId, userId });
    return userId;
  }
  /** Someone who can open the project. */
  const member = async () => join(project.teamId!, await account());
  /** Someone in a vendor team, who reaches strings through their open tasks only. */
  async function freelancer() {
    const [team] = await db
      .insert(schema.teams)
      .values({ ...scope, slug: `vendor-${randomUUID()}`, name: "Vendor", isVendor: true })
      .returning({ id: schema.teams.id });
    return join(team!.id, await account());
  }

  /** A file with an upload, which tasks are made for. */
  async function file(sourcePath: string) {
    const storedFileId = `file_${randomUUID()}`;
    await db.insert(schema.storedFiles).values({
      ...scope,
      id: storedFileId,
      role: "source",
      sourceKind: "repository_file",
      storageProvider: "test",
      storageKey: storedFileId,
      storageUrl: storedFileId,
      filename: sourcePath,
      contentType: "application/json",
      byteSize: 10,
      sha256: "deadbeef",
    });
    const [created] = await db
      .insert(schema.repositorySourceFiles)
      .values({ ...scope, sourcePath })
      .returning({ id: schema.repositorySourceFiles.id });
    const [version] = await db
      .insert(schema.repositorySourceFileVersions)
      .values({ ...scope, repositorySourceFileId: created!.id, sourcePath, storedFileId })
      .returning({ id: schema.repositorySourceFileVersions.id });
    return { id: created!.id, storedFileId, versionId: version!.id };
  }
  type File = Awaited<ReturnType<typeof file>>;

  /** An open French proofread task on the file. */
  async function task({ storedFileId, versionId }: File, ownerUserId: string) {
    const id = `job_${randomUUID()}`;
    await db.insert(schema.jobs).values({
      ...scope,
      id,
      kind: "proofread",
      status: "waiting_for_review",
      ownerUserId,
      assigneeType: "user",
      inputPayload: { sourceFileId: storedFileId, targetLocales: ["fr"] },
    });
    await db
      .insert(schema.translationJobDetails)
      .values({ jobId: id, type: "file", sourceFileVersionId: versionId });
    return id;
  }

  /** Writes the file's strings, as an upload does. */
  function upload({ id }: File, texts: Record<string, string>) {
    return new ProjectTranslationService().upsertKeysFromEntries({
      ...scope,
      repositorySourceFileId: id,
      sendApprovedToReviewOnSourceChange: true,
      entries: Object.entries(texts).map(([key, text]) => ({ key, text, context: null })),
    });
  }

  /** Gives every string of the file an approved French translation. */
  async function approve({ id }: File, by: { translator?: string; approver?: string }) {
    const keys = await db
      .select({ id: schema.projectTranslationKeys.id })
      .from(schema.projectTranslationKeys)
      .where(eq(schema.projectTranslationKeys.repositorySourceFileId, id));
    for (const key of keys) {
      const written = {
        ...scope,
        translationKeyId: key.id,
        targetLocale: "fr",
        text: "Bonjour",
        provenance: by.translator ? ("manual" as const) : ("agent" as const),
      };
      const [translation] = await db
        .insert(schema.projectTranslations)
        .values({ ...written, status: "approved" })
        .returning({ id: schema.projectTranslations.id });
      const revision = { ...written, translationId: translation!.id };
      const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * MINUTE_MS);
      await db.insert(schema.projectTranslationRevisions).values([
        {
          ...revision,
          status: "needs_review",
          actorKind: by.translator ? "user" : "agent",
          actorUserId: by.translator,
          createdAt: minutesAgo(3),
        },
        {
          ...revision,
          status: "approved",
          actorKind: "user",
          actorUserId: by.approver,
          createdAt: minutesAgo(2),
        },
      ]);
    }
  }

  async function notices() {
    return db
      .select({
        userId: schema.issueNotifications.recipientUserId,
        jobId: schema.issueNotifications.jobId,
        payload: schema.issueNotifications.payload,
      })
      .from(schema.issueNotifications)
      .where(eq(schema.issueNotifications.projectId, project.id))
      .orderBy(schema.issueNotifications.createdAt);
  }
  return { project, member, freelancer, file, task, upload, approve, notices };
}

describe("runSourceChangeSweep", () => {
  it("tells the translator once of everything an upload changed", async () => {
    const t = await setup();
    const [translator, approver] = [await t.member(), await t.member()];
    const [app, emails] = [await t.file("app.json"), await t.file("emails.json")];
    await t.upload(app, { title: "Hello", cta: "Buy", same: "Same" });
    await t.upload(emails, { subject: "Welcome" });
    for (const file of [app, emails]) await t.approve(file, { translator, approver });

    await t.upload(app, { title: "Hello there", cta: "Buy now", same: "Same" });
    await t.upload(emails, { subject: "Welcome back" });
    // It may not be over yet.
    await runSourceChangeSweep();
    expect(await t.notices()).toEqual([]);

    await runSourceChangeSweep({ now: later() });
    await runSourceChangeSweep({ now: later(30) });
    expect(await t.notices()).toMatchObject([
      {
        userId: translator,
        jobId: null,
        payload: {
          issueTitle: t.project.name,
          stringCount: 3,
          sourcePaths: ["app.json", "emails.json"],
          targetLocale: "fr",
          branch: "main",
        },
      },
    ]);
  });

  it("counts strings read in several parts as one change", async () => {
    const t = await setup();
    const translator = await t.member();
    const app = await t.file("app.json");
    const texts = (suffix: string) =>
      Object.fromEntries([1, 2, 3, 4, 5].map((n) => [`key${n}`, `Text ${n}${suffix}`]));
    await t.upload(app, texts(""));
    await t.approve(app, { translator });
    await t.upload(app, texts(" new"));

    await runSourceChangeSweep({ now: later(), batchSize: 2 });
    expect(await t.notices()).toMatchObject([
      { userId: translator, payload: { issueTitle: "app.json", stringCount: 5 } },
    ]);
  });

  it("tells of a later change again, with only what is new", async () => {
    const t = await setup();
    const translator = await t.member();
    const [first, second] = [await t.file("a.json"), await t.file("b.json")];
    await t.upload(first, { title: "Hello", cta: "Buy" });
    await t.upload(second, { subject: "Welcome" });
    for (const file of [first, second]) await t.approve(file, { translator });
    await t.upload(first, { title: "Hello there", cta: "Buy now" });
    await runSourceChangeSweep({ now: later() });

    // Changes are told apart by the second.
    await new Promise((resolve) => setTimeout(resolve, 1100));
    await t.upload(second, { subject: "Welcome back" });
    await runSourceChangeSweep({ now: later() });
    const [before, after] = (await t.notices()).map(({ payload }) => payload);
    expect(before).toMatchObject({ issueTitle: "a.json", stringCount: 2 });
    expect(before!.translationKeyId).toBeUndefined();
    expect(after).toMatchObject({ issueTitle: "subject", stringCount: 1 });
    expect(after!.translationKeyId).toBeTruthy();
  });

  it("falls back to whoever has the file's open task, then to whoever approved", async () => {
    const t = await setup();
    const [owner, approver] = [await t.member(), await t.member()];
    const [withTask, without] = [await t.file("a.json"), await t.file("b.json")];
    for (const file of [withTask, without]) {
      await t.upload(file, { title: "Hello" });
      await t.approve(file, { approver });
    }
    await t.task(withTask, owner);
    for (const file of [withTask, without]) await t.upload(file, { title: "Hi" });

    await runSourceChangeSweep({ now: later() });
    const told = (await t.notices()).map(({ userId, payload }) => [userId, payload.sourcePaths]);
    expect(told).toHaveLength(2);
    expect(told).toEqual(
      expect.arrayContaining([
        [owner, ["a.json"]],
        [approver, ["b.json"]],
      ]),
    );
  });

  it("reaches a freelancer through their open task, and nobody without one", async () => {
    const t = await setup();
    const freelancer = await t.freelancer();
    const [open, closed] = [await t.file("a.json"), await t.file("b.json")];
    for (const file of [open, closed]) {
      await t.upload(file, { title: "Hello" });
      await t.approve(file, { translator: freelancer });
    }
    const jobId = await t.task(open, freelancer);
    for (const file of [open, closed]) await t.upload(file, { title: "Hi" });

    await runSourceChangeSweep({ now: later() });
    expect(await t.notices()).toMatchObject([
      { userId: freelancer, jobId, payload: { sourcePaths: ["a.json"] } },
    ]);
  });

  it("says nothing of strings approved again, never approved, or changed by their translator", async () => {
    const t = await setup();
    const translator = await t.member();
    const [approvedAgain, draft, own] = [
      await t.file("a.json"),
      await t.file("b.json"),
      await t.file("c.json"),
    ];
    for (const file of [approvedAgain, draft, own]) {
      await t.upload(file, { title: "Hello" });
      await t.approve(file, { translator });
    }
    const translations = schema.projectTranslations;
    const inFile = (id: string) =>
      inArray(
        translations.translationKeyId,
        db
          .select({ id: schema.projectTranslationKeys.id })
          .from(schema.projectTranslationKeys)
          .where(eq(schema.projectTranslationKeys.repositorySourceFileId, id)),
      );
    await db.update(translations).set({ status: "needs_review" }).where(inFile(draft.id));
    for (const file of [approvedAgain, draft, own]) await t.upload(file, { title: "Hi" });
    await db.update(translations).set({ status: "approved" }).where(inFile(approvedAgain.id));
    // The editor records who changed the source text.
    const [moved] = await db.select().from(translations).where(inFile(own.id));
    const revisions = await db
      .select()
      .from(schema.projectTranslationRevisions)
      .where(eq(schema.projectTranslationRevisions.translationId, moved!.id))
      .orderBy(schema.projectTranslationRevisions.createdAt);
    await db
      .update(schema.projectTranslationRevisions)
      .set({ actorKind: "user", actorUserId: translator })
      .where(eq(schema.projectTranslationRevisions.id, revisions.at(-1)!.id));

    await runSourceChangeSweep({ now: later() });
    expect(await t.notices()).toEqual([]);
  });
});
