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
import { testClient } from "hono/testing";
import { expect, it, vi } from "vite-plus/test";

import { createUxAuditScheduleRoutes } from "./ux-audit-schedule.route";

const { runDueMock } = vi.hoisted(() => ({
  runDueMock: vi.fn(async (_input: { signal: AbortSignal }) => ({ started: 1, postponed: 0 })),
}));

vi.mock("@/lib/go-svc/go-svc-server-client", () => ({
  createGoSvcServerClient: () => ({ uxAudits: { runDue: runDueMock } }),
}));
vi.mock("@/lib/env", () => ({ env: { CRON_SECRET: "cron-secret" } }));

it("starts the weekly audits that are due when authorized", async () => {
  const client = testClient(createUxAuditScheduleRoutes());
  expect((await client.index.$get()).status).toBe(401);
  expect(runDueMock).not.toHaveBeenCalled();

  const response = await client.index.$get(
    {},
    { headers: { authorization: "Bearer cron-secret" } },
  );
  expect(response.status).toBe(200);
  await expect(response.json()).resolves.toEqual({ results: { started: 1, postponed: 0 } });
  expect(runDueMock).toHaveBeenCalledWith({ signal: expect.any(AbortSignal) });
});
