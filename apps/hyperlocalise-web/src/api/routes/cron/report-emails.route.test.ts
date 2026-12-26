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

import { createReportEmailsRoutes } from "./report-emails.route";

const { sendDueReportEmailsMock } = vi.hoisted(() => ({
  sendDueReportEmailsMock: vi.fn(async (_input: { signal: AbortSignal }) => ({ sent: 2 })),
}));

vi.mock("@/lib/reporting/send-report-emails", () => ({
  sendDueReportEmails: sendDueReportEmailsMock,
}));
vi.mock("@/lib/env", () => ({ env: { CRON_SECRET: "cron-secret" } }));

it("sends the report emails that are due when authorized", async () => {
  const client = testClient(createReportEmailsRoutes());
  expect((await client.index.$get()).status).toBe(401);
  expect(sendDueReportEmailsMock).not.toHaveBeenCalled();

  const response = await client.index.$get(
    {},
    { headers: { authorization: "Bearer cron-secret" } },
  );
  expect(response.status).toBe(200);
  await expect(response.json()).resolves.toEqual({ results: { sent: 2 } });
  expect(sendDueReportEmailsMock).toHaveBeenCalledWith({ signal: expect.any(AbortSignal) });
});
