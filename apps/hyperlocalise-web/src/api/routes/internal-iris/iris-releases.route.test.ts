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

import { and, eq } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";

vi.mock("@/lib/activity-log/configuration-events", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/activity-log/configuration-events")>()),
  enqueueConfigurationActivity: vi.fn(async () => undefined),
}));

vi.mock("@/api/auth/workos-membership-reconcile", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/api/auth/workos-membership-reconcile")>()),
  reconcileWorkosMembershipsForUser: vi.fn(async () => ({ status: "skipped" })),
}));

import { createApp } from "@/api/app";
import { createProjectTestFixture } from "@/api/routes/project/project.fixture";
import { db, schema } from "@/lib/database/client";
import { env } from "@/lib/env";
import {
  GO_SVC_SERVICE_TOKEN_HEADER,
  mintGoSvcServiceToken,
} from "@/lib/go-svc/go-svc-service-token";

import { IRIS_ORGANIZATION_HEADER, IRIS_USER_HEADER } from "./iris-automation-assistant.route";

const app = createApp();
const fixture = createProjectTestFixture();

type Asker = { organizationId: string; userId: string; projectId: string };

function call(method: string, path: string, asker: Asker, body?: unknown, signed = true) {
  const headers = new Headers({
    "content-type": "application/json",
    [IRIS_ORGANIZATION_HEADER]: asker.organizationId,
    [IRIS_USER_HEADER]: asker.userId,
  });
  if (signed) {
    headers.set(GO_SVC_SERVICE_TOKEN_HEADER, mintGoSvcServiceToken(env.WORKOS_COOKIE_PASSWORD!));
  }
  return app.request(
    `/api/internal/iris/orgs/acme/projects/${asker.projectId}/ota-distributions${path}`,
    { method, headers, body: body === undefined ? undefined : JSON.stringify(body) },
  );
}

async function setUp(role: "admin" | "translator" = "admin"): Promise<Asker> {
  const { organization, project, user } = await fixture.createStoredProjectFixture();
  await db
    .update(schema.organizationMemberships)
    .set({ role })
    .where(
      and(
        eq(schema.organizationMemberships.organizationId, organization.id),
        eq(schema.organizationMemberships.userId, user.id),
      ),
    );
  return { organizationId: organization.id, userId: user.id, projectId: project!.id };
}

async function newDistribution({ organizationId, projectId }: Asker) {
  const [file] = await db
    .insert(schema.repositorySourceFiles)
    .values({ organizationId, projectId, sourcePath: "messages.json" })
    .returning();
  return { name: "Web", fileIds: [file!.id], locales: ["fr-FR"], format: "json" };
}

describe("internal iris releases", () => {
  beforeAll(async () => {
    await db.$client.query("select 1");
  });

  afterEach(async () => {
    vi.clearAllMocks();
    await fixture.cleanup();
  });

  it("sets up a distribution as the person go-svc names, and lists it", async () => {
    const admin = await setUp();
    const created = await call("POST", "", admin, await newDistribution(admin));
    expect(created.status).toBe(201);
    const { distribution } = (await created.json()) as { distribution: { id: string } };
    const [stored] = await db
      .select({ createdBy: schema.otaDistributions.createdByUserId })
      .from(schema.otaDistributions)
      .where(eq(schema.otaDistributions.id, distribution.id));
    expect(stored?.createdBy).toBe(admin.userId);

    const listed = await call("GET", "", admin);
    expect(listed.status).toBe(200);
    expect(await listed.json()).toMatchObject({ distributions: [{ id: distribution.id }] });
    expect((await call("GET", `/${distribution.id}/integration`, admin)).status).toBe(200);
  });

  it("goes by the role the person has now", async () => {
    const translator = await setUp("translator");
    const refused = await call("POST", "", translator, await newDistribution(translator));
    expect(refused.status).toBe(403);
  });

  it("refuses other people, other workspaces and calls without go-svc's token", async () => {
    const admin = await setUp();
    const elsewhere = await setUp();
    expect((await call("GET", "", { ...admin, userId: randomUUID() })).status).toBe(403);
    expect((await call("GET", "", { ...admin, projectId: elsewhere.projectId })).status).toBe(404);
    expect((await call("GET", "", { ...admin, userId: "someone" })).status).toBe(400);
    expect((await call("GET", "", admin, undefined, false)).status).toBe(401);
  });
});
