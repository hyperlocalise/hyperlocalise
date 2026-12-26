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
import { afterEach, describe, expect, it } from "vite-plus/test";

import { app } from "@/api/app";
import { checkFigmaAccessTokenResponseSchema } from "@/api/routes/internal-figma/internal-figma.schema";
import { createProjectTestFixture } from "@/api/routes/project/project.fixture";
import type { AppType } from "@/api/typed-app";
import { db, schema } from "@/lib/database/client";
import { env } from "@/lib/env";
import { issueFigmaOauthTokens } from "@/lib/figma/oauth";
import {
  GO_SVC_SERVICE_TOKEN_HEADER,
  mintGoSvcServiceToken,
} from "@/lib/go-svc/go-svc-service-token";

const fixture = createProjectTestFixture();

const client = testClient<AppType>(app);

function check(
  json: { accessToken: string },
  serviceToken = mintGoSvcServiceToken(env.WORKOS_COOKIE_PASSWORD!),
) {
  return client.api.internal.figma["access-token"].$post(
    { json },
    { headers: { [GO_SVC_SERVICE_TOKEN_HEADER]: serviceToken } },
  );
}

/** Signs a translator in to a connection whose key belongs to the admin. */
async function signIn() {
  const { identity: admin, organization } = await fixture.createStoredProjectFixture();
  const identity = fixture.createWorkosIdentityForOrganization(admin.organization, "translator");
  await fixture.authHeadersFor(identity);
  const userId = await fixture.getLocalUserId(identity.user.workosUserId);
  const [apiKey] = await db
    .insert(schema.organizationApiKeys)
    .values({
      organizationId: organization.id,
      name: "Plugin token",
      keyHash: `hash_plugin_${randomUUID()}`,
      keyPrefix: "hl_plugi",
      permissions: ["files:read", "files:write", "jobs:read", "jobs:write"],
      createdByUserId: await fixture.getLocalUserId(admin.user.workosUserId),
    })
    .returning({ id: schema.organizationApiKeys.id });
  const [connection] = await db
    .insert(schema.figmaConnections)
    .values({
      organizationId: organization.id,
      apiKeyId: apiKey!.id,
      displayName: "Figma",
      connectionTokenHash: `figma_${randomUUID()}`,
      connectionTokenPrefix: "hl_figma",
    })
    .returning({ id: schema.figmaConnections.id });
  const tokens = await issueFigmaOauthTokens({
    userId,
    organizationId: organization.id,
    connectionId: connection!.id,
  });
  return { userId, connectionId: connection!.id, accessToken: tokens!.accessToken };
}

describe("internal Figma access-token route", () => {
  afterEach(async () => {
    await fixture.cleanup();
  });

  it("rejects callers without the go-svc service token", async () => {
    const response = await check({ accessToken: "hl_figma_at_x" }, "deadbeef");
    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toMatchObject({ error: "unauthorized" });
  });

  it("rejects a body without a token", async () => {
    const response = await check({ accessToken: "" });
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({
      error: "invalid_figma_access_token_payload",
    });
  });

  it("names the connection and the person who signed in, until the token is revoked", async () => {
    const { userId, connectionId, accessToken } = await signIn();

    const response = await check({ accessToken });
    expect(response.status).toBe(200);
    expect(checkFigmaAccessTokenResponseSchema.parse(await response.json())).toEqual({
      figmaAccessToken: { connectionId, userId },
    });

    await db
      .update(schema.figmaOauthTokens)
      .set({ revokedAt: new Date() })
      .where(eq(schema.figmaOauthTokens.connectionId, connectionId));
    const revoked = await check({ accessToken });
    expect(revoked.status).toBe(404);
    await expect(revoked.json()).resolves.toMatchObject({ error: "figma_access_token_invalid" });
  });
});
