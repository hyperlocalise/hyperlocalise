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
import { testClient } from "hono/testing";
import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";

import { app } from "@/api/app";
import type { AppType } from "@/api/typed-app";
import { db, schema } from "@/lib/database/client";
import { upsertOrganizationExternalTmsProviderCredential } from "@/lib/providers/credentials/organization-external-tms-provider-credentials";
import { TmsProviderLiveError } from "@/lib/providers/jobs/tms-provider-live-error";
import { encodeProviderProjectId } from "@/lib/providers/jobs/tms-provider-resource-id";
import { uniqueTestProjectIdentifier } from "@/lib/projects/issue-identifier/test-project-identifier";
import { projectBranchService } from "@/lib/projects/branches/project-branch-service";
import { ensureDefaultWorkspaceTeam } from "@/lib/teams/default-workspace-team";

import {
  ensureRepositorySourceFile,
  ensureRepositorySourceFileVersionForStoredFile,
} from "@/lib/file-storage/records";
import { defaultRepositorySourceFileImportSettings } from "@/lib/projects/files/source-file-import-settings-schema";
import { effectivePlaceholderPatternsSql } from "@/lib/projects/files/effective-placeholder-patterns";

import { insertStoredSourceFile } from "../public-jobs/public-jobs.fixture";
import { createProjectTestFixture } from "./project.fixture";
import type {
  ProjectFilesResponse,
  ProjectProviderBranchesResponse,
  ProjectResponse,
} from "./project.schema";

const {
  countTmsProviderLiveOpenJobsForProjectMock,
  getTmsProviderLiveCatLabelsMock,
  getTmsProviderLiveProjectMock,
  listTmsProviderLiveFilesForProjectMock,
  listTmsProviderLiveProjectBranchesMock,
  resolveApiAuthContextFromSessionMock,
} = vi.hoisted(() => ({
  countTmsProviderLiveOpenJobsForProjectMock: vi.fn(),
  getTmsProviderLiveCatLabelsMock: vi.fn(),
  getTmsProviderLiveProjectMock: vi.fn(),
  listTmsProviderLiveFilesForProjectMock: vi.fn(),
  listTmsProviderLiveProjectBranchesMock: vi.fn(),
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

vi.mock("@/lib/providers/jobs/tms-provider-live", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/providers/jobs/tms-provider-live")>();
  return {
    ...actual,
    getTmsProviderLiveProject: getTmsProviderLiveProjectMock,
    getTmsProviderLiveCatLabels: getTmsProviderLiveCatLabelsMock,
    countTmsProviderLiveOpenJobsForProject: countTmsProviderLiveOpenJobsForProjectMock,
    listTmsProviderLiveFilesForProject: listTmsProviderLiveFilesForProjectMock,
    listTmsProviderLiveProjectBranches: listTmsProviderLiveProjectBranchesMock,
  };
});

const client = testClient<AppType>(app);
const projectFixture = createProjectTestFixture();

beforeAll(async () => {
  await db.$client.query("select 1");
});

afterEach(async () => {
  vi.clearAllMocks();
  await projectFixture.cleanup();
});

describe("project detail route", () => {
  it("returns a materialized external TMS project when the live provider lookup misses", async () => {
    const admin = projectFixture.createWorkosIdentityWithRole("admin");
    const headers = await projectFixture.authHeadersFor(admin);
    const organizationId = globalThis.__testApiAuthContext!.organization.localOrganizationId;
    const userId = globalThis.__testApiAuthContext!.user.localUserId;
    const externalProjectId = "902807";
    const projectId = encodeProviderProjectId({
      providerKind: "crowdin",
      externalProjectId,
    });

    const credential = await upsertOrganizationExternalTmsProviderCredential({
      organizationId,
      userId,
      role: "admin",
      providerKind: "crowdin",
      displayName: "Crowdin",
      secretMaterial: "crowdin-secret",
    });

    await db.insert(schema.projects).values({
      id: projectId,
      identifier: uniqueTestProjectIdentifier(),
      organizationId,
      teamId: null,
      createdByUserId: userId,
      updatedByUserId: userId,
      name: "Materialized Crowdin Project",
      description: "Stored after provider sync",
      translationContext: "Use a concise help-center tone.",
      source: "external_tms",
      externalProviderKind: "crowdin",
      externalProviderCredentialId: credential.id,
      externalProjectId,
      sourceLocale: "en",
      targetLocales: ["fr", "de"],
      isActive: true,
    });
    await db.insert(schema.jobs).values({
      id: `job_${randomUUID()}`,
      organizationId,
      projectId,
      createdByUserId: userId,
      ownerUserId: null,
      kind: "translation",
      status: "queued",
      inputPayload: {
        sourceText: "Hello",
        sourceLocale: "en",
        targetLocales: ["fr"],
      },
    });
    getTmsProviderLiveProjectMock.mockResolvedValue(null);

    const response = await client.api.orgs[":organizationSlug"].projects[":projectId"].$get(
      {
        param: {
          organizationSlug: admin.organization.slug ?? "missing-slug",
          projectId,
        },
      },
      { headers },
    );

    expect(response.status).toBe(200);
    const body = (await response.json()) as ProjectResponse;
    expect(body.project).toMatchObject({
      id: projectId,
      organizationId,
      name: "Materialized Crowdin Project",
      source: "external_tms",
      externalProviderKind: "crowdin",
      externalProjectId,
      sourceLocale: "en",
      targetLocales: ["fr", "de"],
      openJobCount: 1,
    });
    expect(getTmsProviderLiveProjectMock).toHaveBeenCalledTimes(1);
    expect(getTmsProviderLiveProjectMock).toHaveBeenCalledWith(organizationId, externalProjectId, {
      actorUserId: userId,
    });
  });

  it("returns openJobCount 0 on the project payload for live provider projects", async () => {
    const admin = projectFixture.createWorkosIdentityWithRole("admin");
    const headers = await projectFixture.authHeadersFor(admin);
    const organizationId = globalThis.__testApiAuthContext!.organization.localOrganizationId;
    const userId = globalThis.__testApiAuthContext!.user.localUserId;
    const externalProjectId = "902808";
    const projectId = encodeProviderProjectId({
      providerKind: "crowdin",
      externalProjectId,
    });

    await upsertOrganizationExternalTmsProviderCredential({
      organizationId,
      userId,
      role: "admin",
      providerKind: "crowdin",
      displayName: "Crowdin",
      secretMaterial: "crowdin-secret",
    });

    getTmsProviderLiveProjectMock.mockResolvedValue({
      id: projectId,
      name: "Live Crowdin Project",
      description: null,
      translationContext: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      source: "external_tms",
      externalProviderKind: "crowdin",
      externalProjectId,
      sourceLocale: "en",
      targetLocales: ["fr"],
      externalProjectUrl: "https://crowdin.com/project/live",
      isActive: true,
    });

    const response = await client.api.orgs[":organizationSlug"].projects[":projectId"].$get(
      {
        param: {
          organizationSlug: admin.organization.slug ?? "missing-slug",
          projectId,
        },
      },
      { headers },
    );

    expect(response.status).toBe(200);
    const body = (await response.json()) as ProjectResponse;
    expect(body.project).toMatchObject({
      id: projectId,
      source: "external_tms",
      externalProjectId,
      openJobCount: 0,
    });
  });
});

describe("project file provider routes", () => {
  it("lists live provider branches for provider-backed projects", async () => {
    const admin = projectFixture.createWorkosIdentityWithRole("admin");
    const headers = await projectFixture.authHeadersFor(admin);
    const organizationId = globalThis.__testApiAuthContext!.organization.localOrganizationId;
    const userId = globalThis.__testApiAuthContext!.user.localUserId;
    const externalProjectId = "902809";
    const projectId = encodeProviderProjectId({
      providerKind: "crowdin",
      externalProjectId,
    });

    await upsertOrganizationExternalTmsProviderCredential({
      organizationId,
      userId,
      role: "admin",
      providerKind: "crowdin",
      displayName: "Crowdin",
      secretMaterial: "crowdin-secret",
    });
    listTmsProviderLiveProjectBranchesMock.mockResolvedValue([
      { name: "main", title: "Main" },
      { name: "release/ios", title: null },
    ]);

    const response = await client.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].files.branches.$get(
      {
        param: {
          organizationSlug: admin.organization.slug ?? "missing-slug",
          projectId,
        },
      },
      { headers },
    );

    expect(response.status).toBe(200);
    const body = (await response.json()) as ProjectProviderBranchesResponse;
    expect(body).toEqual({
      branches: [
        { name: "main", title: "Main" },
        { name: "release/ios", title: null },
      ],
    });
    expect(listTmsProviderLiveProjectBranchesMock).toHaveBeenCalledTimes(1);
    expect(listTmsProviderLiveProjectBranchesMock).toHaveBeenCalledWith(
      organizationId,
      externalProjectId,
      { actorUserId: userId },
    );
  });

  it("lists the default main branch for native projects without calling the live provider", async () => {
    const { identity, project } = await projectFixture.createStoredProjectFixture();
    const headers = await projectFixture.authHeadersFor(identity);

    const response = await client.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].files.branches.$get(
      {
        param: {
          organizationSlug: identity.organization.slug ?? "missing-slug",
          projectId: project.id,
        },
      },
      { headers },
    );

    expect(response.status).toBe(200);
    const body = (await response.json()) as ProjectProviderBranchesResponse;
    expect(body).toEqual({ branches: [{ name: "main", title: null }] });
    expect(listTmsProviderLiveProjectBranchesMock).not.toHaveBeenCalled();
  });

  it("returns provider unavailable when a provider project has no active matching connection", async () => {
    const admin = projectFixture.createWorkosIdentityWithRole("admin");
    const headers = await projectFixture.authHeadersFor(admin);
    const projectId = encodeProviderProjectId({
      providerKind: "crowdin",
      externalProjectId: "902810",
    });

    const response = await client.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].files.branches.$get(
      {
        param: {
          organizationSlug: admin.organization.slug ?? "missing-slug",
          projectId,
        },
      },
      { headers },
    );

    expect(response.status).toBe(404);
    const body = (await response.json()) as { error: string; message: string };
    expect(body).toMatchObject({
      error: "no_active_tms_provider",
    });
    expect(listTmsProviderLiveProjectBranchesMock).not.toHaveBeenCalled();
  });

  it("passes branch filters through when listing live provider project files", async () => {
    const admin = projectFixture.createWorkosIdentityWithRole("admin");
    const headers = await projectFixture.authHeadersFor(admin);
    const organizationId = globalThis.__testApiAuthContext!.organization.localOrganizationId;
    const userId = globalThis.__testApiAuthContext!.user.localUserId;
    const externalProjectId = "902811";
    const projectId = encodeProviderProjectId({
      providerKind: "crowdin",
      externalProjectId,
    });

    await upsertOrganizationExternalTmsProviderCredential({
      organizationId,
      userId,
      role: "admin",
      providerKind: "crowdin",
      displayName: "Crowdin",
      secretMaterial: "crowdin-secret",
    });
    listTmsProviderLiveFilesForProjectMock.mockResolvedValue([
      {
        origin: "provider",
        sourcePath: "/strings/en.json",
        sourceHash: null,
        commitSha: null,
        workflowRunId: null,
        uploadedAt: "2026-07-04T00:00:00.000Z",
        storedFileId: null,
        metadata: {},
        filename: "en.json",
        byteSize: null,
        provider: {
          kind: "crowdin",
          resourceType: "file",
          externalProjectId,
          externalResourceId: "file-123",
          externalUrl: null,
          syncState: "synced",
          sourceLocale: "en",
          targetLocales: ["fr"],
          localeReadiness: {},
          revision: null,
          format: null,
          lastSyncedAt: null,
        },
        latestJob: null,
      },
    ]);

    const response = await client.api.orgs[":organizationSlug"].projects[":projectId"].files.$get(
      {
        param: {
          organizationSlug: admin.organization.slug ?? "missing-slug",
          projectId,
        },
        query: {
          branch: "release/ios",
          limit: "25",
        },
      },
      { headers },
    );

    expect(response.status).toBe(200);
    const body = (await response.json()) as ProjectFilesResponse;
    expect(body.files).toHaveLength(1);
    expect(body.files[0]).toMatchObject({
      origin: "provider",
      sourcePath: "/strings/en.json",
      provider: {
        kind: "crowdin",
        externalProjectId,
        externalResourceId: "file-123",
      },
    });
    expect(listTmsProviderLiveFilesForProjectMock).toHaveBeenCalledTimes(1);
    expect(listTmsProviderLiveFilesForProjectMock).toHaveBeenCalledWith(
      organizationId,
      externalProjectId,
      { limit: 25, branch: "release/ios", actorUserId: userId },
    );
  });

  it("searches and pages native repository source paths on the server", async () => {
    const { identity, organization, project } = await projectFixture.createStoredProjectFixture();
    const headers = await projectFixture.authHeadersFor(identity);
    const sourcePaths = ["locales/aaa.json", "locales/bbb.json", "locales/zzz-late.json"];

    for (const sourcePath of sourcePaths) {
      const storedFile = await insertStoredSourceFile({
        organizationId: organization.id,
        projectId: project.id,
        filename: sourcePath.split("/").at(-1),
        contentType: "application/json",
        sourceKind: "repository_file",
        metadata: { sourcePath, sourceHash: `hash-${sourcePath}` },
      });
      const version = await ensureRepositorySourceFileVersionForStoredFile({
        db,
        fileId: storedFile.id,
        organizationId: organization.id,
        projectId: project.id,
      });
      if (!version) {
        throw new Error(`expected repository source file version for ${sourcePath}`);
      }
    }

    const searchResponse = await client.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].files.$get(
      {
        param: {
          organizationSlug: identity.organization.slug ?? "missing-slug",
          projectId: project.id,
        },
        query: {
          limit: "2",
          origin: "repository",
          search: "zzz-late",
        },
      },
      { headers },
    );

    expect(searchResponse.status).toBe(200);
    const searchBody = (await searchResponse.json()) as ProjectFilesResponse;
    expect(searchBody.files.map((file) => file.sourcePath)).toEqual(["locales/zzz-late.json"]);

    const firstPageResponse = await client.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].files.$get(
      {
        param: {
          organizationSlug: identity.organization.slug ?? "missing-slug",
          projectId: project.id,
        },
        query: {
          limit: "2",
          offset: 0,
          origin: "repository",
        },
      },
      { headers },
    );
    const secondPageResponse = await client.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].files.$get(
      {
        param: {
          organizationSlug: identity.organization.slug ?? "missing-slug",
          projectId: project.id,
        },
        query: {
          limit: "2",
          offset: 2,
          origin: "repository",
        },
      },
      { headers },
    );

    expect(firstPageResponse.status).toBe(200);
    expect(secondPageResponse.status).toBe(200);
    const firstPage = ((await firstPageResponse.json()) as ProjectFilesResponse).files.map(
      (file) => file.sourcePath,
    );
    const secondPage = ((await secondPageResponse.json()) as ProjectFilesResponse).files.map(
      (file) => file.sourcePath,
    );
    expect(firstPage).toEqual(["locales/aaa.json", "locales/bbb.json"]);
    expect(secondPage).toEqual(["locales/zzz-late.json"]);
  });
});

describe("project identifier uniqueness", () => {
  it("rejects an identifier already used by another project in the same organization", async () => {
    const owner = await projectFixture.createStoredProjectFixture();
    const team = await ensureDefaultWorkspaceTeam(owner.organization.id);
    const sharedPrefix = uniqueTestProjectIdentifier();

    await db
      .update(schema.projects)
      .set({ identifier: sharedPrefix })
      .where(eq(schema.projects.id, owner.project.id));

    const [otherProject] = await db
      .insert(schema.projects)
      .values({
        id: `project_${randomUUID()}`,
        identifier: uniqueTestProjectIdentifier(),
        organizationId: owner.organization.id,
        teamId: team.id,
        createdByUserId: owner.user.id,
        name: "Other Docs",
        description: "",
        translationContext: "",
        sourceLocale: "en-US",
        targetLocales: ["fr-FR"],
      })
      .returning();

    const response = await client.api.orgs[":organizationSlug"].projects[":projectId"].$patch(
      {
        param: {
          organizationSlug: owner.identity.organization.slug ?? "missing-slug",
          projectId: otherProject.id,
        },
        json: { identifier: sharedPrefix },
      },
      { headers: await projectFixture.authHeadersFor(owner.identity) },
    );

    expect(response.status).toBe(409);
    const body = (await response.json()) as { error: string };
    expect(body.error).toBe("identifier_taken");
  });

  it("allows the same identifier in a different organization", async () => {
    const owner = await projectFixture.createStoredProjectFixture();
    const other = await projectFixture.createStoredProjectFixture();
    const sharedPrefix = uniqueTestProjectIdentifier();

    await db
      .update(schema.projects)
      .set({ identifier: sharedPrefix })
      .where(eq(schema.projects.id, owner.project.id));

    const response = await client.api.orgs[":organizationSlug"].projects[":projectId"].$patch(
      {
        param: {
          organizationSlug: other.identity.organization.slug ?? "missing-slug",
          projectId: other.project.id,
        },
        json: { identifier: sharedPrefix },
      },
      { headers: await projectFixture.authHeadersFor(other.identity) },
    );

    expect(response.status).toBe(200);
    const body = (await response.json()) as ProjectResponse;
    expect(body.project.identifier).toBe(sharedPrefix);
  });

  it("ignores stale metadata when renaming an external project identifier", async () => {
    const owner = await projectFixture.createStoredProjectFixture();
    const nextIdentifier = uniqueTestProjectIdentifier();

    await db
      .update(schema.projects)
      .set({
        source: "external_tms",
        name: "Provider Name",
        description: "Provider description",
        translationContext: "Provider context",
      })
      .where(eq(schema.projects.id, owner.project.id));

    const response = await client.api.orgs[":organizationSlug"].projects[":projectId"].$patch(
      {
        param: {
          organizationSlug: owner.identity.organization.slug ?? "missing-slug",
          projectId: owner.project.id,
        },
        json: {
          identifier: nextIdentifier,
          name: "Stale form name",
          description: "Stale description",
          translationContext: "Stale context",
        },
      },
      { headers: await projectFixture.authHeadersFor(owner.identity) },
    );

    expect(response.status).toBe(200);
    const body = (await response.json()) as ProjectResponse;
    expect(body.project).toMatchObject({
      identifier: nextIdentifier,
      name: "Provider Name",
      description: "Provider description",
      translationContext: "Provider context",
    });
  });
});

describe("native project default translation memory", () => {
  it("creates and attaches a default translation memory", async () => {
    const admin = projectFixture.createWorkosIdentityWithRole("admin");
    await projectFixture.authHeadersFor(admin);
    const team = await ensureDefaultWorkspaceTeam(
      globalThis.__testApiAuthContext!.organization.localOrganizationId,
    );

    const projectResponse = await projectFixture.createProjectViaApi(admin, {
      name: "Default TM Project",
      teamId: team.id,
      sourceLocale: "en-US",
      targetLocales: ["es-ES"],
    });

    expect(projectResponse.status).toBe(201);
    const project = ((await projectResponse.json()) as ProjectResponse).project;

    const attachments = await db
      .select({
        memoryId: schema.projectMemories.memoryId,
        priority: schema.projectMemories.priority,
      })
      .from(schema.projectMemories)
      .where(eq(schema.projectMemories.projectId, project.id));
    expect(attachments).toEqual([expect.objectContaining({ priority: 0 })]);

    const [memory] = await db
      .select({ name: schema.memories.name, source: schema.memories.source })
      .from(schema.memories)
      .where(eq(schema.memories.id, attachments[0]!.memoryId));
    expect(memory).toMatchObject({
      name: "Default TM Project",
      source: "native",
    });
  });
});

describe("project source locale updates", () => {
  it("locks the source locale once the project has content", async () => {
    const { identity, organization, project } = await projectFixture.createStoredProjectFixture();
    const headers = await projectFixture.authHeadersFor(identity);
    const organizationSlug = identity.organization.slug ?? "missing-slug";
    const projectApi = client.api.orgs[":organizationSlug"].projects[":projectId"];

    const beforeContent = await projectApi.$patch(
      { param: { organizationSlug, projectId: project.id }, json: { sourceLocale: "en-GB" } },
      { headers },
    );
    expect(beforeContent.status).toBe(200);

    await ensureRepositorySourceFile({
      organizationId: organization.id,
      projectId: project.id,
      sourcePath: "locales/en.json",
    });

    const locked = await projectApi.$patch(
      { param: { organizationSlug, projectId: project.id }, json: { sourceLocale: "en-US" } },
      { headers },
    );
    expect(locked.status).toBe(409);
    await expect(locked.json()).resolves.toMatchObject({ error: "source_locale_locked" });

    const unchanged = await projectApi.$patch(
      { param: { organizationSlug, projectId: project.id }, json: { sourceLocale: "en-GB" } },
      { headers },
    );
    expect(unchanged.status).toBe(200);

    const [stored] = await db
      .select({ sourceLocale: schema.projects.sourceLocale })
      .from(schema.projects)
      .where(eq(schema.projects.id, project.id));
    expect(stored?.sourceLocale).toBe("en-GB");
  });

  it("rejects changing source locale when attached glossaries use a different locale", async () => {
    const admin = projectFixture.createWorkosIdentityWithRole("admin");
    const headers = await projectFixture.authHeadersFor(admin);
    const organizationSlug = admin.organization.slug ?? "missing-slug";
    const team = await ensureDefaultWorkspaceTeam(
      globalThis.__testApiAuthContext!.organization.localOrganizationId,
    );

    const projectResponse = await projectFixture.createProjectViaApi(admin, {
      name: "Locale Guard Project",
      teamId: team.id,
      sourceLocale: "en-US",
      targetLocales: ["es-ES"],
    });
    expect(projectResponse.status).toBe(201);
    const project = ((await projectResponse.json()) as ProjectResponse).project;

    const glossaryResponse = await client.api.orgs[":organizationSlug"].glossaries.$post(
      {
        param: { organizationSlug },
        json: {
          name: "Locale Guard Glossary",
          sourceLocale: "en-US",
          projectIds: [project.id],
        },
      },
      { headers },
    );
    expect(glossaryResponse.status).toBe(201);

    const patchResponse = await client.api.orgs[":organizationSlug"].projects[":projectId"].$patch(
      {
        param: { organizationSlug, projectId: project.id },
        json: { sourceLocale: "fr-FR" },
      },
      { headers },
    );

    expect(patchResponse.status).toBe(400);
    await expect(patchResponse.json()).resolves.toMatchObject({
      error: "project_source_locale_attached_glossaries",
    });
  });
});

describe("project file message format", () => {
  it("returns auto by default and persists a later i18next setting", async () => {
    const { identity, organization, project } = await projectFixture.createStoredProjectFixture();
    const headers = await projectFixture.authHeadersFor(identity);
    await ensureRepositorySourceFile({
      organizationId: organization.id,
      projectId: project.id,
      sourcePath: "locales/en.json",
    });

    const messageFormatApi =
      client.api.orgs[":organizationSlug"].projects[":projectId"].files["message-format"];
    const getResponse = await messageFormatApi.$get(
      {
        param: {
          organizationSlug: identity.organization.slug ?? "missing-slug",
          projectId: project.id,
        },
        query: { sourcePath: "locales/en.json" },
      },
      { headers },
    );

    expect(getResponse.status).toBe(200);
    await expect(getResponse.json()).resolves.toEqual({
      messageFormat: "auto",
      placeholderPatterns: [],
      usesProjectPlaceholderPatterns: true,
      projectPlaceholderPatterns: [],
    });

    const versionsBefore = await db
      .select({ id: schema.repositorySourceFileVersions.id })
      .from(schema.repositorySourceFileVersions)
      .where(eq(schema.repositorySourceFileVersions.projectId, project.id));

    const patchResponse = await messageFormatApi.$patch(
      {
        param: {
          organizationSlug: identity.organization.slug ?? "missing-slug",
          projectId: project.id,
        },
        json: { sourcePath: "locales/en.json", messageFormat: "i18next" },
      },
      { headers },
    );

    expect(patchResponse.status).toBe(200);
    await expect(patchResponse.json()).resolves.toEqual({
      messageFormat: "i18next",
      placeholderPatterns: [],
      usesProjectPlaceholderPatterns: true,
      projectPlaceholderPatterns: [],
    });

    const reread = await messageFormatApi.$get(
      {
        param: {
          organizationSlug: identity.organization.slug ?? "missing-slug",
          projectId: project.id,
        },
        query: { sourcePath: "locales/en.json" },
      },
      { headers },
    );
    expect(reread.status).toBe(200);
    await expect(reread.json()).resolves.toEqual({
      messageFormat: "i18next",
      placeholderPatterns: [],
      usesProjectPlaceholderPatterns: true,
      projectPlaceholderPatterns: [],
    });

    const [row] = await db
      .select({ messageFormat: schema.repositorySourceFiles.messageFormat })
      .from(schema.repositorySourceFiles)
      .where(eq(schema.repositorySourceFiles.projectId, project.id));
    expect(row?.messageFormat).toBe("i18next");

    const versionsAfter = await db
      .select({ id: schema.repositorySourceFileVersions.id })
      .from(schema.repositorySourceFileVersions)
      .where(eq(schema.repositorySourceFileVersions.projectId, project.id));
    expect(versionsAfter).toHaveLength(versionsBefore.length);
  });

  it("saves custom placeholder patterns and keeps them when omitted", async () => {
    const { identity, organization, project } = await projectFixture.createStoredProjectFixture();
    const headers = await projectFixture.authHeadersFor(identity);
    await ensureRepositorySourceFile({
      organizationId: organization.id,
      projectId: project.id,
      sourcePath: "locales/en.json",
    });
    const messageFormatApi =
      client.api.orgs[":organizationSlug"].projects[":projectId"].files["message-format"];
    const param = {
      organizationSlug: identity.organization.slug ?? "missing-slug",
      projectId: project.id,
    };

    const saveResponse = await messageFormatApi.$patch(
      {
        param,
        json: {
          sourcePath: "locales/en.json",
          messageFormat: "auto",
          placeholderPatterns: ["\\[\\[\\w+\\]\\]", "", ":\\w+"],
        },
      },
      { headers },
    );
    expect(saveResponse.status).toBe(200);
    await expect(saveResponse.json()).resolves.toEqual({
      messageFormat: "auto",
      placeholderPatterns: ["\\[\\[\\w+\\]\\]", ":\\w+"],
      usesProjectPlaceholderPatterns: false,
      projectPlaceholderPatterns: [],
    });

    const keepResponse = await messageFormatApi.$patch(
      { param, json: { sourcePath: "locales/en.json", messageFormat: "icu" } },
      { headers },
    );
    expect(keepResponse.status).toBe(200);
    await expect(keepResponse.json()).resolves.toEqual({
      messageFormat: "icu",
      placeholderPatterns: ["\\[\\[\\w+\\]\\]", ":\\w+"],
      usesProjectPlaceholderPatterns: false,
      projectPlaceholderPatterns: [],
    });

    for (const pattern of ["[unclosed", "(?<=x)y", "a*"]) {
      const invalidResponse = await messageFormatApi.$patch(
        {
          param,
          json: {
            sourcePath: "locales/en.json",
            messageFormat: "auto",
            placeholderPatterns: [pattern],
          },
        },
        { headers },
      );
      expect(invalidResponse.status).toBe(400);
    }
  });

  it("uses the project's patterns until a file sets its own", async () => {
    const { identity, organization, project } = await projectFixture.createStoredProjectFixture();
    const headers = await projectFixture.authHeadersFor(identity);
    await ensureRepositorySourceFile({
      organizationId: organization.id,
      projectId: project.id,
      sourcePath: "locales/en.json",
    });
    const messageFormatApi =
      client.api.orgs[":organizationSlug"].projects[":projectId"].files["message-format"];
    const projectPatternsApi =
      client.api.orgs[":organizationSlug"].projects[":projectId"]["placeholder-patterns"];
    const param = {
      organizationSlug: identity.organization.slug ?? "missing-slug",
      projectId: project.id,
    };
    const tokenPattern = "⟦[A-Z]+\\d+⟧";
    const bracketPattern = "\\[\\[\\w+\\]\\]";
    const effectivePatterns = async () => {
      const [row] = await db
        .select({
          patterns: effectivePlaceholderPatternsSql(
            schema.repositorySourceFiles.placeholderPatterns,
            schema.repositorySourceFiles.projectId,
          ),
        })
        .from(schema.repositorySourceFiles)
        .where(eq(schema.repositorySourceFiles.projectId, project.id));
      return row?.patterns;
    };

    const emptyProject = await projectPatternsApi.$get({ param }, { headers });
    expect(emptyProject.status).toBe(200);
    await expect(emptyProject.json()).resolves.toEqual({ placeholderPatterns: [] });

    const setProject = await projectPatternsApi.$put(
      { param, json: { placeholderPatterns: [tokenPattern, "", tokenPattern] } },
      { headers },
    );
    expect(setProject.status).toBe(200);
    await expect(setProject.json()).resolves.toEqual({ placeholderPatterns: [tokenPattern] });

    const inherited = await messageFormatApi.$get(
      { param, query: { sourcePath: "locales/en.json" } },
      { headers },
    );
    await expect(inherited.json()).resolves.toEqual({
      messageFormat: "auto",
      placeholderPatterns: [tokenPattern],
      usesProjectPlaceholderPatterns: true,
      projectPlaceholderPatterns: [tokenPattern],
    });
    expect(await effectivePatterns()).toEqual([tokenPattern]);

    const override = await messageFormatApi.$patch(
      {
        param,
        json: {
          sourcePath: "locales/en.json",
          messageFormat: "auto",
          placeholderPatterns: [bracketPattern],
        },
      },
      { headers },
    );
    await expect(override.json()).resolves.toEqual({
      messageFormat: "auto",
      placeholderPatterns: [bracketPattern],
      usesProjectPlaceholderPatterns: false,
      projectPlaceholderPatterns: [tokenPattern],
    });

    // A project change leaves a file with its own patterns alone.
    await projectPatternsApi.$put(
      { param, json: { placeholderPatterns: [tokenPattern, ":\\w+"] } },
      { headers },
    );
    expect(await effectivePatterns()).toEqual([bracketPattern]);

    const turnedOff = await messageFormatApi.$patch(
      {
        param,
        json: { sourcePath: "locales/en.json", messageFormat: "auto", placeholderPatterns: [] },
      },
      { headers },
    );
    await expect(turnedOff.json()).resolves.toMatchObject({
      placeholderPatterns: [],
      usesProjectPlaceholderPatterns: false,
    });
    expect(await effectivePatterns()).toEqual([]);

    const reset = await messageFormatApi.$patch(
      {
        param,
        json: { sourcePath: "locales/en.json", messageFormat: "auto", placeholderPatterns: null },
      },
      { headers },
    );
    await expect(reset.json()).resolves.toEqual({
      messageFormat: "auto",
      placeholderPatterns: [tokenPattern, ":\\w+"],
      usesProjectPlaceholderPatterns: true,
      projectPlaceholderPatterns: [tokenPattern, ":\\w+"],
    });
    expect(await effectivePatterns()).toEqual([tokenPattern, ":\\w+"]);

    for (const pattern of ["[unclosed", "(?<=x)y", "a*", "x".repeat(201)]) {
      const invalid = await projectPatternsApi.$put(
        { param, json: { placeholderPatterns: [pattern] } },
        { headers },
      );
      expect(invalid.status).toBe(400);
    }
    const tooMany = await projectPatternsApi.$put(
      {
        param,
        json: { placeholderPatterns: Array.from({ length: 21 }, (_, index) => `x${index}`) },
      },
      { headers },
    );
    expect(tooMany.status).toBe(400);
  });

  it("lets translators read the setting but not change it", async () => {
    const owner = await projectFixture.createStoredProjectFixture();
    if (!owner.project.teamId) {
      throw new Error("expected project team");
    }
    await ensureRepositorySourceFile({
      organizationId: owner.organization.id,
      projectId: owner.project.id,
      sourcePath: "locales/en.json",
    });
    const translator = projectFixture.createWorkosIdentityForOrganization(
      owner.identity.organization,
      "translator",
    );
    await projectFixture.authHeadersFor(translator);
    const translatorAuth = globalThis.__testApiAuthContext;
    if (!translatorAuth) {
      throw new Error("expected translator auth context");
    }
    await db.insert(schema.teamMemberships).values({
      teamId: owner.project.teamId,
      userId: translatorAuth.user.localUserId,
      role: "member",
    });
    const headers = await projectFixture.authHeadersFor(translator);
    const messageFormatApi =
      client.api.orgs[":organizationSlug"].projects[":projectId"].files["message-format"];

    const getResponse = await messageFormatApi.$get(
      {
        param: {
          organizationSlug: translator.organization.slug ?? "missing-slug",
          projectId: owner.project.id,
        },
        query: { sourcePath: "locales/en.json" },
      },
      { headers },
    );
    expect(getResponse.status).toBe(200);
    await expect(getResponse.json()).resolves.toEqual({
      messageFormat: "auto",
      placeholderPatterns: [],
      usesProjectPlaceholderPatterns: true,
      projectPlaceholderPatterns: [],
    });

    const patchResponse = await messageFormatApi.$patch(
      {
        param: {
          organizationSlug: translator.organization.slug ?? "missing-slug",
          projectId: owner.project.id,
        },
        json: { sourcePath: "locales/en.json", messageFormat: "icu" },
      },
      { headers },
    );
    expect(patchResponse.status).toBe(403);
    await expect(patchResponse.json()).resolves.toMatchObject({ error: "forbidden" });

    const projectPatternsApi =
      client.api.orgs[":organizationSlug"].projects[":projectId"]["placeholder-patterns"];
    const projectParam = {
      organizationSlug: translator.organization.slug ?? "missing-slug",
      projectId: owner.project.id,
    };
    const projectRead = await projectPatternsApi.$get({ param: projectParam }, { headers });
    expect(projectRead.status).toBe(200);
    const projectWrite = await projectPatternsApi.$put(
      { param: projectParam, json: { placeholderPatterns: [":\\w+"] } },
      { headers },
    );
    expect(projectWrite.status).toBe(403);
  });

  it("rejects provider-backed projects and missing native files", async () => {
    const { identity, project } = await projectFixture.createStoredProjectFixture();
    const headers = await projectFixture.authHeadersFor(identity);
    const messageFormatApi =
      client.api.orgs[":organizationSlug"].projects[":projectId"].files["message-format"];
    const providerProjectId = encodeProviderProjectId({
      providerKind: "crowdin",
      externalProjectId: "902807",
    });

    const providerResponse = await messageFormatApi.$get(
      {
        param: {
          organizationSlug: identity.organization.slug ?? "missing-slug",
          projectId: providerProjectId,
        },
        query: { sourcePath: "locales/en.json" },
      },
      { headers },
    );
    expect(providerResponse.status).toBe(400);
    await expect(providerResponse.json()).resolves.toMatchObject({
      error: "message_format_not_supported",
    });

    const missingResponse = await messageFormatApi.$get(
      {
        param: {
          organizationSlug: identity.organization.slug ?? "missing-slug",
          projectId: project.id,
        },
        query: { sourcePath: "locales/missing.json" },
      },
      { headers },
    );
    expect(missingResponse.status).toBe(404);
    await expect(missingResponse.json()).resolves.toMatchObject({
      error: "source_file_not_found",
    });

    const organizationSlug = identity.organization.slug ?? "missing-slug";
    const invalidResponse = await app.request(
      `/api/orgs/${organizationSlug}/projects/${project.id}/files/message-format`,
      {
        method: "PATCH",
        headers: {
          ...headers,
          "content-type": "application/json",
        },
        body: JSON.stringify({ sourcePath: "locales/en.json", messageFormat: "gettext" }),
      },
    );
    expect(invalidResponse.status).toBe(400);
  });
});

describe("project file import settings", () => {
  it("returns defaults and persists HTML, JSON, and Excel filters", async () => {
    const { identity, organization, project } = await projectFixture.createStoredProjectFixture();
    const headers = await projectFixture.authHeadersFor(identity);
    await ensureRepositorySourceFile({
      organizationId: organization.id,
      projectId: project.id,
      sourcePath: "locales/en.json",
    });

    const importSettingsApi =
      client.api.orgs[":organizationSlug"].projects[":projectId"].files["import-settings"];
    const param = {
      organizationSlug: identity.organization.slug ?? "missing-slug",
      projectId: project.id,
    };

    const getResponse = await importSettingsApi.$get(
      { param, query: { sourcePath: "locales/en.json" } },
      { headers },
    );
    expect(getResponse.status).toBe(200);
    await expect(getResponse.json()).resolves.toMatchObject({
      kind: "json",
      importSettings: {
        json: { keyPaths: [], htmlSubfilter: false, icuSubfilter: false },
      },
    });

    const patchResponse = await importSettingsApi.$patch(
      {
        param,
        json: {
          sourcePath: "locales/en.json",
          importSettings: {
            html: { excludedElements: ["nav"], metaNames: [], icuSubfilter: true },
            json: {
              keyPaths: ["*.text"],
              excludeKeyPaths: ["debug.**"],
              contextFields: ["description"],
              characterLimitFields: ["maxLength"],
              htmlSubfilter: true,
              icuSubfilter: true,
            },
            excel: {
              firstLineContainsHeader: false,
              columns: { identifier: 0, source: 1, context: 2, maxLength: 3 },
            },
          },
        },
      },
      { headers },
    );
    expect(patchResponse.status).toBe(200);
    await expect(patchResponse.json()).resolves.toMatchObject({
      kind: "json",
      reingest: { queued: false, reason: "no_reconciled_version" },
      importSettings: {
        html: { excludedElements: ["nav"], icuSubfilter: true },
        json: {
          keyPaths: ["*.text"],
          excludeKeyPaths: ["debug.**"],
          contextFields: ["description"],
          characterLimitFields: ["maxLength"],
          htmlSubfilter: true,
          icuSubfilter: true,
        },
        excel: {
          firstLineContainsHeader: false,
          columns: { identifier: 0, source: 1, context: 2, maxLength: 3 },
        },
      },
    });

    const [row] = await db
      .select({ importSettings: schema.repositorySourceFiles.importSettings })
      .from(schema.repositorySourceFiles)
      .where(eq(schema.repositorySourceFiles.projectId, project.id));
    expect(row?.importSettings.json.keyPaths).toEqual(["*.text"]);
    expect(row?.importSettings.excel.firstLineContainsHeader).toBe(false);
  });

  it("rejects missing files and invalid tag names", async () => {
    const { identity, organization, project } = await projectFixture.createStoredProjectFixture();
    const headers = await projectFixture.authHeadersFor(identity);
    await ensureRepositorySourceFile({
      organizationId: organization.id,
      projectId: project.id,
      sourcePath: "locales/en.json",
    });
    const importSettingsApi =
      client.api.orgs[":organizationSlug"].projects[":projectId"].files["import-settings"];
    const param = {
      organizationSlug: identity.organization.slug ?? "missing-slug",
      projectId: project.id,
    };

    const missingResponse = await importSettingsApi.$get(
      { param, query: { sourcePath: "locales/missing.json" } },
      { headers },
    );
    expect(missingResponse.status).toBe(404);

    const organizationSlug = identity.organization.slug ?? "missing-slug";
    const invalidResponse = await app.request(
      `/api/orgs/${organizationSlug}/projects/${project.id}/files/import-settings`,
      {
        method: "PATCH",
        headers: {
          ...headers,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          sourcePath: "locales/en.json",
          importSettings: { html: { excludedElements: ["<script>"] } },
        }),
      },
    );
    expect(invalidResponse.status).toBe(400);
  });

  it("writes import settings onto the named version branch and leaves main alone", async () => {
    const { identity, organization, project } = await projectFixture.createStoredProjectFixture();
    const headers = await projectFixture.authHeadersFor(identity);
    const userId = globalThis.__testApiAuthContext!.user.localUserId;
    await projectBranchService.ensureDefaultBranch({
      organizationId: organization.id,
      projectId: project.id,
      createdByUserId: userId,
    });
    const created = await projectBranchService.create({
      organizationId: organization.id,
      projectId: project.id,
      createdByUserId: userId,
      name: "feature-checkout",
    });
    expect(created.ok).toBe(true);
    await ensureRepositorySourceFile({
      organizationId: organization.id,
      projectId: project.id,
      sourcePath: "locales/en.json",
    });
    await ensureRepositorySourceFile({
      organizationId: organization.id,
      projectId: project.id,
      sourcePath: "locales/en.json",
      branchName: "feature-checkout",
    });

    const importSettingsApi =
      client.api.orgs[":organizationSlug"].projects[":projectId"].files["import-settings"];
    const param = {
      organizationSlug: identity.organization.slug ?? "missing-slug",
      projectId: project.id,
    };
    const cloneSettings = {
      ...defaultRepositorySourceFileImportSettings(),
      json: {
        ...defaultRepositorySourceFileImportSettings().json,
        keyPaths: ["*.text"],
      },
    };

    const cloneResponse = await importSettingsApi.$patch(
      {
        param,
        json: {
          sourcePath: "locales/en.json",
          branch: "feature-checkout",
          importSettings: cloneSettings,
        },
      },
      { headers },
    );
    expect(cloneResponse.status).toBe(200);

    const rows = await db
      .select({
        branchName: schema.repositorySourceFiles.branchName,
        importSettings: schema.repositorySourceFiles.importSettings,
      })
      .from(schema.repositorySourceFiles)
      .where(eq(schema.repositorySourceFiles.projectId, project.id));
    const byBranch = Object.fromEntries(rows.map((row) => [row.branchName, row.importSettings]));
    expect(byBranch["feature-checkout"]?.json?.keyPaths).toEqual(["*.text"]);
    expect(byBranch.main?.json?.keyPaths ?? []).toEqual([]);

    const mainResponse = await importSettingsApi.$patch(
      {
        param,
        json: {
          sourcePath: "locales/en.json",
          importSettings: {
            ...defaultRepositorySourceFileImportSettings(),
            json: {
              ...defaultRepositorySourceFileImportSettings().json,
              keyPaths: ["*.main"],
            },
          },
        },
      },
      { headers },
    );
    expect(mainResponse.status).toBe(200);

    const afterMain = await db
      .select({
        branchName: schema.repositorySourceFiles.branchName,
        importSettings: schema.repositorySourceFiles.importSettings,
      })
      .from(schema.repositorySourceFiles)
      .where(eq(schema.repositorySourceFiles.projectId, project.id));
    const afterByBranch = Object.fromEntries(
      afterMain.map((row) => [row.branchName, row.importSettings]),
    );
    expect(afterByBranch.main?.json?.keyPaths).toEqual(["*.main"]);
    expect(afterByBranch["feature-checkout"]?.json?.keyPaths).toEqual(["*.text"]);
  });

  it("rejects import settings writes on a protected branch", async () => {
    const { identity, organization, project } = await projectFixture.createStoredProjectFixture();
    const headers = await projectFixture.authHeadersFor(identity);
    const userId = globalThis.__testApiAuthContext!.user.localUserId;
    await projectBranchService.ensureDefaultBranch({
      organizationId: organization.id,
      projectId: project.id,
      createdByUserId: userId,
    });
    const protectedBranch = await projectBranchService.update({
      projectId: project.id,
      name: "main",
      isProtected: true,
    });
    expect(protectedBranch.ok).toBe(true);
    await ensureRepositorySourceFile({
      organizationId: organization.id,
      projectId: project.id,
      sourcePath: "locales/en.json",
    });

    const response = await client.api.orgs[":organizationSlug"].projects[":projectId"].files[
      "import-settings"
    ].$patch(
      {
        param: {
          organizationSlug: identity.organization.slug ?? "missing-slug",
          projectId: project.id,
        },
        json: {
          sourcePath: "locales/en.json",
          importSettings: {
            ...defaultRepositorySourceFileImportSettings(),
            json: {
              ...defaultRepositorySourceFileImportSettings().json,
              keyPaths: ["*.text"],
            },
          },
        },
      },
      { headers },
    );
    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toMatchObject({ error: "protected_branch" });
  });
});

describe("project file segmentation branches", () => {
  it("writes segmentation onto the named version branch and leaves main alone", async () => {
    const { identity, organization, project } = await projectFixture.createStoredProjectFixture();
    const headers = await projectFixture.authHeadersFor(identity);
    const userId = globalThis.__testApiAuthContext!.user.localUserId;
    await projectBranchService.ensureDefaultBranch({
      organizationId: organization.id,
      projectId: project.id,
      createdByUserId: userId,
    });
    const created = await projectBranchService.create({
      organizationId: organization.id,
      projectId: project.id,
      createdByUserId: userId,
      name: "feature-checkout",
    });
    expect(created.ok).toBe(true);
    await ensureRepositorySourceFile({
      organizationId: organization.id,
      projectId: project.id,
      sourcePath: "locales/en.json",
    });
    await ensureRepositorySourceFile({
      organizationId: organization.id,
      projectId: project.id,
      sourcePath: "locales/en.json",
      branchName: "feature-checkout",
    });

    const segmentationApi =
      client.api.orgs[":organizationSlug"].projects[":projectId"].files.segmentation;
    const param = {
      organizationSlug: identity.organization.slug ?? "missing-slug",
      projectId: project.id,
    };
    const cloneSettings = {
      enabled: true,
      template: "markdown" as const,
      customSrxXml: null,
    };

    const cloneResponse = await segmentationApi.$patch(
      {
        param,
        json: {
          sourcePath: "locales/en.json",
          branch: "feature-checkout",
          segmentation: cloneSettings,
        },
      },
      { headers },
    );
    expect(cloneResponse.status).toBe(200);

    const rows = await db
      .select({
        branchName: schema.repositorySourceFiles.branchName,
        segmentationSettings: schema.repositorySourceFiles.segmentationSettings,
      })
      .from(schema.repositorySourceFiles)
      .where(eq(schema.repositorySourceFiles.projectId, project.id));
    const byBranch = Object.fromEntries(
      rows.map((row) => [row.branchName, row.segmentationSettings]),
    );
    expect(byBranch["feature-checkout"]).toMatchObject({ enabled: true, template: "markdown" });
    expect(byBranch.main?.enabled ?? false).toBe(false);

    const mainResponse = await segmentationApi.$patch(
      {
        param,
        json: {
          sourcePath: "locales/en.json",
          segmentation: { enabled: true, template: "html", customSrxXml: null },
        },
      },
      { headers },
    );
    expect(mainResponse.status).toBe(200);

    const afterMain = await db
      .select({
        branchName: schema.repositorySourceFiles.branchName,
        segmentationSettings: schema.repositorySourceFiles.segmentationSettings,
      })
      .from(schema.repositorySourceFiles)
      .where(eq(schema.repositorySourceFiles.projectId, project.id));
    const afterByBranch = Object.fromEntries(
      afterMain.map((row) => [row.branchName, row.segmentationSettings]),
    );
    expect(afterByBranch.main).toMatchObject({ enabled: true, template: "html" });
    expect(afterByBranch["feature-checkout"]).toMatchObject({
      enabled: true,
      template: "markdown",
    });
  });

  it("rejects segmentation writes on a protected branch", async () => {
    const { identity, organization, project } = await projectFixture.createStoredProjectFixture();
    const headers = await projectFixture.authHeadersFor(identity);
    const userId = globalThis.__testApiAuthContext!.user.localUserId;
    await projectBranchService.ensureDefaultBranch({
      organizationId: organization.id,
      projectId: project.id,
      createdByUserId: userId,
    });
    const protectedBranch = await projectBranchService.update({
      projectId: project.id,
      name: "main",
      isProtected: true,
    });
    expect(protectedBranch.ok).toBe(true);
    await ensureRepositorySourceFile({
      organizationId: organization.id,
      projectId: project.id,
      sourcePath: "locales/en.json",
    });

    const response = await client.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].files.segmentation.$patch(
      {
        param: {
          organizationSlug: identity.organization.slug ?? "missing-slug",
          projectId: project.id,
        },
        json: {
          sourcePath: "locales/en.json",
          segmentation: { enabled: true, template: "html", customSrxXml: null },
        },
      },
      { headers },
    );
    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toMatchObject({ error: "protected_branch" });
  });
});

describe("project file delete", () => {
  async function seedProjectWithFile() {
    const fixture = await projectFixture.createStoredProjectFixture();
    const headers = await projectFixture.authHeadersFor(fixture.identity);
    const userId = globalThis.__testApiAuthContext!.user.localUserId;
    await projectBranchService.ensureDefaultBranch({
      organizationId: fixture.organization.id,
      projectId: fixture.project.id,
      createdByUserId: userId,
    });
    await ensureRepositorySourceFile({
      organizationId: fixture.organization.id,
      projectId: fixture.project.id,
      sourcePath: "locales/en.json",
    });
    const param = {
      organizationSlug: fixture.identity.organization.slug ?? "missing-slug",
      projectId: fixture.project.id,
    };
    return { ...fixture, headers, userId, param };
  }

  async function branchesWithFile(projectId: string) {
    const rows = await db
      .select({ branchName: schema.repositorySourceFiles.branchName })
      .from(schema.repositorySourceFiles)
      .where(eq(schema.repositorySourceFiles.projectId, projectId));
    return rows.map((row) => row.branchName).sort();
  }

  it("deletes the file on the named branch and leaves other branches alone", async () => {
    const { organization, project, headers, userId, param } = await seedProjectWithFile();
    const created = await projectBranchService.create({
      organizationId: organization.id,
      projectId: project.id,
      createdByUserId: userId,
      name: "feature-checkout",
    });
    expect(created.ok).toBe(true);
    await ensureRepositorySourceFile({
      organizationId: organization.id,
      projectId: project.id,
      sourcePath: "locales/en.json",
      branchName: "feature-checkout",
    });

    const response = await client.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].files.$delete(
      { param, query: { sourcePath: "locales/en.json", branch: "feature-checkout" } },
      { headers },
    );

    expect(response.status).toBe(204);
    expect(await branchesWithFile(project.id)).toEqual(["main"]);
  });

  it("deletes the file on the default branch when no branch is given", async () => {
    const { project, headers, param } = await seedProjectWithFile();

    const response = await client.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].files.$delete({ param, query: { sourcePath: "locales/en.json" } }, { headers });

    expect(response.status).toBe(204);
    expect(await branchesWithFile(project.id)).toEqual([]);
  });

  it("returns 404 for a path that is not in the project", async () => {
    const { project, headers, param } = await seedProjectWithFile();

    const response = await client.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].files.$delete({ param, query: { sourcePath: "locales/missing.json" } }, { headers });

    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toMatchObject({ error: "source_file_not_found" });
    expect(await branchesWithFile(project.id)).toEqual(["main"]);
  });

  it("rejects deletes on a protected branch", async () => {
    const { project, headers, param } = await seedProjectWithFile();
    const protectedBranch = await projectBranchService.update({
      projectId: project.id,
      name: "main",
      isProtected: true,
    });
    expect(protectedBranch.ok).toBe(true);

    const response = await client.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].files.$delete({ param, query: { sourcePath: "locales/en.json" } }, { headers });

    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toMatchObject({ error: "protected_branch" });
    expect(await branchesWithFile(project.id)).toEqual(["main"]);
  });
});

describe("project file message format branches", () => {
  it("does not copy a message format change onto a clone of the same path", async () => {
    const { identity, organization, project } = await projectFixture.createStoredProjectFixture();
    const headers = await projectFixture.authHeadersFor(identity);
    const userId = globalThis.__testApiAuthContext!.user.localUserId;
    await projectBranchService.ensureDefaultBranch({
      organizationId: organization.id,
      projectId: project.id,
      createdByUserId: userId,
    });
    const created = await projectBranchService.create({
      organizationId: organization.id,
      projectId: project.id,
      createdByUserId: userId,
      name: "feature-checkout",
    });
    expect(created.ok).toBe(true);
    await ensureRepositorySourceFile({
      organizationId: organization.id,
      projectId: project.id,
      sourcePath: "locales/en.json",
    });
    await ensureRepositorySourceFile({
      organizationId: organization.id,
      projectId: project.id,
      sourcePath: "locales/en.json",
      branchName: "feature-checkout",
    });

    const messageFormatApi =
      client.api.orgs[":organizationSlug"].projects[":projectId"].files["message-format"];
    const param = {
      organizationSlug: identity.organization.slug ?? "missing-slug",
      projectId: project.id,
    };

    const response = await messageFormatApi.$patch(
      { param, json: { sourcePath: "locales/en.json", messageFormat: "icu" } },
      { headers },
    );
    expect(response.status).toBe(200);

    const rows = await db
      .select({
        branchName: schema.repositorySourceFiles.branchName,
        messageFormat: schema.repositorySourceFiles.messageFormat,
      })
      .from(schema.repositorySourceFiles)
      .where(eq(schema.repositorySourceFiles.projectId, project.id));
    const byBranch = Object.fromEntries(rows.map((row) => [row.branchName, row.messageFormat]));
    expect(byBranch.main).toBe("icu");
    expect(byBranch["feature-checkout"]).toBe("auto");

    const cloneResponse = await messageFormatApi.$patch(
      {
        param,
        json: {
          sourcePath: "locales/en.json",
          branch: "feature-checkout",
          messageFormat: "i18next",
        },
      },
      { headers },
    );
    expect(cloneResponse.status).toBe(200);

    const afterClone = await db
      .select({
        branchName: schema.repositorySourceFiles.branchName,
        messageFormat: schema.repositorySourceFiles.messageFormat,
      })
      .from(schema.repositorySourceFiles)
      .where(eq(schema.repositorySourceFiles.projectId, project.id));
    const afterByBranch = Object.fromEntries(
      afterClone.map((row) => [row.branchName, row.messageFormat]),
    );
    expect(afterByBranch.main).toBe("icu");
    expect(afterByBranch["feature-checkout"]).toBe("i18next");
  });
});

describe("project CAT labels route", () => {
  it("returns distinct native key tags as CAT labels", async () => {
    const { identity, organization, project } = await projectFixture.createStoredProjectFixture();
    const headers = await projectFixture.authHeadersFor(identity);
    const [sourceFile] = await db
      .insert(schema.repositorySourceFiles)
      .values({ organizationId: organization.id, projectId: project.id, sourcePath: "en.json" })
      .returning({ id: schema.repositorySourceFiles.id });
    await db.insert(schema.projectTranslationKeys).values([
      {
        organizationId: organization.id,
        projectId: project.id,
        repositorySourceFileId: sourceFile!.id,
        key: "a",
        sourceText: "a",
        normalizedSourceText: "a",
        tags: ["checkout", "web"],
      },
      {
        organizationId: organization.id,
        projectId: project.id,
        repositorySourceFileId: sourceFile!.id,
        key: "b",
        sourceText: "b",
        normalizedSourceText: "b",
        tags: ["checkout"],
      },
    ]);
    const other = await projectFixture.createStoredProjectFixture();
    await db.insert(schema.projectTranslationKeys).values({
      organizationId: other.organization.id,
      projectId: other.project.id,
      key: "other",
      sourceText: "other",
      normalizedSourceText: "other",
      tags: ["foreign"],
    });

    const response = await client.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].files.detail.cat.labels.$get(
      {
        param: {
          organizationSlug: identity.organization.slug ?? "missing-slug",
          projectId: project.id,
        },
      },
      { headers },
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      labels: [
        { id: "checkout", title: "checkout" },
        { id: "web", title: "web" },
      ],
    });
    expect(getTmsProviderLiveCatLabelsMock).not.toHaveBeenCalled();
  });

  it("returns not found for a native project the actor cannot see", async () => {
    const identity = projectFixture.createWorkosIdentityWithRole("admin");
    const headers = await projectFixture.authHeadersFor(identity);

    const response = await client.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].files.detail.cat.labels.$get(
      {
        param: {
          organizationSlug: identity.organization.slug ?? "missing-slug",
          projectId: `project_${randomUUID()}`,
        },
      },
      { headers },
    );

    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toMatchObject({ error: "project_not_found" });
  });

  it("returns Crowdin labels for a live provider project", async () => {
    const admin = projectFixture.createWorkosIdentityWithRole("admin");
    const headers = await projectFixture.authHeadersFor(admin);
    const organizationId = globalThis.__testApiAuthContext!.organization.localOrganizationId;
    const userId = globalThis.__testApiAuthContext!.user.localUserId;
    const externalProjectId = "902812";
    const projectId = encodeProviderProjectId({
      providerKind: "crowdin",
      externalProjectId,
    });
    await upsertOrganizationExternalTmsProviderCredential({
      organizationId,
      userId,
      role: "admin",
      providerKind: "crowdin",
      displayName: "Crowdin",
      secretMaterial: "crowdin-secret",
    });
    getTmsProviderLiveCatLabelsMock.mockResolvedValue([
      { id: "3", title: "checkout" },
      { id: "4", title: "release" },
    ]);

    const response = await client.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].files.detail.cat.labels.$get(
      {
        param: {
          organizationSlug: admin.organization.slug ?? "missing-slug",
          projectId,
        },
      },
      { headers },
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      labels: [
        { id: "3", title: "checkout" },
        { id: "4", title: "release" },
      ],
    });
    expect(getTmsProviderLiveCatLabelsMock).toHaveBeenCalledWith(
      organizationId,
      externalProjectId,
      {
        actorUserId: userId,
      },
    );
  });

  it("maps Crowdin label lookup failures through the live TMS error envelope", async () => {
    const admin = projectFixture.createWorkosIdentityWithRole("admin");
    const headers = await projectFixture.authHeadersFor(admin);
    const organizationId = globalThis.__testApiAuthContext!.organization.localOrganizationId;
    const userId = globalThis.__testApiAuthContext!.user.localUserId;
    const externalProjectId = "not-a-number";
    const projectId = encodeProviderProjectId({
      providerKind: "crowdin",
      externalProjectId,
    });
    await upsertOrganizationExternalTmsProviderCredential({
      organizationId,
      userId,
      role: "admin",
      providerKind: "crowdin",
      displayName: "Crowdin",
      secretMaterial: "crowdin-secret",
    });
    getTmsProviderLiveCatLabelsMock.mockRejectedValue(
      new TmsProviderLiveError(
        "invalid_crowdin_project_or_file_id",
        "Crowdin project identifier is invalid.",
      ),
    );

    const response = await client.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].files.detail.cat.labels.$get(
      {
        param: {
          organizationSlug: admin.organization.slug ?? "missing-slug",
          projectId,
        },
      },
      { headers },
    );

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({
      error: "invalid_crowdin_project_or_file_id",
    });
  });

  it("returns provider unavailable when a live project has no matching connection", async () => {
    const admin = projectFixture.createWorkosIdentityWithRole("admin");
    const headers = await projectFixture.authHeadersFor(admin);
    const projectId = encodeProviderProjectId({
      providerKind: "crowdin",
      externalProjectId: "902813",
    });

    const response = await client.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].files.detail.cat.labels.$get(
      {
        param: {
          organizationSlug: admin.organization.slug ?? "missing-slug",
          projectId,
        },
      },
      { headers },
    );

    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toMatchObject({ error: "no_active_tms_provider" });
    expect(getTmsProviderLiveCatLabelsMock).not.toHaveBeenCalled();
  });
});
