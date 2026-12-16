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

import { eq } from "drizzle-orm";
import { afterEach, beforeAll, describe, expect, it } from "vite-plus/test";

import { createAuthTestFixture } from "@/api/test-auth.fixture";
import { db, schema } from "@/lib/database/client";
import { isErr, isOk } from "@/lib/primitives/result/results";

import { getBrazeConnectionSettings, loadBrazeRestEndpoint } from "./settings";

const fixture = createAuthTestFixture();

describe("braze connection settings", () => {
  beforeAll(async () => {
    await db.$client.query("select 1");
  });

  afterEach(async () => {
    await fixture.cleanup();
  });

  it("loads an allowlisted cluster", async () => {
    const identity = fixture.createWorkosIdentityWithRole("admin");
    await fixture.authHeadersFor(identity);
    const localOrganizationId = globalThis.__testApiAuthContext!.organization.localOrganizationId;
    const workosUserId = identity.user.workosUserId;

    await db.insert(schema.brazeConnectionSettings).values({
      organizationId: localOrganizationId,
      workosUserId,
      restEndpoint: "iad-03",
    });

    const loaded = await loadBrazeRestEndpoint({ localOrganizationId, workosUserId });
    expect(isOk(loaded)).toBe(true);
    if (isOk(loaded)) {
      expect(loaded.value).toBe("iad-03");
    }

    // A cluster we no longer allow counts as missing.
    await db
      .update(schema.brazeConnectionSettings)
      .set({ restEndpoint: "iad-99" })
      .where(eq(schema.brazeConnectionSettings.organizationId, localOrganizationId));
    expect(await getBrazeConnectionSettings({ localOrganizationId, workosUserId })).toBeNull();
  });

  it("reports a missing cluster", async () => {
    const result = await loadBrazeRestEndpoint({
      localOrganizationId: "00000000-0000-0000-0000-000000000000",
      workosUserId: "user_unused",
    });

    expect(isErr(result)).toBe(true);
    if (isErr(result)) {
      expect(result.error.code).toBe("braze_endpoint_missing");
    }
  });
});
