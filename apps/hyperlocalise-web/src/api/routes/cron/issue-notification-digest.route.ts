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

import { apiErrorResponse } from "@/api/response.schema";
import { verifyCronRequest } from "@/api/routes/cron/cron-auth";
import { createLogger } from "@/lib/log";
import { issueNotificationEmailService } from "@/lib/projects/issue-sheet/issue-notification-email-service";
import { issueNotificationSlackService } from "@/lib/projects/issue-sheet/issue-notification-slack-service";
import { runApprovalReminderSweep } from "@/lib/visual-workflows/human-approval-notifications";
import {
  runJobDueReminderSweep,
  runUnclaimedTaskSweep,
} from "@/lib/projects/jobs/job-notifications";
import { runSourceChangeSweep } from "@/lib/projects/translations/source-change-notifications";
import { runAiCreditSweep } from "@/lib/notifications/ai-credit-notifications";
import { runGlossaryProposalSweep } from "@/lib/notifications/glossary-proposal-notifications";
import { runProjectDueSweep } from "@/lib/notifications/project-due-notifications";
import { runFailedRunSweep } from "@/lib/notifications/run-failure-notifications";
import { runStoppedConnectionSweep } from "@/lib/notifications/stopped-connection-notifications";

const logger = createLogger("cron-issue-notification-digest");
/**
 * How long the digest waits for one sweep. All of them together stay a minute inside the 300 s
 * function limit (`maxDuration` in the API catch-all route), so the digest is always sent.
 */
const SWEEP_TIMEOUT_MS = 24_000;

const SWEEPS = {
  dueReminders: () => runJobDueReminderSweep(),
  unclaimedReminders: () => runUnclaimedTaskSweep(),
  approvalReminders: () => runApprovalReminderSweep(),
  sourceChanges: () => runSourceChangeSweep(),
  failedRuns: () => runFailedRunSweep(),
  glossaryProposals: () => runGlossaryProposalSweep(),
  projectsDue: () => runProjectDueSweep(),
  stoppedConnections: () => runStoppedConnectionSweep(),
  // Last, because they wait for the billing service and for Slack.
  aiCredit: () => runAiCreditSweep(),
  slackMessages: () => issueNotificationSlackService.runSweep(),
};

/** Rejects when the sweep fails or takes too long. A slow one goes on, for the next digest. */
async function withinTimeout<T>(sweep: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new DOMException("The sweep took too long", "TimeoutError")),
      SWEEP_TIMEOUT_MS,
    );
  });
  try {
    return await Promise.race([sweep, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

/** Runs the sweeps one after another. One that fails does not stop the others or the digest. */
async function runSweeps() {
  const results: Record<string, unknown> = {};
  const failedSweeps: string[] = [];
  for (const [name, sweep] of Object.entries(SWEEPS)) {
    try {
      results[name] = await withinTimeout<unknown>(sweep());
    } catch (error) {
      failedSweeps.push(name);
      logger.error(
        { sweep: name, error: error instanceof Error ? error.name : "unknown" },
        "notification sweep failed",
      );
    }
  }
  return { results, failedSweeps };
}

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
    const sweeps = await runSweeps();
    const digest = await issueNotificationEmailService.runDigestTick();
    const results = { ...digest, ...sweeps.results };
    if (sweeps.failedSweeps.length > 0 || digest.recipientsFailed > 0) {
      // What worked was sent, but the run still shows as failed among the cron jobs.
      const details = { failedSweeps: sweeps.failedSweeps, results };
      logger.warn(details, "cron tick completed with failures");
      return apiErrorResponse(
        c,
        500,
        "issue_notification_digest_incomplete",
        "Some reminders or digest emails failed; the others were sent",
        details,
      );
    }
    logger.info(results, "cron tick completed");
    return c.json({ results }, 200);
  });
}
