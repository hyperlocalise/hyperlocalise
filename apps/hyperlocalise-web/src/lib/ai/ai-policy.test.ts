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
import { afterEach, describe, expect, it } from "vite-plus/test";

import {
  buildAccessibleJobsWhere,
  buildProjectLinkedGlossaryWhere,
  buildProjectLinkedMemoryWhere,
  canAccessGlossary,
  canAccessMemory,
  canAccessProject,
  getAccessibleProjectIds,
} from "@/api/auth/team-access";
import { createAuthTestFixture } from "@/api/test-auth.fixture";
import { db, schema } from "@/lib/database/client";
import { ensureAiFeaturesAllowed } from "@/lib/billing/ai-features";
import { resolveHyperlocaliseAgentLanguageModel } from "@/lib/providers/organization-language-model";
import { loadOrganizationTranslationGenerator } from "@/lib/translation/generation";

import { assertAiSwitchedOnForJob, readAiDisabledBy } from "./ai-policy";

const fixture = createAuthTestFixture();
afterEach(() => fixture.cleanup());

type Level = "workspace" | "team" | "project";

/** A workspace with a team, a project of that team, and a second project of another team. */
async function createWorkspace() {
  await fixture.authHeadersFor(fixture.createWorkosIdentityWithRole("admin"));
  const auth = globalThis.__testApiAuthContext;
  if (!auth) throw new Error("expected test auth context");
  const organizationId = auth.organization.localOrganizationId;

  async function addProject(name: string) {
    const [team] = await db
      .insert(schema.teams)
      .values({ organizationId, name, slug: `${name}-${randomUUID().slice(0, 8)}` })
      .returning({ id: schema.teams.id });
    const id = `project_${randomUUID()}`;
    await db.insert(schema.projects).values({
      id,
      organizationId,
      teamId: team!.id,
      name,
      identifier: `P${id.slice(-9).toUpperCase()}`,
      sourceLocale: "en-US",
      targetLocales: ["fr-FR"],
    });
    return { id, teamId: team!.id };
  }

  const legal = await addProject("legal");
  const website = await addProject("website");

  async function setAi(level: Level, aiDisabled: boolean) {
    if (level === "workspace") {
      await db
        .update(schema.organizations)
        .set({ aiDisabled })
        .where(eq(schema.organizations.id, organizationId));
    } else if (level === "team") {
      await db.update(schema.teams).set({ aiDisabled }).where(eq(schema.teams.id, legal.teamId));
    } else {
      await db.update(schema.projects).set({ aiDisabled }).where(eq(schema.projects.id, legal.id));
    }
  }

  return {
    auth,
    forAi: { ...auth, readsForAi: true as const },
    organizationId,
    legal,
    website,
    setAi,
  };
}

describe("the AI switch", () => {
  it("leaves AI on until someone switches it off", async () => {
    const { organizationId, legal } = await createWorkspace();
    expect(await readAiDisabledBy({ organizationId, projectId: legal.id })).toBeNull();
    expect(await readAiDisabledBy({ organizationId, projectId: null })).toBeNull();
  });

  it("names the widest level that is off", async () => {
    const { organizationId, legal, setAi } = await createWorkspace();
    const level = () => readAiDisabledBy({ organizationId, projectId: legal.id });
    await setAi("project", true);
    expect(await level()).toBe("project");
    await setAi("team", true);
    expect(await level()).toBe("team");
    await setAi("workspace", true);
    expect(await level()).toBe("workspace");
    // A project whose own switch is on stays off with its workspace.
    await setAi("project", false);
    await setAi("team", false);
    expect(await level()).toBe("workspace");
  });

  it("holds a team's or a project's switch to that project", async () => {
    const { organizationId, website, setAi } = await createWorkspace();
    await setAi("team", true);
    await setAi("project", true);
    expect(await readAiDisabledBy({ organizationId, projectId: website.id })).toBeNull();
    expect(await readAiDisabledBy({ organizationId, projectId: null })).toBeNull();
  });

  it("applies the workspace's switch to a project of a connected TMS", async () => {
    const { organizationId, setAi } = await createWorkspace();
    const projectId = "ext:crowdin:42";
    expect(await readAiDisabledBy({ organizationId, projectId })).toBeNull();
    await setAi("workspace", true);
    expect(await readAiDisabledBy({ organizationId, projectId })).toBe("workspace");
  });

  it.each<Level>(["workspace", "team", "project"])(
    "refuses every way to a model when the %s has it off",
    async (level) => {
      const { organizationId, legal, setAi } = await createWorkspace();
      await setAi(level, true);

      expect(
        await ensureAiFeaturesAllowed({
          organizationId,
          projectId: legal.id,
          modelSource: "byok",
        }),
      ).toMatchObject({ ok: false, error: { code: "ai_disabled" } });
      await expect(
        resolveHyperlocaliseAgentLanguageModel({ organizationId, projectId: legal.id }),
      ).rejects.toMatchObject({ code: "ai_disabled", disabledBy: level });
      expect(await loadOrganizationTranslationGenerator(legal.id, organizationId)).toMatchObject({
        ok: false,
        code: "ai_disabled",
      });
    },
  );

  it("stops a queued job once its project has AI off", async () => {
    const { auth, organizationId, legal, setAi } = await createWorkspace();
    const jobId = `job_${randomUUID()}`;
    await db.insert(schema.jobs).values({
      id: jobId,
      organizationId,
      projectId: legal.id,
      createdByUserId: auth.user.localUserId,
      kind: "translation",
      status: "queued",
      inputPayload: {},
    });

    await expect(assertAiSwitchedOnForJob(jobId)).resolves.toBeUndefined();
    await setAi("project", true);
    await expect(assertAiSwitchedOnForJob(jobId)).rejects.toMatchObject({ disabledBy: "project" });
  });
});

describe("what a model may read", () => {
  it("leaves out a project with AI off, which people still open", async () => {
    const { auth, forAi, legal, website, setAi } = await createWorkspace();
    expect(await getAccessibleProjectIds(forAi)).toEqual(
      expect.arrayContaining([legal.id, website.id]),
    );

    await setAi("team", true);

    expect(await getAccessibleProjectIds(forAi)).toEqual([website.id]);
    expect(await canAccessProject(forAi, legal.id)).toBeNull();
    expect(await getAccessibleProjectIds(auth)).toContain(legal.id);
    expect(await canAccessProject(auth, legal.id)).toEqual({ id: legal.id });
  });

  it("leaves out the jobs of a project with AI off", async () => {
    const { auth, forAi, organizationId, legal, website, setAi } = await createWorkspace();
    await db.insert(schema.jobs).values(
      [legal, website].map(({ id }) => ({
        id: `job_${id}`,
        organizationId,
        projectId: id,
        kind: "translation" as const,
        inputPayload: {},
      })),
    );
    await setAi("project", true);

    const jobs = async (context: typeof auth) =>
      (
        await db
          .select({ id: schema.jobs.id })
          .from(schema.jobs)
          .where(await buildAccessibleJobsWhere(context))
      ).map(({ id }) => id);
    expect(await jobs(forAi)).toEqual([`job_${website.id}`]);
    expect(await jobs(auth)).toHaveLength(2);
  });

  it("leaves out glossaries and memories that only projects with AI off use", async () => {
    const { auth, forAi, organizationId, legal, website, setAi } = await createWorkspace();
    const names = ["contracts", "shared", "unused"];
    const glossaries = await db
      .insert(schema.glossaries)
      .values(names.map((name) => ({ organizationId, name, sourceLocale: "en-US" })))
      .returning({ id: schema.glossaries.id });
    const memories = await db
      .insert(schema.memories)
      .values(names.map((name) => ({ organizationId, name })))
      .returning({ id: schema.memories.id });
    const [contracts, shared, unused] = glossaries.map(({ id }) => id) as [string, string, string];
    const [contractsMemory, sharedMemory, unusedMemory] = memories.map(({ id }) => id) as [
      string,
      string,
      string,
    ];
    await db.insert(schema.projectGlossaries).values([
      { organizationId, projectId: legal.id, glossaryId: contracts },
      { organizationId, projectId: legal.id, glossaryId: shared },
      { organizationId, projectId: website.id, glossaryId: shared },
    ]);
    await db.insert(schema.projectMemories).values([
      { organizationId, projectId: legal.id, memoryId: contractsMemory },
      { organizationId, projectId: legal.id, memoryId: sharedMemory },
      { organizationId, projectId: website.id, memoryId: sharedMemory },
    ]);
    await setAi("project", true);

    const readableGlossaries = await db
      .select({ id: schema.glossaries.id })
      .from(schema.glossaries)
      .where(await buildProjectLinkedGlossaryWhere(forAi));
    const readableMemories = await db
      .select({ id: schema.memories.id })
      .from(schema.memories)
      .where(await buildProjectLinkedMemoryWhere(forAi));
    expect(new Set(readableGlossaries.map(({ id }) => id))).toEqual(new Set([shared, unused]));
    expect(new Set(readableMemories.map(({ id }) => id))).toEqual(
      new Set([sharedMemory, unusedMemory]),
    );
    expect(await canAccessGlossary(forAi, contracts)).toBeNull();
    expect(await canAccessMemory(forAi, contractsMemory)).toBeNull();
    expect(await canAccessGlossary(auth, contracts)).toEqual({ id: contracts });
    expect(await canAccessMemory(auth, contractsMemory)).toEqual({ id: contractsMemory });
  });
});
