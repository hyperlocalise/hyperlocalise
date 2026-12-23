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

import { eq } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vite-plus/test";

import { createProjectTestFixture } from "@/api/routes/project/project.fixture";
import { db, schema } from "@/lib/database/client";
import { insertWorkFile, insertWorkKey } from "@/lib/visual-workflows/runtime/work-scope.fixture";

import { countProjectTranslationKeysForProject } from "./project-translation-service";

const projectFixture = createProjectTestFixture();

afterEach(async () => {
  await projectFixture.cleanup();
});

async function setup() {
  const { project } = await projectFixture.createStoredProjectFixture();
  const count = (input: { targetLocale?: string; branchName?: string } = {}) =>
    countProjectTranslationKeysForProject({
      organizationId: project.organizationId,
      projectId: project.id,
      queueFilter: "changed_since_sync",
      ...input,
    });
  return { project, count };
}

/** go-svc's `TestSourceChangesAfterSync` covers the same rule for the editor's own queue. */
describe("the changed_since_sync filter", () => {
  it("lists the strings of the last upload's files", async () => {
    const { project, count } = await setup();
    const home = await insertWorkFile(project, "home.json", { workflowRunId: "batch-2" });
    const cart = await insertWorkFile(project, "cart.json", { workflowRunId: "batch-2" });
    const old = await insertWorkFile(project, "old.json", { workflowRunId: "batch-1" });
    await db
      .update(schema.repositorySourceFileVersions)
      .set({ createdAt: new Date(Date.now() - 60_000) })
      .where(eq(schema.repositorySourceFileVersions.id, old.sourceFileVersionId));
    for (const file of [home, cart, old]) {
      await insertWorkKey(project, file, "changed", {
        sourceChangedVersionId: file.sourceFileVersionId,
      });
    }
    await insertWorkKey(project, home, "same");
    await insertWorkKey(project, home, "hidden", {
      isHidden: true,
      sourceChangedVersionId: home.sourceFileVersionId,
    });

    await expect(count({ targetLocale: "fr-FR" })).resolves.toBe(2);
    await expect(count()).resolves.toBe(2);
    await expect(count({ branchName: "feature" })).resolves.toBe(0);
  });

  it("counts files uploaded one by one within a minute of each other", async () => {
    const { project, count } = await setup();
    const now = Date.now();
    for (const [name, secondsAgo] of [
      ["old", 300],
      ["a", 100],
      ["b", 50],
      ["c", 0],
    ] as const) {
      const file = await insertWorkFile(project, `${name}.json`);
      await db
        .update(schema.repositorySourceFileVersions)
        .set({ createdAt: new Date(now - secondsAgo * 1_000), workflowRunId: null })
        .where(eq(schema.repositorySourceFileVersions.id, file.sourceFileVersionId));
      await insertWorkKey(project, file, "changed", {
        sourceChangedVersionId: file.sourceFileVersionId,
      });
    }
    await expect(count({ targetLocale: "fr-FR" })).resolves.toBe(3);
  });

  it("starts from the last sync that succeeded", async () => {
    const { project, count } = await setup();
    const home = await insertWorkFile(project, "home.json");
    await insertWorkKey(project, home, "changed", {
      sourceChangedVersionId: home.sourceFileVersionId,
    });
    const scope = { organizationId: project.organizationId, projectId: project.id };
    const [sync] = await db
      .insert(schema.projectContentSyncs)
      .values({ ...scope, syncConfig: {} })
      .returning({ id: schema.projectContentSyncs.id });
    const run = async (status: "succeeded" | "failed", startedAt: number) => {
      const [row] = await db
        .insert(schema.projectContentSyncRuns)
        .values({
          ...scope,
          syncId: sync!.id,
          trigger: "manual",
          status,
          startedAt: new Date(startedAt),
          completedAt: new Date(startedAt + 1_000),
        })
        .returning({ id: schema.projectContentSyncRuns.id });
      return row!.id;
    };
    const setVersion = (id: string, createdAt: number, workflowRunId: string | null) =>
      db
        .update(schema.repositorySourceFileVersions)
        .set({ createdAt: new Date(createdAt), workflowRunId })
        .where(eq(schema.repositorySourceFileVersions.id, id));

    // An upload after the last sync counts on its own, and one that changes nothing empties the list.
    await run("succeeded", Date.now() - 60_000);
    await expect(count({ targetLocale: "fr-FR" })).resolves.toBe(1);
    const about = await insertWorkFile(project, "about.json");
    await setVersion(about.sourceFileVersionId, Date.now() + 10_000, "batch-2");
    await expect(count({ targetLocale: "fr-FR" })).resolves.toBe(0);

    // A retry skips what the failed run before it stored, so those changes count with its own.
    const failed = await run("failed", Date.now() + 20_000);
    await setVersion(home.sourceFileVersionId, Date.now() + 20_500, failed);
    await run("succeeded", Date.now() + 30_000);
    await expect(count({ targetLocale: "fr-FR" })).resolves.toBe(1);

    // A later sync that changed nothing leaves nothing to show.
    await run("succeeded", Date.now() + 60_000);
    await expect(count({ targetLocale: "fr-FR" })).resolves.toBe(0);
  });
});
