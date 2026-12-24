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
import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";

import { createApp } from "@/api/app";
import { createAuthTestFixture } from "@/api/test-auth.fixture";
import {
  generateCanvaConnectionToken,
  hashCanvaConnectionToken,
} from "@/lib/canva/connection-token";
import { ensureCanvaConnection } from "@/lib/canva/connections";
import { issueCanvaOauthTokens } from "@/lib/canva/oauth";
import { db, schema } from "@/lib/database/client";
import type { OrganizationMembershipRole } from "@/lib/database/types";
import {
  generateFigmaConnectionToken,
  hashFigmaConnectionToken,
} from "@/lib/figma/connection-token";
import { ensureFigmaConnection } from "@/lib/figma/connections";
import { issueFigmaOauthTokens } from "@/lib/figma/oauth";
import { createMemoryFileStorageAdapter } from "@/lib/file-storage/memory";
import { projectBranchService } from "@/lib/projects/branches/project-branch-service";
import {
  ensureDefaultWorkspaceTeam,
  ensureDefaultWorkspaceTeamMembership,
} from "@/lib/teams/default-workspace-team";

vi.mock("@/lib/projects/files/source-file-ingest", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/projects/files/source-file-ingest")>()),
  enqueueSourceFileIngestAfterUpload: vi.fn(async () => undefined),
}));

vi.mock("@/api/auth/workos-membership-reconcile", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/api/auth/workos-membership-reconcile")>()),
  reconcileWorkosMembershipsForUser: vi.fn(async () => ({ status: "skipped" })),
}));

vi.mock("@/lib/canva/auth", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/canva/auth")>()),
  resolveCanvaDesignId: vi.fn(async () => "design-id"),
  verifyCanvaUserToken: vi.fn(async (token: string) => ({ userId: "canva-user", brandId: token })),
}));

const fixture = createAuthTestFixture();

beforeAll(async () => {
  await db.$client.query("select 1");
});

afterEach(async () => {
  await fixture.cleanup();
});

const PLUGINS = {
  figma: {
    connections: schema.figmaConnections,
    connect: ensureFigmaConnection,
    signIn: issueFigmaOauthTokens,
    generateToken: generateFigmaConnectionToken,
    hashToken: hashFigmaConnectionToken,
    page: (projectId: string) => ({
      projectId,
      fileKey: "abc123",
      pageId: "0:1",
      segments: [{ key: "figma.k.title", nodeId: "1:2", regionIndex: 0, text: "Save" }],
    }),
  },
  canva: {
    connections: schema.canvaConnections,
    connect: ensureCanvaConnection,
    signIn: issueCanvaOauthTokens,
    generateToken: generateCanvaConnectionToken,
    hashToken: hashCanvaConnectionToken,
    page: () => ({ designToken: "design-token", segments: [{ pageIndex: 0, text: "Save" }] }),
  },
};

/** A workspace where an admin was the first to connect the plugin, and a second person signed in. */
async function setup(pluginName: keyof typeof PLUGINS, role: OrganizationMembershipRole) {
  const plugin = PLUGINS[pluginName];
  const adminIdentity = fixture.createWorkosIdentityWithRole("admin");
  const { organization, user: admin } = await fixture.createLocalWorkosIdentity(adminIdentity);
  const { user: person } = await fixture.createLocalWorkosIdentity(
    fixture.createWorkosIdentityForOrganization(adminIdentity.organization, role),
  );
  const organizationId = organization.id;
  const defaultTeam = await ensureDefaultWorkspaceTeam(organizationId);
  await ensureDefaultWorkspaceTeamMembership({ organizationId, userId: admin.id });
  await ensureDefaultWorkspaceTeamMembership({ organizationId, userId: person.id });
  const [closedTeam] = await db
    .insert(schema.teams)
    .values({ organizationId, name: "Closed", slug: `closed-${randomUUID()}` })
    .returning();

  const createProject = async (name: string, teamId: string) => {
    const projectId = `project_${randomUUID()}`;
    await db.insert(schema.projects).values({
      id: projectId,
      organizationId,
      teamId,
      createdByUserId: admin.id,
      name,
      description: "",
      translationContext: "",
      sourceLocale: "en-US",
      targetLocales: ["fr-FR"],
    });
    await projectBranchService.ensureDefaultBranch({
      organizationId,
      projectId,
      createdByUserId: admin.id,
    });
    return projectId;
  };
  const openProjectId = await createProject("Open", defaultTeam.id);
  const closedProjectId = await createProject("Closed", closedTeam!.id);

  const connection = await plugin.connect({ organizationId, userId: admin.id });
  const connectionToken = plugin.generateToken();
  await db
    .update(plugin.connections)
    .set({ connectionTokenHash: plugin.hashToken(connectionToken) })
    .where(eq(plugin.connections.id, connection.id));
  const signIn = async (userId: string) =>
    (await plugin.signIn({ connectionId: connection.id, organizationId, userId }))!.accessToken;
  const tokens = { admin: await signIn(admin.id), person: await signIn(person.id) };

  const app = createApp({ fileStorageAdapter: createMemoryFileStorageAdapter() });
  const send = (
    path: string,
    token: { access: string } | { connection: string },
    body?: unknown,
  ): Response | Promise<Response> =>
    app.request(`http://localhost/api/integrations/${pluginName}${path}`, {
      method: body ? "POST" : "GET",
      headers: {
        "Content-Type": "application/json",
        // One Canva brand for each workspace.
        Authorization: `Bearer ${organizationId}`,
        ...("access" in token
          ? { "X-Hyperlocalise-Access-Token": token.access }
          : { "X-Hyperlocalise-Connection-Token": token.connection }),
      },
      body: body ? JSON.stringify(body) : undefined,
    });

  return {
    openProjectId,
    closedProjectId,
    tokens,
    connectionToken,
    session: async (token: Parameters<typeof send>[1]) => {
      const response = await send("/session", token);
      const answer = (await response.json()) as {
        error?: string;
        session?: { project?: { id: string } | null; projects: { id: string }[] };
      };
      return {
        status: response.status,
        error: answer.error,
        project: answer.session?.project?.id ?? null,
        projects: answer.session?.projects.map((project) => project.id).toSorted(),
      };
    },
    /** Puts one page's text into a project, as the plugin's Upload does. */
    upload: async (token: string, projectId: string) => {
      if (pluginName === "canva") {
        await db
          .update(schema.canvaConnections)
          .set({ projectId })
          .where(eq(schema.canvaConnections.id, connection.id));
      }
      return send("/collect", { access: token }, plugin.page(projectId));
    },
    uploaders: async (projectId: string) =>
      (
        await db
          .select({ userId: schema.storedFiles.createdByUserId })
          .from(schema.storedFiles)
          .where(eq(schema.storedFiles.projectId, projectId))
      ).map((file) => file.userId),
    admin,
    person,
    keyOwner: async () => {
      const [row] = await db
        .select({ ownerId: schema.organizationApiKeys.createdByUserId })
        .from(plugin.connections)
        .innerJoin(
          schema.organizationApiKeys,
          eq(schema.organizationApiKeys.id, plugin.connections.apiKeyId),
        )
        .where(eq(plugin.connections.id, connection.id));
      return row?.ownerId;
    },
    revokeAdminKeys: () =>
      db
        .update(schema.organizationApiKeys)
        .set({ revokedAt: new Date() })
        .where(eq(schema.organizationApiKeys.createdByUserId, admin.id)),
    leave: () =>
      db
        .delete(schema.organizationMemberships)
        .where(
          and(
            eq(schema.organizationMemberships.userId, admin.id),
            eq(schema.organizationMemberships.organizationId, organizationId),
          ),
        ),
  };
}

describe.each(["figma", "canva"] as const)("access of a sign-in from the %s plugin", (name) => {
  it("shows each person their own projects, not those of who connected first", async () => {
    const test = await setup(name, "translator");

    const admin = await test.session({ access: test.tokens.admin });
    expect(admin.projects).toEqual([test.openProjectId, test.closedProjectId].toSorted());
    const person = await test.session({ access: test.tokens.person });
    expect(person.projects).toEqual([test.openProjectId]);
    // The shared connection token acts for the person who made its key.
    const shared = await test.session({ connection: test.connectionToken });
    expect(shared.projects).toEqual(admin.projects);
  });

  it("refuses a project the person cannot open", async () => {
    const test = await setup(name, "developer");

    const refused = await test.upload(test.tokens.person, test.closedProjectId);
    expect(refused.status).toBe(404);
    expect(await test.uploaders(test.closedProjectId)).toEqual([]);
    expect((await test.session({ access: test.tokens.person })).project).toBeNull();
  });

  it("stores source text for a developer in their own name, and refuses a translator", async () => {
    const developer = await setup(name, "developer");
    const stored = await developer.upload(developer.tokens.person, developer.openProjectId);
    expect(stored.status).toBe(201);
    expect(await developer.uploaders(developer.openProjectId)).toEqual([developer.person.id]);

    const translator = await setup(name, "translator");
    const refused = await translator.upload(translator.tokens.person, translator.openProjectId);
    expect(refused.status).toBe(403);
    expect(await refused.json()).toMatchObject({ error: "source_upload_forbidden" });
    expect(await translator.uploaders(translator.openProjectId)).toEqual([]);
  });

  it("goes on for the others when the person who connected first leaves", async () => {
    const test = await setup(name, "developer");
    await test.revokeAdminKeys();
    await test.leave();

    // Two requests at the same time share one new key.
    const [first, second] = await Promise.all([
      test.session({ access: test.tokens.person }),
      test.session({ access: test.tokens.person }),
    ]);
    expect(first).toMatchObject({ status: 200, projects: [test.openProjectId] });
    expect(second).toEqual(first);
    expect(await test.keyOwner()).toBe(test.person.id);
    expect((await test.session({ access: test.tokens.admin })).status).toBe(401);
    // The person who left may still know the old connection token.
    expect((await test.session({ connection: test.connectionToken })).status).toBe(401);
  });

  it("stays stopped when a member's key was revoked on purpose", async () => {
    const test = await setup(name, "developer");
    await test.revokeAdminKeys();

    expect(await test.session({ access: test.tokens.person })).toMatchObject({
      status: 401,
      error: `${name}_api_key_not_found`,
    });
    expect(await test.keyOwner()).toBe(test.admin.id);
  });
});
