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
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { createAuthTestFixture } from "@/api/test-auth.fixture";
import { db, schema } from "@/lib/database/client";
import { uniqueTestProjectIdentifier } from "@/lib/projects/issue-identifier/test-project-identifier";
import { ensureDefaultWorkspaceTeam } from "@/lib/teams/default-workspace-team";

import { runIrisProjectAction } from "./iris-project-actions";

const fixture = createAuthTestFixture();

async function seed() {
  const { organization, user } = await fixture.createLocalWorkosIdentity();
  const team = await ensureDefaultWorkspaceTeam(organization.id);
  const [project] = await db
    .insert(schema.projects)
    .values({
      id: `project_${randomUUID()}`,
      identifier: uniqueTestProjectIdentifier(),
      organizationId: organization.id,
      teamId: team.id,
      createdByUserId: user.id,
      name: "Iris repositories",
      source: "native",
      sourceLocale: "en-US",
      targetLocales: ["fr-FR"],
    })
    .returning();
  const run = (action: "repositories_get" | "repositories_save", payload = {}) =>
    runIrisProjectAction(
      action,
      { ...payload, organizationId: organization.id, userId: user.id, projectId: project!.id },
      {
        translationBuildQueue: { enqueue: vi.fn() },
        projectContentSyncQueue: { enqueue: vi.fn() },
        origin: "https://app.example",
      },
    );
  const makeTranslator = async () => {
    await db
      .update(schema.organizationMemberships)
      .set({ role: "translator" })
      .where(eq(schema.organizationMemberships.userId, user.id));
    await db
      .insert(schema.teamMemberships)
      .values({ teamId: team.id, userId: user.id, role: "member" })
      .onConflictDoNothing();
  };
  return { run, makeTranslator };
}

const web = { provider: "github", fullName: "acme/web", label: null, pathHint: "web/**" };
const linked = (repositories: unknown[]) => ({
  status: 200,
  body: { result: { projectRepositories: { editable: true, repositories } } },
});

describe("runIrisProjectAction repositories", () => {
  afterEach(() => fixture.cleanup());

  it("replaces the linked repositories and reads them back", async () => {
    const { run } = await seed();
    expect(await run("repositories_get")).toMatchObject(linked([]));
    const saved = await run("repositories_save", { repositories: [web] });
    expect(saved).toMatchObject(linked([web]));
    expect(await run("repositories_get")).toEqual(saved);
    expect(await run("repositories_save", { repositories: [] })).toMatchObject(linked([]));
  });

  it("refuses repositories it can't use and keeps the ones it has", async () => {
    const { run } = await seed();
    await run("repositories_save", { repositories: [web] });
    for (const payload of [{}, { repositories: [{ provider: "github", fullName: "" }] }]) {
      expect(await run("repositories_save", payload)).toMatchObject({
        status: 400,
        body: { error: "invalid_project_repositories_payload" },
      });
    }
    expect(await run("repositories_get")).toMatchObject(linked([web]));
  });

  it("lets a translator see them but not change them", async () => {
    const { run, makeTranslator } = await seed();
    await run("repositories_save", { repositories: [web] });
    await makeTranslator();
    expect(await run("repositories_get")).toMatchObject(linked([web]));
    expect(await run("repositories_save", { repositories: [] })).toMatchObject({ status: 403 });
  });
});
