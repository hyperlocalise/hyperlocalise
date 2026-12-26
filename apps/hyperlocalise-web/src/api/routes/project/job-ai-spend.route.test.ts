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

import { testClient } from "hono/testing";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { app } from "@/api/app";
import type { AppType } from "@/api/typed-app";
import { db, schema } from "@/lib/database/client";

import { createProjectTestFixture } from "./project.fixture";

vi.mock("@/api/auth/workos-session", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/api/auth/workos-session")>()),
  resolveApiAuthContextFromSession: (options: never) =>
    globalThis.__resolveTestApiAuthContextFromSession?.(options) ??
    globalThis.__testApiAuthContext ??
    null,
}));

const client = testClient<AppType>(app);
const fixture = createProjectTestFixture();

type Charge = { amountUsd: string | null; credentialSource?: "gateway" | "byok" };

async function jobWith({
  models = [],
  metered = [],
  lara = [],
  estimatedAiCostUsd = null,
  asDeveloper = false,
}: {
  models?: Charge[];
  /** Models that the billing service charges, with what it has charged so far. */
  metered?: Array<string | null>;
  lara?: Array<string | null>;
  estimatedAiCostUsd?: string | null;
  asDeveloper?: boolean;
}) {
  const { identity, organization, project } = await fixture.createStoredProjectFixture();
  const jobId = `job_${randomUUID()}`;
  await db.insert(schema.jobs).values({
    id: jobId,
    organizationId: organization.id,
    projectId: project!.id,
    kind: "translation",
    status: "succeeded",
    inputPayload: {},
    estimatedAiCostUsd,
  });
  if (models.length > 0) {
    await db.insert(schema.usageEvents).values(
      models.map(({ amountUsd, credentialSource = "gateway" }) => ({
        organizationId: organization.id,
        jobId,
        featureId: "ai_tokens" as const,
        status: amountUsd ? ("tracking_succeeded" as const) : ("reserved" as const),
        operationKey: randomUUID(),
        amountUsd,
        credentialSource,
        source: "translation_job_complete",
      })),
    );
  }
  if (metered.length > 0) {
    const keys = metered.map((_, index) => `job:${jobId}:translation_jobs:ai_tokens:${index}`);
    await db.insert(schema.usageEvents).values(
      keys.map((operationKey) => ({
        organizationId: organization.id,
        jobId,
        featureId: "ai_tokens" as const,
        status: "tracking_succeeded" as const,
        operationKey,
        credentialSource: "gateway" as const,
        source: "translation_job_complete",
      })),
    );
    await db.insert(schema.usageOutbox).values(
      keys.map((operationKey, index) => ({
        organizationId: organization.id,
        operationKey,
        payload: {},
        amountUsd: metered[index],
      })),
    );
  }
  if (lara.length > 0) {
    await db.insert(schema.usageOutbox).values(
      lara.map((amountUsd, index) => ({
        organizationId: organization.id,
        operationKey: `job:${jobId}:run:one:lara:${index}`,
        payload: {},
        amountUsd,
      })),
    );
  }
  let headers = await fixture.authHeadersFor(identity);
  if (asDeveloper) {
    const developer = {
      ...fixture.createWorkosIdentityWithRole("developer"),
      organization: identity.organization,
    };
    headers = await fixture.authHeadersFor(developer);
    await db.insert(schema.teamMemberships).values({
      teamId: project!.teamId!,
      userId: await fixture.getLocalUserId(developer.user.workosUserId),
      role: "member",
    });
  }
  const response = await client.api.orgs[":organizationSlug"].projects[":projectId"][
    "job-ai-spend"
  ][":jobId"].$get(
    {
      param: {
        organizationSlug: identity.organization.slug ?? "missing-slug",
        projectId: project!.id,
        jobId,
      },
    },
    { headers },
  );
  expect(response.status).toBe(200);
  return ((await response.json()) as { spend: Record<string, unknown> | null }).spend;
}

describe("what a job used of the AI credit", () => {
  afterEach(() => fixture.cleanup());

  it("adds up models and Lara, beside the estimate", async () => {
    const spend = await jobWith({
      models: [{ amountUsd: "1.25" }, { amountUsd: "0.25" }],
      lara: ["0.50"],
      estimatedAiCostUsd: "2.10",
    });
    expect(spend).toEqual({ usedUsd: 2, estimatedUsd: 2.1, settled: true });
  });

  it("is not settled while a charge has no price yet", async () => {
    expect(await jobWith({ models: [{ amountUsd: "1" }, { amountUsd: null }] })).toEqual({
      usedUsd: 1,
      estimatedUsd: null,
      settled: false,
    });
    expect(await jobWith({ lara: ["1", null] })).toMatchObject({ usedUsd: 1, settled: false });
  });

  it("reads what the billing service charged for models", async () => {
    expect(await jobWith({ metered: ["1.25", "0.25"] })).toMatchObject({
      usedUsd: 1.5,
      settled: true,
    });
    expect(await jobWith({ metered: ["1.25", null] })).toMatchObject({
      usedUsd: 1.25,
      settled: false,
    });
  });

  it("says nothing for a job on the workspace's own key", async () => {
    expect(await jobWith({ models: [{ amountUsd: "1", credentialSource: "byok" }] })).toBeNull();
  });

  it("says nothing to people who can't see billing", async () => {
    expect(await jobWith({ models: [{ amountUsd: "1" }], asDeveloper: true })).toBeNull();
  });
});
