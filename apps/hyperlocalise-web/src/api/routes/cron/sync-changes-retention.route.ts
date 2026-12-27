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
import { pruneSyncChanges } from "@/lib/sync/sync-changes-retention";
import { compactTranslationProgressMarks } from "@/lib/sync/translation-progress-marks";

const logger = createLogger("cron-sync-changes-retention");

/**
 * Hourly: delete Harmonia change log rows older than the retention window, and marks of changed
 * translation progress that repeat another one.
 */
export function createSyncChangesRetentionRoutes() {
  return new Hono().get("/", async (c) => {
    const auth = verifyCronRequest(c.req.raw);
    if (!auth.ok) {
      if (auth.reason === "misconfigured") {
        logger.warn({ reason: "misconfigured" }, "cron tick rejected; CRON_SECRET is not set");
        return c.json({ error: "sync_changes_retention_misconfigured" }, 503);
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

    const results = await pruneSyncChanges();
    const progressMarks = await compactTranslationProgressMarks();
    logger.info({ ...results, progressMarksDeleted: progressMarks.deleted }, "cron tick completed");
    return c.json({ results, progressMarks }, 200);
  });
}
