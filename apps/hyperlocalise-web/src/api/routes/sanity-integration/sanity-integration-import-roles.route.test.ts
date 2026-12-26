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

vi.mock("@/lib/go-svc/go-svc-server-client", () => ({
  createGoSvcServerClient: () => ({
    qaReport: { validateSegment: vi.fn(async () => ({ checks: [] })) },
  }),
}));

import { createApp } from "@/api/app";
import { createApiKeyTestFixture } from "@/api/routes/api-key/api-key.fixture";
import { insertStoredSourceFile } from "@/api/routes/public-jobs/public-jobs.fixture";
import { createAuthTestFixture } from "@/api/test-auth.fixture";
import { db, schema } from "@/lib/database/client";
import type { OrganizationMembershipRole } from "@/lib/database/types";
import { createRepositorySourceFileVersion } from "@/lib/file-storage/records";
import { projectBranchService } from "@/lib/projects/branches/project-branch-service";
import { upsertProjectTranslationKeysFromEntries } from "@/lib/projects/translations/project-translation-service";
import {
  ensureDefaultWorkspaceTeam,
  ensureDefaultWorkspaceTeamMembership,
} from "@/lib/teams/default-workspace-team";

const authFixture = createAuthTestFixture();
const apiKeyFixture = createApiKeyTestFixture();

const SOURCE_PATH = "sanity-plugin/abc123/production/article/doc-id.json";
const KEY_PREFIX = "sanity.k.";
const LOCALE = "fr-FR";
const OTHER_LOCALE = "de-DE";
const SEEDED_KEYS = ["approved", "locked"] as const;
const ENTRIES = { open: "Ouvert", approved: "Remplacé", locked: "Changé", brand: "Hyperlocalise" };

beforeAll(async () => {
  await db.$client.query("select 1");
});

afterEach(async () => {
  await authFixture.cleanup();
});

/** A document collected from Sanity, with an approved and a locked translation in each language. */
async function setup(role: OrganizationMembershipRole) {
  const { organization, user } = await authFixture.createLocalWorkosIdentity(
    authFixture.createWorkosIdentityWithRole(role),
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
    targetLocales: [LOCALE, OTHER_LOCALE],
  });
  await projectBranchService.ensureDefaultBranch({
    organizationId,
    projectId,
    createdByUserId: user.id,
  });
  const storedFile = await insertStoredSourceFile({
    organizationId,
    projectId,
    filename: "doc-id.json",
    contentType: "application/json",
    sourceKind: "repository_file",
    metadata: {
      sourcePath: SOURCE_PATH,
      integration: "sanity-plugin",
      sanityProjectId: "abc123",
      sanityDataset: "production",
      sanityDocumentId: "doc-id",
    },
  });
  const version = await createRepositorySourceFileVersion({
    storedFile,
    sourcePath: SOURCE_PATH,
    branchName: "main",
  });
  await upsertProjectTranslationKeysFromEntries({
    organizationId,
    projectId,
    repositorySourceFileId: version.repositorySourceFileId,
    entries: Object.keys(ENTRIES).map((key) => ({
      key: `${KEY_PREFIX}${key}`,
      text: key === "brand" ? "Hyperlocalise" : `Source ${key}`,
      context: null,
    })),
  });
  const keys = await db
    .select({ id: schema.projectTranslationKeys.id, key: schema.projectTranslationKeys.key })
    .from(schema.projectTranslationKeys)
    .where(eq(schema.projectTranslationKeys.projectId, projectId));
  const keyId = (key: string) => keys.find((row) => row.key === `${KEY_PREFIX}${key}`)!.id;
  for (const targetLocale of [LOCALE, OTHER_LOCALE]) {
    await db.insert(schema.projectTranslations).values(
      SEEDED_KEYS.map((key) => ({
        organizationId,
        projectId,
        translationKeyId: keyId(key),
        targetLocale,
        text: `Old ${key}`,
        status: key === "approved" ? ("approved" as const) : ("needs_review" as const),
      })),
    );
    await db.insert(schema.projectContentEditorSegmentLocks).values({
      organizationId,
      projectId,
      targetLocale,
      externalStringId: keyId("locked"),
      lockedByUserId: user.id,
    });
  }

  return {
    projectId,
    importInto: (targetLocale: string) =>
      createApp().request("http://localhost/api/integrations/sanity/translations/import", {
        method: "POST",
        headers: { "X-Hyperlocalise-Api-Key": plainKey, "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId,
          sanityProjectId: "abc123",
          dataset: "production",
          documentId: "doc-id",
          documentType: "article",
          targetLocale,
          entries: Object.fromEntries(
            Object.entries(ENTRIES).map(([key, text]) => [`${KEY_PREFIX}${key}`, text]),
          ),
        }),
      }),
    /** Each saved translation of the language as `status: text`. */
    saved: async (targetLocale: string) => {
      const rows = await db
        .select({
          key: schema.projectTranslationKeys.key,
          text: schema.projectTranslations.text,
          status: schema.projectTranslations.status,
        })
        .from(schema.projectTranslations)
        .innerJoin(
          schema.projectTranslationKeys,
          eq(schema.projectTranslationKeys.id, schema.projectTranslations.translationKeyId),
        )
        .where(
          and(
            eq(schema.projectTranslations.projectId, projectId),
            eq(schema.projectTranslations.targetLocale, targetLocale),
          ),
        );
      return Object.fromEntries(
        rows.map((row) => [row.key.slice(KEY_PREFIX.length), `${row.status}: ${row.text}`]),
      );
    },
  };
}

const UNTOUCHED = { approved: "approved: Old approved", locked: "needs_review: Old locked" };
const MIRRORED = {
  open: "approved: Ouvert",
  approved: "approved: Remplacé",
  locked: "approved: Changé",
  brand: "approved: Hyperlocalise",
};

describe("Sanity plugin import by the role of the key's owner", () => {
  it("refuses a translator's key and saves nothing", async () => {
    const { importInto, saved } = await setup("translator");
    const response = await importInto(LOCALE);
    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toMatchObject({ error: "translation_import_forbidden" });
    expect(await saved(LOCALE)).toEqual(UNTOUCHED);
  });

  it("sends a developer's import to review and keeps approved and locked text", async () => {
    const { importInto, saved } = await setup("developer");
    const response = await importInto(LOCALE);
    expect(response.status).toBe(201);
    await expect(response.json()).resolves.toMatchObject({ matched: 4, imported: 2, skipped: 2 });
    expect(await saved(LOCALE)).toEqual({
      ...UNTOUCHED,
      open: "needs_review: Ouvert",
      brand: "needs_review: Hyperlocalise",
    });
  });

  it.each(["reviewer", "localization_manager", "admin"] as const)(
    "approves the import and replaces what was there for the role %s",
    async (role) => {
      const { importInto, saved } = await setup(role);
      const response = await importInto(LOCALE);
      expect(response.status).toBe(201);
      await expect(response.json()).resolves.toMatchObject({ matched: 4, imported: 4, skipped: 0 });
      expect(await saved(LOCALE)).toEqual(MIRRORED);
    },
  );

  it("refuses languages outside the owner's access", async () => {
    const { projectId, importInto, saved } = await setup("reviewer");
    await db
      .update(schema.projects)
      .set({ owningTeamLocales: [LOCALE] })
      .where(eq(schema.projects.id, projectId));

    const refused = await importInto(OTHER_LOCALE);
    expect(refused.status).toBe(403);
    await expect(refused.json()).resolves.toMatchObject({ error: "locale_forbidden" });
    expect(await saved(OTHER_LOCALE)).toEqual(UNTOUCHED);

    expect((await importInto(LOCALE)).status).toBe(201);
    expect(await saved(LOCALE)).toEqual(MIRRORED);
  });
});
