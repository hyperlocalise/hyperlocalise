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

import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";

import { eq } from "drizzle-orm";

import { createApp } from "@/api/app";
import { db, schema } from "@/lib/database/client";
import { createStoredFile } from "@/lib/file-storage/records";
import { createProjectTestFixture } from "../project/project.fixture";
import type { ProjectResponse } from "../project/project.schema";
import { createTeamTestFixture } from "@/lib/teams/team.fixture";
import type { TeamResponse } from "@/lib/teams/team.schema";
import { createMemoryFileStorageAdapter } from "./file.fixture";
import { maxEditorImageUploadBytes, maxEditorImageUploadRequestBytes } from "./file.schema";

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

const fileStorageAdapter = createMemoryFileStorageAdapter();
const app = createApp({ fileStorageAdapter });
const projectFixture = createProjectTestFixture();
const teamFixture = createTeamTestFixture();
const {
  authHeadersFor,
  cleanup,
  createWorkosIdentity,
  createWorkosIdentityWithRole,
  createWorkosIdentityForOrganization,
  getLocalUserId,
} = projectFixture;

beforeAll(async () => {
  await db.$client.query("select 1");
});

afterEach(async () => {
  vi.clearAllMocks();
  await cleanup();
});

describe("file download route", () => {
  it("streams a stored file when the user belongs to the organization", async () => {
    const identity = createWorkosIdentityWithRole("member");
    const headers = await authHeadersFor(identity);
    const auth = globalThis.__testApiAuthContext!;
    const orgId = auth.activeOrganization.localOrganizationId;
    const fileContent = Buffer.from(JSON.stringify({ hello: "world" }));

    const file = await createStoredFile({
      organizationId: orgId,
      createdByUserId: auth.user.localUserId,
      role: "source",
      sourceKind: "chat_upload",
      filename: "source.json",
      contentType: "application/json",
      content: fileContent,
      adapter: fileStorageAdapter,
    });

    const response = await app.request(`/api/orgs/${identity.organization.slug}/files/${file.id}`, {
      method: "GET",
      headers,
    });

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("application/json");
    expect(response.headers.get("content-disposition")).toBe(
      "attachment; filename*=UTF-8''source.json",
    );
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("content-security-policy")).toBe("default-src 'none'; sandbox;");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(response.headers.get("x-download-options")).toBe("noopen");
  });

  it("serves images inline with private cache headers", async () => {
    const identity = createWorkosIdentityWithRole("member");
    const headers = await authHeadersFor(identity);
    const auth = globalThis.__testApiAuthContext!;
    const orgId = auth.activeOrganization.localOrganizationId;
    const imageContent = Buffer.from([0x89, 0x50, 0x4e, 0x47]);

    const file = await createStoredFile({
      organizationId: orgId,
      createdByUserId: auth.user.localUserId,
      role: "source",
      sourceKind: "chat_upload",
      filename: "screen shot.png",
      contentType: "image/png",
      content: imageContent,
      adapter: fileStorageAdapter,
    });

    const response = await app.request(`/api/orgs/${identity.organization.slug}/files/${file.id}`, {
      method: "GET",
      headers,
    });

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("image/png");
    expect(response.headers.get("content-disposition")).toBe(
      "inline; filename*=UTF-8''screen%20shot.png",
    );
    expect(response.headers.get("cache-control")).toBe("private, max-age=60");
    expect(response.headers.get("content-security-policy")).toBe("default-src 'none'; sandbox;");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    // Images skip the route-level X-Download-Options; this comes from global secureHeaders().
    expect(response.headers.get("x-download-options")).toBe("noopen");
    await expect(response.arrayBuffer().then((body) => Buffer.from(body))).resolves.toEqual(
      imageContent,
    );
  });

  it("returns 404 when the file does not exist", async () => {
    const identity = createWorkosIdentity();
    const headers = await authHeadersFor(identity);

    const response = await app.request(
      `/api/orgs/${identity.organization.slug}/files/file_missing`,
      {
        method: "GET",
        headers,
      },
    );

    expect(response.status).toBe(404);
    const responseBody = await response.json();
    expect(responseBody).toMatchObject({ error: "not_found", message: expect.any(String) });
  });

  it("returns 404 when the file belongs to another organization", async () => {
    const identityA = createWorkosIdentity();
    const identityB = createWorkosIdentity();
    const headersA = await authHeadersFor(identityA);
    const authContextA = globalThis.__testApiAuthContext!;

    // Switch to identityB and create a file in orgB
    await authHeadersFor(identityB);
    const orgIdB = globalThis.__testApiAuthContext!.activeOrganization.localOrganizationId;

    const file = await createStoredFile({
      organizationId: orgIdB,
      role: "source",
      sourceKind: "chat_upload",
      filename: "source.json",
      contentType: "application/json",
      content: Buffer.from("secret"),
      adapter: fileStorageAdapter,
    });

    // Restore identityA auth context and request
    globalThis.__testApiAuthContext = authContextA;
    const response = await app.request(
      `/api/orgs/${identityA.organization.slug}/files/${file.id}`,
      {
        method: "GET",
        headers: headersA,
      },
    );

    expect(response.status).toBe(404);
  });

  it("rejects a request made through another organization's slug", async () => {
    const identityA = createWorkosIdentity();
    const identityB = createWorkosIdentity();
    const headersA = await authHeadersFor(identityA);
    const authContextA = globalThis.__testApiAuthContext!;

    await authHeadersFor(identityB);
    const orgIdB = globalThis.__testApiAuthContext!.activeOrganization.localOrganizationId;
    const file = await createStoredFile({
      organizationId: orgIdB,
      role: "source",
      sourceKind: "chat_upload",
      filename: "source.json",
      contentType: "application/json",
      content: Buffer.from("secret"),
      adapter: fileStorageAdapter,
    });

    globalThis.__testApiAuthContext = authContextA;
    const response = await app.request(
      `/api/orgs/${identityB.organization.slug}/files/${file.id}`,
      {
        method: "GET",
        headers: headersA,
      },
    );

    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ error: "organization_slug_unresolvable" });
  });

  it("returns 404 when a member downloads another user's workspace file", async () => {
    const uploader = createWorkosIdentityWithRole("member");
    const requester = createWorkosIdentityForOrganization(uploader.organization, "member");

    await authHeadersFor(uploader);
    const orgId = globalThis.__testApiAuthContext!.activeOrganization.localOrganizationId;
    const uploaderUserId = globalThis.__testApiAuthContext!.user.localUserId;

    const workspaceFile = await createStoredFile({
      organizationId: orgId,
      createdByUserId: uploaderUserId,
      role: "source",
      sourceKind: "chat_upload",
      filename: "workspace-secret.json",
      contentType: "application/json",
      content: Buffer.from('{"scope":"workspace"}'),
      adapter: fileStorageAdapter,
    });

    const response = await app.request(
      `/api/orgs/${uploader.organization.slug}/files/${workspaceFile.id}`,
      {
        method: "GET",
        headers: await authHeadersFor(requester),
      },
    );

    expect(response.status).toBe(404);
  });

  it("streams an unattributed workspace file to an organization member", async () => {
    const uploader = createWorkosIdentityWithRole("member");
    const requester = createWorkosIdentityForOrganization(uploader.organization, "member");

    await authHeadersFor(uploader);
    const orgId = globalThis.__testApiAuthContext!.activeOrganization.localOrganizationId;
    const fileContent = Buffer.from('{"scope":"workspace"}');

    const workspaceFile = await createStoredFile({
      organizationId: orgId,
      createdByUserId: null,
      role: "source",
      sourceKind: "chat_upload",
      filename: "workspace-system.json",
      contentType: "application/json",
      content: fileContent,
      adapter: fileStorageAdapter,
    });

    const response = await app.request(
      `/api/orgs/${uploader.organization.slug}/files/${workspaceFile.id}`,
      {
        method: "GET",
        headers: await authHeadersFor(requester),
      },
    );

    expect(response.status).toBe(200);
    await expect(response.text()).resolves.toBe(fileContent.toString());
  });

  it("returns 404 when a member downloads a file from another team's project", async () => {
    const admin = createWorkosIdentityWithRole("admin");
    const member = createWorkosIdentityForOrganization(admin.organization, "member");

    await authHeadersFor(admin);
    await authHeadersFor(member);

    const teamBetaResponse = await teamFixture.createTeamViaApi(admin, { name: "Beta Team" });
    expect(teamBetaResponse.status).toBe(201);
    const teamBetaBody = (await teamBetaResponse.json()) as TeamResponse;

    const betaProjectResponse = await projectFixture.createProjectViaApi(admin, {
      name: "Beta Project",
      teamId: teamBetaBody.team.id,
      sourceLocale: "en-US",
      targetLocales: ["fr-FR"],
    });
    expect(betaProjectResponse.status).toBe(201);
    const betaProjectBody = (await betaProjectResponse.json()) as ProjectResponse;

    const orgId = globalThis.__testApiAuthContext!.activeOrganization.localOrganizationId;
    const betaFile = await createStoredFile({
      organizationId: orgId,
      projectId: betaProjectBody.project.id,
      role: "source",
      sourceKind: "chat_upload",
      filename: "beta-secret.json",
      contentType: "application/json",
      content: Buffer.from('{"team":"beta"}'),
      adapter: fileStorageAdapter,
    });

    const teamAlphaResponse = await teamFixture.createTeamViaApi(admin, { name: "Alpha Team" });
    expect(teamAlphaResponse.status).toBe(201);
    const teamAlphaBody = (await teamAlphaResponse.json()) as TeamResponse;

    await db.insert(schema.teamMemberships).values({
      teamId: teamAlphaBody.team.id,
      userId: await getLocalUserId(member.user.workosUserId),
      role: "member",
    });

    const response = await app.request(
      `/api/orgs/${admin.organization.slug}/files/${betaFile.id}`,
      {
        method: "GET",
        headers: await authHeadersFor(member),
      },
    );

    expect(response.status).toBe(404);
  });

  it("streams a stored file when a member belongs to the file project's team", async () => {
    const admin = createWorkosIdentityWithRole("admin");
    const member = createWorkosIdentityForOrganization(admin.organization, "member");

    await authHeadersFor(admin);
    await authHeadersFor(member);

    const teamResponse = await teamFixture.createTeamViaApi(admin, { name: "Team Files" });
    expect(teamResponse.status).toBe(201);
    const teamBody = (await teamResponse.json()) as TeamResponse;

    await db.insert(schema.teamMemberships).values({
      teamId: teamBody.team.id,
      userId: await getLocalUserId(member.user.workosUserId),
      role: "member",
    });

    const projectResponse = await projectFixture.createProjectViaApi(admin, {
      name: "Team Files Project",
      teamId: teamBody.team.id,
      sourceLocale: "en-US",
      targetLocales: ["fr-FR"],
    });
    expect(projectResponse.status).toBe(201);
    const projectBody = (await projectResponse.json()) as ProjectResponse;

    const orgId = globalThis.__testApiAuthContext!.activeOrganization.localOrganizationId;
    const fileContent = Buffer.from('{"team":"files"}');
    const file = await createStoredFile({
      organizationId: orgId,
      projectId: projectBody.project.id,
      role: "source",
      sourceKind: "chat_upload",
      filename: "team-files.json",
      contentType: "application/json",
      content: fileContent,
      adapter: fileStorageAdapter,
    });

    const response = await app.request(`/api/orgs/${admin.organization.slug}/files/${file.id}`, {
      method: "GET",
      headers: await authHeadersFor(member),
    });

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("application/json");
    expect(response.headers.get("content-disposition")).toContain("team-files.json");
    await expect(response.text()).resolves.toBe(fileContent.toString());
  });
});

describe("file upload route", () => {
  it("keeps a chat's files to the people who can open the chat", async () => {
    const admin = createWorkosIdentityWithRole("admin");
    const owner = createWorkosIdentityForOrganization(admin.organization, "member");
    const teammate = createWorkosIdentityForOrganization(admin.organization, "member");
    await authHeadersFor(admin);
    const organizationId = globalThis.__testApiAuthContext!.activeOrganization.localOrganizationId;
    await authHeadersFor(teammate);
    await authHeadersFor(owner);
    const ownerEmail = globalThis.__testApiAuthContext!.user.email;

    const team = (await (
      await teamFixture.createTeamViaApi(admin, { name: "Chat Team" })
    ).json()) as TeamResponse;
    const { project } = (await (
      await projectFixture.createProjectViaApi(admin, {
        name: "Chat Project",
        teamId: team.team.id,
        sourceLocale: "en-US",
        targetLocales: ["fr-FR"],
      })
    ).json()) as ProjectResponse;
    await db.insert(schema.teamMemberships).values(
      await Promise.all(
        [owner, teammate].map(async (identity) => ({
          teamId: team.team.id,
          userId: await getLocalUserId(identity.user.workosUserId),
          role: "member" as const,
        })),
      ),
    );

    const createFile = async (source: "chat_ui" | "slack_agent", projectId: string | null) => {
      const [chat] = await db
        .insert(schema.interactions)
        .values({ organizationId, projectId, source, title: "Chat" })
        .returning();
      await db.insert(schema.interactionMessages).values({
        interactionId: chat!.id,
        senderType: "user",
        senderEmail: ownerEmail,
        text: "hi",
      });
      return createStoredFile({
        organizationId,
        projectId,
        createdByUserId: null,
        role: "output",
        sourceKind: "chat_upload",
        sourceInteractionId: chat!.id,
        filename: "answer.json",
        contentType: "application/json",
        content: Buffer.from("{}"),
        adapter: fileStorageAdapter,
      });
    };
    const statusFor = async (identity: typeof admin, path: string) => {
      const response = await app.request(`/api/orgs/${admin.organization.slug}/${path}`, {
        method: "GET",
        headers: await authHeadersFor(identity),
      });
      return response.status;
    };

    const projectFile = await createFile("chat_ui", project.id);
    const looseFile = await createFile("chat_ui", null);
    for (const file of [projectFile, looseFile]) {
      expect(await statusFor(owner, `files/${file.id}`)).toBe(200);
      expect(await statusFor(admin, `files/${file.id}`)).toBe(200);
      expect(await statusFor(teammate, `files/${file.id}`)).toBe(404);
      // The project asset route serves the same bytes.
      expect(await statusFor(teammate, `projects/${project.id}/assets/${file.id}`)).toBe(404);
    }

    // A Slack thread in a project is shared with the project; one outside any project is not.
    const slackFile = await createFile("slack_agent", project.id);
    expect(await statusFor(teammate, `files/${slackFile.id}`)).toBe(200);
    const looseSlackFile = await createFile("slack_agent", null);
    expect(await statusFor(teammate, `files/${looseSlackFile.id}`)).toBe(404);
    expect(await statusFor(teammate, `projects/${project.id}/assets/${looseSlackFile.id}`)).toBe(
      404,
    );

    // Made a source file of the project, the chat file is project content.
    const [sourceFile] = await db
      .insert(schema.repositorySourceFiles)
      .values({ organizationId, projectId: project.id, sourcePath: "answer.json" })
      .returning();
    await db.insert(schema.repositorySourceFileVersions).values({
      repositorySourceFileId: sourceFile!.id,
      organizationId,
      projectId: project.id,
      sourcePath: "answer.json",
      storedFileId: projectFile.id,
    });
    expect(await statusFor(teammate, `files/${projectFile.id}`)).toBe(200);
  });

  it("allows multipart request overhead above the file byte cap", () => {
    expect(maxEditorImageUploadRequestBytes).toBeGreaterThan(maxEditorImageUploadBytes);
  });

  it("stores an editor image upload and returns a proxy URL", async () => {
    const identity = createWorkosIdentityWithRole("member");
    const headers = await authHeadersFor(identity);
    const formData = new FormData();
    formData.set(
      "file",
      new File([Uint8Array.from([0x89, 0x50, 0x4e, 0x47])], "banner.png", {
        type: "image/png",
      }),
    );

    const response = await app.request(`/api/orgs/${identity.organization.slug}/files`, {
      method: "POST",
      headers,
      body: formData,
    });

    expect(response.status).toBe(201);
    const body = (await response.json()) as {
      file: { id: string; url: string; filename: string; contentType: string; byteSize: number };
    };
    expect(body.file.filename).toBe("banner.png");
    expect(body.file.contentType).toBe("image/png");
    expect(body.file.byteSize).toBe(4);
    expect(body.file.url).toBe(
      `/api/orgs/${encodeURIComponent(identity.organization.slug!)}/files/${body.file.id}`,
    );

    const [stored] = await db
      .select({
        role: schema.storedFiles.role,
        sourceKind: schema.storedFiles.sourceKind,
        metadata: schema.storedFiles.metadata,
      })
      .from(schema.storedFiles)
      .where(eq(schema.storedFiles.id, body.file.id))
      .limit(1);
    expect(stored?.role).toBe("asset");
    expect(stored?.sourceKind).toBe("editor_upload");
    expect(stored?.metadata).toEqual({ uploadSurface: "markdown_editor" });
  });

  it("accepts a proxied multipart upload without content length", async () => {
    const identity = createWorkosIdentityWithRole("member");
    const headers = await authHeadersFor(identity);
    const formData = new FormData();
    formData.set(
      "file",
      new File([Uint8Array.from([0x89, 0x50, 0x4e, 0x47])], "proxied.png", {
        type: "image/png",
      }),
    );
    const request = new Request(`http://localhost/api/orgs/${identity.organization.slug}/files`, {
      method: "POST",
      headers,
      body: formData,
    });
    const proxiedRequest = new Proxy(request, {
      get(target, property) {
        const value = Reflect.get(target, property, target);
        return typeof value === "function" ? value.bind(target) : value;
      },
    });

    const response = await app.fetch(proxiedRequest);

    expect(response.status).toBe(201);
    await expect(response.json()).resolves.toMatchObject({
      file: {
        filename: "proxied.png",
        contentType: "image/png",
        byteSize: 4,
      },
    });
  });

  it("rejects unsupported image content types", async () => {
    const identity = createWorkosIdentityWithRole("member");
    const headers = await authHeadersFor(identity);
    const formData = new FormData();
    formData.set(
      "file",
      new File([Uint8Array.from([1, 2, 3])], "notes.gif", { type: "image/gif" }),
    );

    const response = await app.request(`/api/orgs/${identity.organization.slug}/files`, {
      method: "POST",
      headers,
      body: formData,
    });

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({ error: "unsupported_image_type" });
  });

  it("rejects uploads without a file field", async () => {
    const identity = createWorkosIdentityWithRole("member");
    const headers = await authHeadersFor(identity);
    const formData = new FormData();
    formData.set("projectId", "proj_missing");

    const response = await app.request(`/api/orgs/${identity.organization.slug}/files`, {
      method: "POST",
      headers,
      body: formData,
    });

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({ error: "file_required" });
  });
});
