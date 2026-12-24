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
import { issueNotificationEmailService } from "@/lib/projects/issue-sheet/issue-notification-email-service";
import { runApprovalReminderSweep } from "@/lib/visual-workflows/human-approval-notifications";
import {
  runJobDueReminderSweep,
  runUnclaimedTaskSweep,
} from "@/lib/projects/jobs/job-notifications";
import { runSourceChangeSweep } from "@/lib/projects/translations/source-change-notifications";
import { runGlossaryProposalSweep } from "@/lib/notifications/glossary-proposal-notifications";
import { runFailedRunSweep } from "@/lib/notifications/run-failure-notifications";

const logger = createLogger("cron-issue-notification-digest");

export function createIssueNotificationDigestRoutes() {
  return new Hono().get("/", async (c) => {
    logger.info("cron tick received");

    const auth = verifyCronRequest(c.req.raw);
    if (!auth.ok) {
      if (auth.reason === "misconfigured") {
        logger.warn({ reason: "misconfigured" }, "cron tick rejected; CRON_SECRET is not set");
        return c.json({ error: "issue_notification_digest_misconfigured" }, 503);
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

    // Reminders first so they can go out in this tick's digest.
    const dueReminders = await runJobDueReminderSweep();
    const unclaimedReminders = await runUnclaimedTaskSweep();
    const approvalReminders = await runApprovalReminderSweep();
    const sourceChanges = await runSourceChangeSweep();
    const failedRuns = await runFailedRunSweep();
    const glossaryProposals = await runGlossaryProposalSweep();
    const digest = await issueNotificationEmailService.runDigestTick();
    const results = {
      ...digest,
      dueReminders,
      unclaimedReminders,
      approvalReminders,
      sourceChanges,
      failedRuns,
      glossaryProposals,
    };
    logger.info(results, "cron tick completed");
    return c.json({ results }, 200);
  });
}
