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

import { testClient } from "hono/testing";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { app } from "@/api/app";
import type { AppType } from "@/api/typed-app";
import { db, schema } from "@/lib/database/client";
import { encodeProviderProjectId } from "@/lib/providers/jobs/tms-provider-resource-id";

import { createProjectTestFixture } from "./project.fixture";

const {
  getTmsProviderConnectionMock,
  getTmsProviderLiveProjectMock,
  resolveApiAuthContextFromSessionMock,
  resolveWorkspaceKnowledgeFlagMock,
} = vi.hoisted(() => ({
  getTmsProviderConnectionMock: vi.fn(),
  getTmsProviderLiveProjectMock: vi.fn(),
  resolveApiAuthContextFromSessionMock: vi.fn(
    (options) =>
      globalThis.__resolveTestApiAuthContextFromSession?.(options) ??
      globalThis.__testApiAuthContext ??
      null,
  ),
  resolveWorkspaceKnowledgeFlagMock: vi.fn(),
}));

vi.mock("@/api/auth/workos-session", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/api/auth/workos-session")>();
  return { ...actual, resolveApiAuthContextFromSession: resolveApiAuthContextFromSessionMock };
});

vi.mock("@/lib/flags/workspace-flags", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/flags/workspace-flags")>();
  return { ...actual, resolveWorkspaceKnowledgeFlag: resolveWorkspaceKnowledgeFlagMock };
});

vi.mock("@/lib/providers/jobs/tms-provider-live", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/providers/jobs/tms-provider-live")>();
  return {
    ...actual,
    getTmsProviderConnection: getTmsProviderConnectionMock,
    getTmsProviderLiveProject: getTmsProviderLiveProjectMock,
  };
});

const client = testClient<AppType>(app);
const projectFixture = createProjectTestFixture();
const documentsRoute =
  client.api.orgs[":organizationSlug"].projects[":projectId"].files.detail.cat.guidance.documents;
const externalProjectId = "42";
const projectId = encodeProviderProjectId({ providerKind: "crowdin", externalProjectId });

async function signIn(role: "translator" | "member") {
  const identity = projectFixture.createWorkosIdentityWithRole(role);
  const headers = await projectFixture.authHeadersFor(identity);
  return {
    headers,
    organizationId: globalThis.__testApiAuthContext!.organization.localOrganizationId,
    organizationSlug: identity.organization.slug ?? "missing-slug",
  };
}

async function insertGuideline(organizationId: string, title: string, isGlobal: boolean) {
  const [document] = await db
    .insert(schema.guidelineDocuments)
    .values({
      organizationId,
      isGlobal,
      title,
      filename: "voice.md",
      contentType: "text/markdown",
      byteSize: 10,
      storageLocationId: "test",
      storageKey: `guidelines/${randomUUID()}`,
      content: `Text of ${title}`,
      status: "ready",
    })
    .returning({ id: schema.guidelineDocuments.id });
  return document!.id;
}

beforeAll(async () => {
  await db.$client.query("select 1");
});

beforeEach(() => {
  resolveWorkspaceKnowledgeFlagMock.mockResolvedValue(true);
  getTmsProviderConnectionMock.mockResolvedValue({ providerKind: "crowdin" });
  getTmsProviderLiveProjectMock.mockResolvedValue({
    id: projectId,
    name: "Live project",
    source: "external_tms",
    externalProviderKind: "crowdin",
    externalProjectId,
  });
});

afterEach(async () => {
  vi.clearAllMocks();
  await projectFixture.cleanup();
});

describe("guidelines in the editor of a project in another TMS", () => {
  it.each(["translator", "member"] as const)(
    "gives a %s the guidelines in scope and nothing else",
    async (role) => {
      const { headers, organizationId, organizationSlug } = await signIn(role);
      const globalId = await insertGuideline(organizationId, "Global", true);
      const otherId = await insertGuideline(organizationId, "Not for this project", false);

      const list = await documentsRoute.$get(
        { param: { organizationSlug, projectId } },
        { headers },
      );
      expect(list.status).toBe(200);
      const { guidelineDocuments } = (await list.json()) as {
        guidelineDocuments: { title: string; characterCount: number; content?: string }[];
      };
      expect(guidelineDocuments).toMatchObject([{ title: "Global", characterCount: 14 }]);
      expect(guidelineDocuments[0]).not.toHaveProperty("content");

      const read = (documentId: string) =>
        documentsRoute[":documentId"].$get(
          { param: { organizationSlug, projectId, documentId } },
          { headers },
        );
      const document = await read(globalId);
      expect(document.status).toBe(200);
      expect(await document.json()).toMatchObject({
        guidelineDocument: { title: "Global", content: "Text of Global" },
      });
      expect((await read(otherId)).status).toBe(404);
      expect((await read("not-an-id")).status).toBe(404);
    },
  );

  it("includes a guideline assigned to the project once it is saved here", async () => {
    const { headers, organizationId, organizationSlug } = await signIn("translator");
    // Project ids are unique across workspaces, so this one gets its own.
    const savedExternalId = randomUUID();
    const savedProjectId = encodeProviderProjectId({
      providerKind: "crowdin",
      externalProjectId: savedExternalId,
    });
    getTmsProviderLiveProjectMock.mockResolvedValue({ id: savedProjectId, name: "Saved" });
    await db.insert(schema.projects).values({
      id: savedProjectId,
      organizationId,
      name: "Saved",
      identifier: "SAVED",
      source: "external_tms",
      externalProviderKind: "crowdin",
      externalProjectId: savedExternalId,
    });
    const documentId = await insertGuideline(organizationId, "Assigned", false);
    await db
      .insert(schema.guidelineDocumentProjects)
      .values({ organizationId, documentId, projectId: savedProjectId });

    const list = await documentsRoute.$get(
      { param: { organizationSlug, projectId: savedProjectId } },
      { headers },
    );
    expect(await list.json()).toMatchObject({ guidelineDocuments: [{ title: "Assigned" }] });
  });

  it("refuses a project the person cannot open, a native one, and a plan without guidelines", async () => {
    const { headers, organizationId, organizationSlug } = await signIn("translator");
    await insertGuideline(organizationId, "Global", true);
    const list = (id: string) =>
      documentsRoute.$get({ param: { organizationSlug, projectId: id } }, { headers });

    expect((await list("project_native")).status).toBe(404);

    getTmsProviderLiveProjectMock.mockResolvedValueOnce(null);
    expect((await list(projectId)).status).toBe(404);

    getTmsProviderConnectionMock.mockResolvedValueOnce(null);
    expect((await list(projectId)).status).toBe(404);

    resolveWorkspaceKnowledgeFlagMock.mockResolvedValueOnce(false);
    expect((await list(projectId)).status).toBe(403);
  });
});
