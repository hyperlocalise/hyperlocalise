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

import { createProjectTestFixture } from "@/api/routes/project/project.fixture";
import { db, schema } from "@/lib/database/client";

import { executeContentfulAutomation } from "./automation-executor";

const { loadGenerator } = vi.hoisted(() => ({ loadGenerator: vi.fn() }));

vi.mock("./connections", () => ({
  loadContentfulConnectionWithToken: async () => ({ connection: { enabled: true }, token: "t" }),
}));
vi.mock("@/lib/translation/generation", () => ({
  loadOrganizationTranslationGenerator: loadGenerator,
}));

const fixture = createProjectTestFixture();

afterEach(async () => {
  await fixture.cleanup();
});

/** Runs an automation on a project that delivers after two reviews, up to its first AI call. */
async function run(writeDrafts: boolean) {
  loadGenerator.mockReset().mockResolvedValue({ ok: false, message: "reached_the_ai_provider" });
  const { organization, project, user } = await fixture.createStoredProjectFixture();
  await db
    .update(schema.projects)
    .set({ deliveryRequirement: "two_reviews" })
    .where(eq(schema.projects.id, project!.id));
  const [connection] = await db
    .insert(schema.contentfulConnections)
    .values({
      organizationId: organization.id,
      createdByUserId: user.id,
      displayName: "Help center",
      spaceId: `space-${randomUUID()}`,
      environmentId: "master",
      contentTypeIds: ["article"],
      fieldConfig: { fieldMode: "auto" },
      encryptionAlgorithm: "aes-256-gcm",
      ciphertext: "ciphertext",
      iv: "iv",
      authTag: "auth-tag",
      maskedTokenSuffix: "token",
    })
    .returning();
  const [created] = await db
    .insert(schema.contentfulTranslationRuns)
    .values({
      organizationId: organization.id,
      connectionId: connection!.id,
      projectId: project!.id,
      entryId: "entry-1",
      sourceLocale: "en-US",
      targetLocales: ["fr-FR"],
      writeDrafts,
    })
    .returning();
  await executeContentfulAutomation(
    {
      contentfulTranslationRunId: created!.id,
      workspaceAutomationRunId: randomUUID(),
      organizationId: organization.id,
    },
    { manageWorkspaceRunStatus: false },
  );
  const [finished] = await db
    .select({
      status: schema.contentfulTranslationRuns.status,
      error: schema.contentfulTranslationRuns.error,
    })
    .from(schema.contentfulTranslationRuns)
    .where(eq(schema.contentfulTranslationRuns.id, created!.id));
  return finished;
}

describe("Contentful automation on a project that delivers after reviews", () => {
  it("writes no new text into Contentful", async () => {
    expect(await run(true)).toEqual({
      status: "failed",
      error: { message: "contentful_project_delivers_after_review" },
    });
    expect(loadGenerator).not.toHaveBeenCalled();
  });

  it("still checks an entry when it writes nothing back", async () => {
    expect(await run(false)).toEqual({
      status: "failed",
      error: { message: "reached_the_ai_provider" },
    });
  });
});
