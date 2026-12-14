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
import { requeueStrandedSourceFileIngests } from "@/lib/projects/files/source-file-ingest-sweep";
import type { SourceFileIngestQueue } from "@/lib/workflow/types";

const logger = createLogger("cron-source-ingest-sweep");

const MAX_REQUEUES_PER_TICK = 100;

/** Enqueues ingest again for uploads left `pending` because their enqueue was lost. */
export function createSourceIngestSweepRoutes(
  options: { sourceFileIngestQueue?: SourceFileIngestQueue } = {},
) {
  return new Hono().get("/", async (c) => {
    const auth = verifyCronRequest(c.req.raw);
    if (!auth.ok) {
      if (auth.reason === "misconfigured") {
        logger.warn({ reason: "misconfigured" }, "cron tick rejected; CRON_SECRET is not set");
        return c.json({ error: "source_ingest_sweep_misconfigured" }, 503);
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

    const results = await requeueStrandedSourceFileIngests({
      limit: MAX_REQUEUES_PER_TICK,
      ...(options.sourceFileIngestQueue ? { queue: options.sourceFileIngestQueue } : {}),
    });
    logger.info(results, "cron tick completed");
    return c.json({ results }, 200);
  });
}
