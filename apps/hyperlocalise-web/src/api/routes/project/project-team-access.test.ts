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
import { testClient } from "hono/testing";
import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";

import { app } from "@/api/app";
import type { AppType } from "@/api/typed-app";
import { db, schema } from "@/lib/database/client";
import { ensureDefaultWorkspaceTeam } from "@/lib/teams/default-workspace-team";
import { uniqueTestProjectIdentifier } from "@/lib/projects/issue-identifier/test-project-identifier";

import { resolveProjectAccessLevel } from "@/lib/projects/access/project-grant-scope";

import { createProjectTestFixture } from "./project.fixture";
import { createTeamTestFixture } from "@/lib/teams/team.fixture";
import type { ProjectsResponse, ProjectResponse } from "./project.schema";
import type { TeamResponse } from "@/lib/teams/team.schema";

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

vi.mock("workflow/api", () => ({
  start: vi.fn(async () => ({ runId: "wrun_provider_sync_test" })),
}));

const client = testClient<AppType>(app);
const projectFixture = createProjectTestFixture();
const teamFixture = createTeamTestFixture();
const {
  authHeadersFor,
  createWorkosIdentityWithRole,
  createWorkosIdentityForOrganization,
  cleanup,
} = projectFixture;

beforeAll(async () => {
  await db.$client.query("select 1");
});

afterEach(async () => {
  vi.clearAllMocks();
  await cleanup();
});

describe("team-scoped project access", () => {
  it("denies cross-team project access for non-admin members", async () => {
    const admin = createWorkosIdentityWithRole("admin");
    const member = createWorkosIdentityForOrganization(admin.organization, "member");

    await authHeadersFor(admin);
    await authHeadersFor(member);

    const teamAlphaResponse = await teamFixture.createTeamViaApi(admin, { name: "Alpha Team" });
    expect(teamAlphaResponse.status).toBe(201);
    const teamAlphaBody = (await teamAlphaResponse.json()) as TeamResponse;

    const teamBetaResponse = await teamFixture.createTeamViaApi(admin, { name: "Beta Team" });
    expect(teamBetaResponse.status).toBe(201);
    const teamBetaBody = (await teamBetaResponse.json()) as TeamResponse;

    await db.insert(schema.teamMemberships).values({
      teamId: teamAlphaBody.team.id,
      userId: await projectFixture.getLocalUserId(member.user.workosUserId),
      role: "member",
    });

    const alphaProjectResponse = await projectFixture.createProjectViaApi(admin, {
      name: "Alpha Project",
      teamId: teamAlphaBody.team.id,
      sourceLocale: "en-US",
      targetLocales: ["fr-FR"],
    });
    expect(alphaProjectResponse.status).toBe(201);
    const alphaProjectBody = (await alphaProjectResponse.json()) as ProjectResponse;

    const betaProjectResponse = await projectFixture.createProjectViaApi(admin, {
      name: "Beta Project",
      teamId: teamBetaBody.team.id,
      sourceLocale: "en-US",
      targetLocales: ["de-DE"],
    });
    expect(betaProjectResponse.status).toBe(201);
    const betaProjectBody = (await betaProjectResponse.json()) as ProjectResponse;

    const listResponse = await client.api.orgs[":organizationSlug"].projects.$get(
      {
        param: { organizationSlug: admin.organization.slug ?? "missing-slug" },
      },
      { headers: await authHeadersFor(member) },
    );

    expect(listResponse.status).toBe(200);
    const listBody = (await listResponse.json()) as ProjectsResponse;
    expect(listBody.projects.map((project) => project.id)).toEqual([alphaProjectBody.project.id]);

    const deniedDetailResponse = await client.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].$get(
      {
        param: {
          organizationSlug: admin.organization.slug ?? "missing-slug",
          projectId: betaProjectBody.project.id,
        },
      },
      { headers: await authHeadersFor(member) },
    );

    expect(deniedDetailResponse.status).toBe(404);
  });

  it("does not search the code of a project the member cannot open", async () => {
    const admin = createWorkosIdentityWithRole("admin");
    const translator = createWorkosIdentityForOrganization(admin.organization, "translator");
    await authHeadersFor(admin);
    await authHeadersFor(translator);
    const teamResponse = await teamFixture.createTeamViaApi(admin, { name: "Closed Team" });
    const teamBody = (await teamResponse.json()) as TeamResponse;
    const projectResponse = await projectFixture.createProjectViaApi(admin, {
      name: "Closed Project",
      teamId: teamBody.team.id,
      sourceLocale: "en-US",
      targetLocales: ["fr-FR"],
    });
    const projectBody = (await projectResponse.json()) as ProjectResponse;

    const lookUp = async (cachedOnly: boolean, person: typeof admin) =>
      client.api.orgs[":organizationSlug"].projects[":projectId"].files["string-context"].$post(
        {
          param: {
            organizationSlug: admin.organization.slug ?? "missing-slug",
            projectId: projectBody.project.id,
          },
          json: {
            sourcePath: "en.json",
            key: "greeting",
            text: "Hello",
            context: null,
            cachedOnly,
          },
        },
        { headers: await authHeadersFor(person) },
      );

    expect((await lookUp(true, translator)).status).toBe(404);
    expect((await lookUp(false, translator)).status).toBe(404);
    expect((await lookUp(true, admin)).status).toBe(200);
  });

  it("allows organization admins to access all team projects", async () => {
    const admin = createWorkosIdentityWithRole("admin");

    const teamResponse = await teamFixture.createTeamViaApi(admin, { name: "Ops Team" });
    const teamBody = (await teamResponse.json()) as TeamResponse;

    const projectResponse = await projectFixture.createProjectViaApi(admin, {
      name: "Ops Project",
      teamId: teamBody.team.id,
      sourceLocale: "en-US",
      targetLocales: ["fr-FR"],
    });
    const projectBody = (await projectResponse.json()) as ProjectResponse;

    const listResponse = await client.api.orgs[":organizationSlug"].projects.$get(
      {
        param: { organizationSlug: admin.organization.slug ?? "missing-slug" },
      },
      { headers: await authHeadersFor(admin) },
    );

    expect(listResponse.status).toBe(200);
    const listBody = (await listResponse.json()) as ProjectsResponse;
    expect(listBody.projects.map((project) => project.id)).toContain(projectBody.project.id);
  });

  it("backfills legacy projects onto the default workspace team", async () => {
    const admin = createWorkosIdentityWithRole("admin");
    await authHeadersFor(admin);

    const organization = (
      await db
        .select({ id: schema.organizations.id })
        .from(schema.organizations)
        .where(eq(schema.organizations.slug, admin.organization.slug ?? ""))
        .limit(1)
    )[0]!;

    const legacyProjectId = `project_${randomUUID()}`;
    await db.insert(schema.projects).values({
      id: legacyProjectId,
      identifier: uniqueTestProjectIdentifier(),
      organizationId: organization.id,
      name: "Legacy Project",
    });

    const defaultTeam = await ensureDefaultWorkspaceTeam(organization.id);

    const listResponse = await client.api.orgs[":organizationSlug"].projects.$get(
      {
        param: { organizationSlug: admin.organization.slug ?? "missing-slug" },
      },
      { headers: await authHeadersFor(admin) },
    );

    expect(listResponse.status).toBe(200);
    const listBody = (await listResponse.json()) as ProjectsResponse;
    const legacyProject = listBody.projects.find((project) => project.id === legacyProjectId);
    expect(legacyProject?.teamId).toBe(defaultTeam.id);
  });

  it("lets developers list projects they create without a prior team membership", async () => {
    const admin = createWorkosIdentityWithRole("admin");
    const developer = createWorkosIdentityForOrganization(admin.organization, "developer");

    await authHeadersFor(admin);
    await authHeadersFor(developer);

    const createResponse = await projectFixture.createProjectViaApi(developer, {
      name: "Developer Created Project",
      sourceLocale: "en-US",
      targetLocales: ["fr-FR"],
    });

    expect(createResponse.status).toBe(201);
    const createBody = (await createResponse.json()) as ProjectResponse;

    const listResponse = await client.api.orgs[":organizationSlug"].projects.$get(
      {
        param: { organizationSlug: admin.organization.slug ?? "missing-slug" },
      },
      { headers: await authHeadersFor(developer) },
    );

    expect(listResponse.status).toBe(200);
    const listBody = (await listResponse.json()) as ProjectsResponse;
    expect(listBody.projects.map((project) => project.id)).toContain(createBody.project.id);

    const developerUserId = await projectFixture.getLocalUserId(developer.user.workosUserId);
    const [membership] = await db
      .select({
        teamId: schema.teamMemberships.teamId,
        role: schema.teamMemberships.role,
      })
      .from(schema.teamMemberships)
      .where(
        and(
          eq(schema.teamMemberships.userId, developerUserId),
          eq(schema.teamMemberships.teamId, createBody.project.teamId!),
        ),
      )
      .limit(1);

    expect(membership).toEqual({
      teamId: createBody.project.teamId,
      role: "member",
    });
  });

  it("counts only members of the owning team as such, not members of another team", async () => {
    const admin = createWorkosIdentityWithRole("admin");
    const owner = createWorkosIdentityForOrganization(admin.organization, "reviewer");
    const other = createWorkosIdentityForOrganization(admin.organization, "reviewer");
    await authHeadersFor(admin);
    await authHeadersFor(owner);
    await authHeadersFor(other);

    const teams = await Promise.all(
      ["Owning Team", "Other Team"].map(async (name) => {
        const response = await teamFixture.createTeamViaApi(admin, { name });
        expect(response.status).toBe(201);
        return ((await response.json()) as TeamResponse).team;
      }),
    );
    const ownerId = await projectFixture.getLocalUserId(owner.user.workosUserId);
    const otherId = await projectFixture.getLocalUserId(other.user.workosUserId);
    await db.insert(schema.teamMemberships).values([
      { teamId: teams[0]!.id, userId: ownerId, role: "member" },
      { teamId: teams[1]!.id, userId: otherId, role: "member" },
    ]);
    const response = await projectFixture.createProjectViaApi(admin, {
      name: "Shared Project",
      teamId: teams[0]!.id,
      sourceLocale: "en-US",
      targetLocales: ["fr-FR"],
    });
    expect(response.status).toBe(201);
    const { project } = (await response.json()) as ProjectResponse;
    const [{ organizationId }] = (await db
      .select({ organizationId: schema.projects.organizationId })
      .from(schema.projects)
      .where(eq(schema.projects.id, project.id))) as [{ organizationId: string }];
    await db.insert(schema.projectAccessGrants).values({
      organizationId,
      projectId: project.id,
      userId: otherId,
      role: "viewer",
    });

    const levelOf = (userId: string) =>
      resolveProjectAccessLevel({
        organizationId,
        userId,
        projectId: project.id,
        workspaceRole: "reviewer",
        organizationWide: false,
      });
    expect(await levelOf(ownerId)).toEqual({ kind: "full" });
    expect((await levelOf(otherId)).kind).toBe("grant");

    // A project with no team belongs to the default team.
    const defaultTeam = await ensureDefaultWorkspaceTeam(organizationId);
    await db
      .update(schema.projects)
      .set({ teamId: null })
      .where(eq(schema.projects.id, project.id));
    expect((await levelOf(ownerId)).kind).toBe("grant");
    await db
      .insert(schema.teamMemberships)
      .values({ teamId: defaultTeam.id, userId: ownerId, role: "member" })
      .onConflictDoNothing();
    expect(await levelOf(ownerId)).toEqual({ kind: "full" });
  });
});
