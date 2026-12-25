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

import { createProjectTestFixture } from "../project/project.fixture";

vi.mock("@/api/auth/workos-session", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/api/auth/workos-session")>()),
  resolveApiAuthContextFromSession: (options: never) =>
    globalThis.__resolveTestApiAuthContextFromSession?.(options) ??
    globalThis.__testApiAuthContext ??
    null,
}));
vi.mock("@/lib/billing/ai-credit-left", () => ({
  readAiCreditLeft: async () => ({ level: "left", leftUsd: 0.25, grantedUsd: 50, resetAt: null }),
}));

const client = testClient<AppType>(app);
const fixture = createProjectTestFixture();

type Charge = { source: string; amountUsd: string | null; credentialSource?: string };

async function workspaceWith(charges: Charge[]) {
  const { identity, organization } = await fixture.createStoredProjectFixture();
  if (charges.length > 0) {
    await db.insert(schema.usageEvents).values(
      charges.map(({ source, amountUsd, credentialSource = "gateway" }) => ({
        organizationId: organization.id,
        featureId: "ai_tokens" as const,
        status: amountUsd ? ("tracking_succeeded" as const) : ("reserved" as const),
        operationKey: randomUUID(),
        amountUsd,
        credentialSource,
        source,
      })),
    );
  }
  return async (action: string) => {
    const response = await client.api.orgs[":organizationSlug"]["ai-action-costs"][":action"].$get(
      {
        param: {
          organizationSlug: identity.organization.slug ?? "missing-slug",
          action: action as "image",
        },
      },
      { headers: await fixture.authHeadersFor(identity) },
    );
    return { status: response.status, body: (await response.json()) as Record<string, unknown> };
  };
}

describe("AI action costs", () => {
  afterEach(() => fixture.cleanup());

  it("averages what the workspace's last images were charged, and nothing else", async () => {
    const ask = await workspaceWith([
      { source: "project_image_variant", amountUsd: "0.20" },
      { source: "project_image_url_translation", amountUsd: "0.30" },
      { source: "project_image_variant", amountUsd: null },
      { source: "project_image_variant", amountUsd: "9", credentialSource: "byok" },
      { source: "project_video_variant", amountUsd: "4" },
    ]);

    const { status, body } = await ask("image");
    expect(status).toBe(200);
    expect(body.estimate).toMatchObject({
      amounts: { costUsd: 0.25, leftUsd: 0.25 },
      credit: { level: "left", enough: true },
    });
    expect((await ask("video")).body.estimate).toMatchObject({
      amounts: { costUsd: 4 },
      credit: { enough: false },
    });
  });

  it("has no cost before the first one", async () => {
    const ask = await workspaceWith([]);

    expect((await ask("document")).body.estimate).toMatchObject({
      amounts: { costUsd: null },
      credit: { enough: null },
    });
  });

  it("refuses an action it doesn't know", async () => {
    expect((await (await workspaceWith([]))("song")).status).toBe(400);
  });
});
