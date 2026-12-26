/*
 * Copyright (c) 2026 Hyperlocalise Pty Ltd
 *
 * Use of this software is governed by the Business Source License 1.1
 * included in this application's LICENSE file.
 *
 * Change Date: Four years after publication of the applicable version.
 *
 * On the Change Date, in accordance with the Business Source License, use
    10| * of this software will be governed by the GNU General Public License
 * Version 2.0 or later.
 */
import "dotenv/config";

import { randomUUID } from "node:crypto";

import { afterEach, beforeAll, describe, expect, it } from "vite-plus/test";

import { createApp } from "@/api/app";
import { createAuthTestFixture } from "@/api/test-auth.fixture";
import { db, schema } from "@/lib/database/client";
import { env } from "@/lib/env";
import {
  GO_SVC_SERVICE_TOKEN_HEADER,
  mintGoSvcServiceToken,
} from "@/lib/go-svc/go-svc-service-token";
import { uniqueTestProjectIdentifier } from "@/lib/projects/issue-identifier/test-project-identifier";
import { ensureDefaultWorkspaceTeam } from "@/lib/teams/default-workspace-team";

const fixture = createAuthTestFixture();

function serviceHeaders() {
  const password = env.WORKOS_COOKIE_PASSWORD;
  if (!password) {
    throw new Error("WORKOS_COOKIE_PASSWORD is required for internal iris route tests");
  }
  return {
    "content-type": "application/json",
    [GO_SVC_SERVICE_TOKEN_HEADER]: mintGoSvcServiceToken(password),
  };
}

const app = createApp();

async function postAction(
  action: string,
  payload: Record<string, unknown>,
  headers = serviceHeaders(),
) {
  return app.request("/api/internal/iris/project-action", {
    method: "POST",
    headers,
    body: JSON.stringify({ action, payload }),
  });
}

async function seedNativeProject(identity = fixture.createWorkosIdentity()) {
  const created = await fixture.createLocalWorkosIdentity(identity);
  const { organization, user } = created;
  const team = await ensureDefaultWorkspaceTeam(organization.id);
  const [project] = await db
    .insert(schema.projects)
    .values({
      id: `project_${randomUUID()}`,
      identifier: uniqueTestProjectIdentifier(),
      organizationId: organization.id,
      teamId: team.id,
      createdByUserId: user.id,
      name: "Iris native",
      description: "",
      translationContext: "",
      source: "native",
      sourceLocale: "en-US",
      targetLocales: ["fr-FR"],
    })
    .returning();
  return { ...created, project: project! };
}

async function seedOtherTeamProject(organizationId: string, createdByUserId: string) {
  const [team] = await db
    .insert(schema.teams)
    .values({
      organizationId,
      slug: `other-${randomUUID().slice(0, 8)}`,
      name: "Other team",
    })
    .returning();
  const [project] = await db
    .insert(schema.projects)
    .values({
      id: `project_${randomUUID()}`,
      identifier: uniqueTestProjectIdentifier(),
      organizationId,
      teamId: team!.id,
      createdByUserId,
      name: "Other team project",
      description: "",
      translationContext: "",
      source: "native",
      sourceLocale: "en-US",
      targetLocales: ["fr-FR"],
    })
    .returning();
  return { team: team!, project: project! };
}

describe("internal iris project-action route", () => {
  beforeAll(async () => {
    await db.$client.query("select 1");
  });

  afterEach(async () => {
    await fixture.cleanup();
  });

  it("rejects requests without the go-svc service token", async () => {
    const response = await app.request("/api/internal/iris/project-action", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "upload_file", payload: {} }),
    });
    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toMatchObject({ error: "unauthorized" });
  });

  it("rejects a wrong service token", async () => {
    const response = await postAction(
      "upload_file",
      {},
      {
        "content-type": "application/json",
        [GO_SVC_SERVICE_TOKEN_HEADER]: "deadbeef",
      },
    );
    expect(response.status).toBe(401);
  });

  it("rejects a missing action or payload", async () => {
    const response = await app.request("/api/internal/iris/project-action", {
      method: "POST",
      headers: serviceHeaders(),
      body: JSON.stringify({ action: "upload_file" }),
    });
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({
      error: "invalid_request_body",
      message: "Invalid project action",
    });
  });

  it("rejects unknown actions and incomplete identity", async () => {
    const unknown = await postAction("explode", {
      organizationId: randomUUID(),
      userId: randomUUID(),
      projectId: `project_${randomUUID()}`,
    });
    expect(unknown.status).toBe(400);
    await expect(unknown.json()).resolves.toMatchObject({ error: "unknown_project_action" });

    const missing = await postAction("download_file", { organizationId: randomUUID() });
    expect(missing.status).toBe(400);
    await expect(missing.json()).resolves.toMatchObject({
      error: "invalid_request_body",
      message: "organization, user, and project are required",
    });
  });

  it.each([
    "job_action",
    "create_job",
    "qa_start",
    "import_queries",
    "upload_file",
    "import_translations",
    "translate_file",
    "file_settings_get",
    "file_settings_patch",
    "use_translation_as_source",
  ])("no longer runs %s, which go-svc does itself", async (action) => {
    const { organization, user, project } = await seedNativeProject();
    const response = await postAction(action, {
      organizationId: organization.id,
      userId: user.id,
      projectId: project.id,
    });
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({ error: "unknown_project_action" });
  });

  it("does not run an action against a project from another organization", async () => {
    const owned = await seedNativeProject();
    const other = await seedNativeProject();
    const response = await postAction("download_file", {
      organizationId: owned.organization.id,
      userId: owned.user.id,
      projectId: other.project.id,
      sourcePath: "app.json",
      locale: "fr-FR",
    });
    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toMatchObject({ error: "project_not_found" });
  });

  it("checks what a download names", async () => {
    const { organization, user, project } = await seedNativeProject();
    const identity = {
      organizationId: organization.id,
      userId: user.id,
      projectId: project.id,
    };

    const download = await postAction("download_file", { ...identity, sourcePath: "app.json" });
    expect(download.status).toBe(400);
    await expect(download.json()).resolves.toMatchObject({ error: "invalid_request_body" });
  });

  it("hides another team's native project from developers who cannot GET it", async () => {
    const admin = await seedNativeProject();
    const developer = await fixture.createLocalWorkosIdentity(
      fixture.createWorkosIdentityForOrganization(admin.identity.organization, "developer"),
    );
    await db.insert(schema.teamMemberships).values({
      teamId: admin.project.teamId!,
      userId: developer.user.id,
      role: "member",
    });
    const other = await seedOtherTeamProject(admin.organization.id, admin.user.id);

    const identity = {
      organizationId: admin.organization.id,
      userId: developer.user.id,
      projectId: other.project.id,
    };

    const download = await postAction("download_file", {
      ...identity,
      sourcePath: "app.json",
      locale: "fr-FR",
    });
    expect(download.status).toBe(404);
    await expect(download.json()).resolves.toMatchObject({ error: "project_not_found" });
  });

  describe("the model of a new job", () => {
    const managed = { source: "managed", provider: "openai", id: "gpt-5.4-mini" };

    async function seedCaller() {
      const { organization, user, project } = await seedNativeProject();
      return { organizationId: organization.id, userId: user.id, projectId: project.id };
    }

    it("lists the workspace's models without its keys", async () => {
      const caller = await seedCaller();
      await db.insert(schema.organizationLlmProviderCredentials).values({
        organizationId: caller.organizationId,
        provider: "openai",
        defaultModel: "gpt-5.4-mini",
        maskedApiKeySuffix: "1234",
        encryptionAlgorithm: "aes-256-gcm",
        ciphertext: "x",
        iv: "x",
        authTag: "x",
        keyVersion: 1,
        createdByUserId: caller.userId,
        updatedByUserId: caller.userId,
        lastValidatedAt: new Date(),
      });
      const response = await postAction("job_models_get", caller);
      expect(response.status).toBe(200);
      await expect(response.json()).resolves.toMatchObject({
        result: {
          canChangeModels: true,
          models: { canManage: false, connections: [{ provider: "openai" }] },
        },
      });
    });

    it("says how a job stores its model and who pays for it", async () => {
      const response = await postAction("job_model_pin", {
        ...(await seedCaller()),
        model: managed,
        targetLocales: ["fr-FR"],
      });
      expect(response.status).toBe(200);
      await expect(response.json()).resolves.toEqual({
        result: {
          source: "managed",
          metadata: {
            modelSource: "managed",
            modelProvider: "openai",
            modelId: "gpt-5.4-mini",
          },
        },
      });
    });

    it("refuses a model it doesn't know, and one whose key is gone", async () => {
      const caller = { ...(await seedCaller()), targetLocales: ["fr-FR"] };
      const unknown = await postAction("job_model_pin", {
        ...caller,
        model: { ...managed, id: "no-such-model" },
      });
      expect(unknown.status).toBe(400);
      await expect(unknown.json()).resolves.toMatchObject({ error: "invalid_job_model" });

      const withoutKey = await postAction("job_model_pin", {
        ...caller,
        model: { ...managed, source: "byok" },
      });
      expect(withoutKey.status).toBe(400);
      await expect(withoutKey.json()).resolves.toMatchObject({
        error: "translation_model_key_missing",
      });
    });

    it("estimates only jobs in the project's languages", async () => {
      const caller = await seedCaller();
      const parts = (targetLocales: string[]) => [
        {
          model: managed,
          jobs: [
            {
              type: "keys",
              keysInput: { sourceLocale: "en-US", targetLocales, keys: ["checkout.title"] },
            },
          ],
        },
      ];
      const estimate = await postAction("job_cost_estimate", {
        ...caller,
        parts: parts(["fr-FR"]),
      });
      expect(estimate.status).toBe(200);
      await expect(estimate.json()).resolves.toHaveProperty("result.estimate.languages");

      const elsewhere = await postAction("job_cost_estimate", {
        ...caller,
        parts: parts(["de-DE"]),
      });
      expect(elsewhere.status).toBe(400);
      const unreadable = await postAction("job_cost_estimate", caller);
      await expect(unreadable.json()).resolves.toMatchObject({
        error: "invalid_job_cost_estimate",
      });
    });
  });
});
