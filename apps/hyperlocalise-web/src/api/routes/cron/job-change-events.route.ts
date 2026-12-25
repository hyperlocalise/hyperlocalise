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
import { runJobChangeEventPump } from "@/lib/job-change-events/job-change-event-pump";
import { createLogger, serializeErrorForLog } from "@/lib/log";
import { sweepHeldSourceUploads } from "@/lib/projects/source-review/held-source-uploads";
import { fromThrowableAsync, isErr } from "@/lib/primitives/result/results";
import { sweepPendingWorkflowMessages } from "@/lib/visual-workflows/pending-messages";
import { sweepSourceUploadBatches } from "@/lib/visual-workflows/dispatch/source-batch";

const logger = createLogger("cron-job-change-events");

/**
 * Every minute: fan job changes out to workflows and webhooks, send due webhook retries, and
 * start the workflow runs of uploads that have gone quiet or whose source text was approved.
 */
export function createJobChangeEventsCronRoutes() {
  return new Hono().get("/", async (c) => {
    const auth = verifyCronRequest(c.req.raw);
    if (!auth.ok) {
      if (auth.reason === "misconfigured") {
        logger.warn({ reason: "misconfigured" }, "cron tick rejected; CRON_SECRET is not set");
        return c.json({ error: "job_change_events_misconfigured" }, 503);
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

    const results = await runJobChangeEventPump();

    // --- Gathered workflow notifications (begin) ---
    // Its own step of the tick: a failure here is logged and never fails the pump.
    const pendingMessages = await fromThrowableAsync(sweepPendingWorkflowMessages());
    if (isErr(pendingMessages)) {
      logger.error(
        { err: serializeErrorForLog(pendingMessages.error) },
        "gathered workflow message sweep failed",
      );
    }
    // --- Gathered workflow notifications (end) ---

    // Rides on this tick because it is the per-minute one. A failure is logged and left for the
    // next tick, so it never fails the pump.
    await sweepSourceUploadBatches().catch((error: unknown) => {
      logger.error({ err: error }, "source upload batch sweep failed");
    });
    await sweepHeldSourceUploads().catch((error: unknown) => {
      logger.error({ err: error }, "held source upload sweep failed");
    });
    return c.json({ results }, 200);
  });
}
