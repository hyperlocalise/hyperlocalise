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
import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";

import { createApp } from "@/api/app";
import { createApiKeyTestFixture } from "@/api/routes/api-key/api-key.fixture";
import { createAuthTestFixture } from "@/api/test-auth.fixture";
import { db, schema } from "@/lib/database/client";
import type { OrganizationMembershipRole } from "@/lib/database/types";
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

const authFixture = createAuthTestFixture();
const apiKeyFixture = createApiKeyTestFixture();

const DOCUMENT = {
  sanityProjectId: "abc123",
  dataset: "production",
  documentId: "doc-id",
  documentType: "article",
};
const LOCALE = "fr-FR";

beforeAll(async () => {
  await db.$client.query("select 1");
});

afterEach(async () => {
  await authFixture.cleanup();
});

async function setup(role: OrganizationMembershipRole) {
  const { organization, user } = await authFixture.createLocalWorkosIdentity(
    authFixture.createWorkosIdentityWithRole("admin"),
  );
  const organizationId = organization.id;
  const team = await ensureDefaultWorkspaceTeam(organizationId);
  await ensureDefaultWorkspaceTeamMembership({ organizationId, userId: user.id });
  const { plainKey } = await apiKeyFixture.insertApiKey({
    organizationId,
    name: "Studio key",
    createdByUserId: user.id,
    permissions: ["files:read", "files:write", "jobs:read", "jobs:write"],
  });
  const projectId = `project_${randomUUID()}`;
  await db.insert(schema.projects).values({
    id: projectId,
    organizationId,
    teamId: team.id,
    createdByUserId: user.id,
    name: "Website",
    description: "",
    translationContext: "",
    sourceLocale: "en-US",
    targetLocales: [LOCALE],
  });
  await projectBranchService.ensureDefaultBranch({
    organizationId,
    projectId,
    createdByUserId: user.id,
  });

  const app = createApp({ fileStorageAdapter: createMemoryFileStorageAdapter() });
  const post = (path: string, body: unknown) =>
    app.request(`http://localhost/api/integrations/sanity${path}`, {
      method: "POST",
      headers: { "X-Hyperlocalise-Api-Key": plainKey, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  const segments = (text: string) => [
    {
      key: "sanity.k.title",
      documentId: DOCUMENT.documentId,
      documentType: DOCUMENT.documentType,
      text,
    },
  ];
  const useRole = (next: OrganizationMembershipRole) =>
    db
      .update(schema.organizationMemberships)
      .set({ role: next })
      .where(eq(schema.organizationMemberships.userId, user.id));
  const collect = (text: string) =>
    post("/collect", { projectId, ...DOCUMENT, segments: segments(text) });

  return {
    collect,
    /** Collects the document as an admin, then goes back to the role under test. */
    collectAsAdmin: async (text: string) => {
      await useRole("admin");
      expect((await collect(text)).status).toBe(201);
      await useRole(role);
    },
    translate: (text: string) =>
      post("/jobs", {
        projectId,
        targetLocales: [LOCALE],
        generate: false,
        documents: [{ ...DOCUMENT, segments: segments(text) }],
      }),
    sourceFileCount: () =>
      db.$count(schema.storedFiles, eq(schema.storedFiles.projectId, projectId)),
    jobCount: () => db.$count(schema.jobs, eq(schema.jobs.projectId, projectId)),
    applyRole: () => useRole(role),
  };
}

async function expectForbidden(response: Response) {
  expect(response.status).toBe(403);
  await expect(response.json()).resolves.toMatchObject({ error: "source_upload_forbidden" });
}

describe("Sanity plugin source text by the role of the key's owner", () => {
  it.each(["translator", "reviewer"] as const)(
    "refuses new and changed source text from the role %s",
    async (role) => {
      const studio = await setup(role);
      await studio.applyRole();
      await expectForbidden(await studio.collect("Hello"));
      await expectForbidden(await studio.translate("Hello"));
      expect(await studio.sourceFileCount()).toBe(0);

      await studio.collectAsAdmin("Hello");
      await expectForbidden(await studio.collect("Changed"));
      await expectForbidden(await studio.translate("Changed"));
      expect(await studio.sourceFileCount()).toBe(1);
      expect(await studio.jobCount()).toBe(0);
    },
  );

  it.each(["translator", "reviewer"] as const)(
    "lets the role %s translate a collected document whose text is unchanged",
    async (role) => {
      const studio = await setup(role);
      await studio.collectAsAdmin("Hello");
      expect((await studio.translate("Hello")).status).toBe(201);
      expect(await studio.sourceFileCount()).toBe(1);
      expect(await studio.jobCount()).toBe(1);
    },
  );

  it.each(["developer", "localization_manager", "admin"] as const)(
    "saves source text from the role %s",
    async (role) => {
      const studio = await setup(role);
      await studio.applyRole();
      expect((await studio.collect("Hello")).status).toBe(201);
      expect((await studio.translate("Changed")).status).toBe(201);
      expect(await studio.sourceFileCount()).toBe(2);
    },
  );
});
