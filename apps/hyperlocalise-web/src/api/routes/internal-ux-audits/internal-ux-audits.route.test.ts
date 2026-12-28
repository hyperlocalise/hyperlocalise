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

import { createHmac, randomUUID } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { createApp } from "@/api/app";
import { createAuthTestFixture } from "@/api/test-auth.fixture";
import { db, schema } from "@/lib/database/client";
import { env } from "@/lib/env";
import { GO_SVC_SERVICE_TOKEN_HEADER } from "@/lib/go-svc/go-svc-service-token";
import { findUxAudit } from "@/lib/ux-audit/store";
import type { UxAuditQueue } from "@/lib/workflow/types";

const fixture = createAuthTestFixture();

async function seedAudit(status: "queued" | "cancelled" = "queued") {
  const { organization } = await fixture.createLocalWorkosIdentity();
  const [audit] = await db
    .insert(schema.uxAudits)
    .values({
      organizationId: organization.id,
      siteUrl: "https://shop.example/",
      siteKey: "shop.example",
      status,
    })
    .returning();
  return audit!;
}

function start(enqueue: UxAuditQueue["enqueue"], auditId: string, authorized = true) {
  const token = createHmac("sha256", env.WORKOS_COOKIE_PASSWORD!)
    .update("go-svc-research")
    .digest("hex");
  return createApp({ uxAuditQueue: { enqueue } }).request(
    `/api/internal/ux-audits/${auditId}/start`,
    { method: "POST", headers: authorized ? { [GO_SVC_SERVICE_TOKEN_HEADER]: token } : {} },
  );
}

describe("internal UX audit start route", () => {
  afterEach(async () => {
    await fixture.cleanup();
  });

  it("answers only go-svc", async () => {
    const enqueue = vi.fn();
    expect((await start(enqueue, randomUUID(), false)).status).toBe(401);
    expect(enqueue).not.toHaveBeenCalled();
  });

  it("starts a queued audit once", async () => {
    const audit = await seedAudit();
    const enqueue = vi.fn(async () => ({ ids: ["wrun_1"] }));
    expect((await start(enqueue, audit.id)).status).toBe(202);
    expect((await start(enqueue, audit.id)).status).toBe(200);
    expect(enqueue).toHaveBeenCalledExactlyOnceWith({ auditId: audit.id });
    expect((await findUxAudit(audit.id))?.workflowRunId).toBe("wrun_1");
  });

  it("refuses an audit that isn't there, or was cancelled", async () => {
    const enqueue = vi.fn();
    const audit = await seedAudit("cancelled");
    expect((await start(enqueue, randomUUID())).status).toBe(404);
    expect((await start(enqueue, "nope")).status).toBe(404);
    expect((await start(enqueue, audit.id)).status).toBe(409);
    expect(enqueue).not.toHaveBeenCalled();
  });

  it("says so when the workflow didn't start", async () => {
    const audit = await seedAudit();
    const enqueue = vi.fn(async () => {
      throw new Error("no queue");
    });
    expect((await start(enqueue, audit.id)).status).toBe(503);
    expect((await findUxAudit(audit.id))?.workflowRunId).toBeNull();
  });
});
