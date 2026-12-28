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
import { Hono } from "hono";

import { verifyCronRequest } from "@/api/routes/cron/cron-auth";
import { createLogger } from "@/lib/log";
import { sendDueReportEmails } from "@/lib/reporting/send-report-emails";

const logger = createLogger("cron-report-emails");
/**
 * A run takes no more emails after this long, a minute inside the 300 s function limit
 * (`maxDuration` in the API catch-all route).
 */
const RUN_TIME_BUDGET_MS = 240_000;

export function createReportEmailsRoutes() {
  return new Hono().get("/", async (c) => {
    logger.info("cron tick received");

    const auth = verifyCronRequest(c.req.raw);
    if (!auth.ok) {
      if (auth.reason === "misconfigured") {
        logger.warn({ reason: "misconfigured" }, "cron tick rejected; CRON_SECRET is not set");
        return c.json({ error: "report_emails_misconfigured" }, 503);
      }

      logger.warn(
        {
          reason: "unauthorized",
          hasAuthorizationHeader: auth.hasAuthorizationHeader,
          hasCronSecretHeader: auth.hasCronSecretHeader,
        },
        "cron tick rejected; missing or invalid cron secret",
      );
      return c.json({ error: "unauthorized" }, 401);
    }

    const results = await sendDueReportEmails({ signal: AbortSignal.timeout(RUN_TIME_BUDGET_MS) });
    logger.info(results, "cron tick completed");
    return c.json({ results }, 200);
  });
}
