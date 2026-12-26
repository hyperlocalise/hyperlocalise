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
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { createIssueNotificationDigestRoutes } from "./issue-notification-digest.route";

const {
  runAiCreditSweepMock,
  runApprovalReminderSweepMock,
  runDigestTickMock,
  runJobDueReminderSweepMock,
  runFailedRunSweepMock,
  runGlossaryProposalSweepMock,
  runProjectDueSweepMock,
  runSlackSweepMock,
  runSourceChangeSweepMock,
  runStoppedConnectionSweepMock,
  runUnclaimedTaskSweepMock,
} = vi.hoisted(() => ({
  runAiCreditSweepMock: vi.fn(async () => ({ checked: 4, failed: 0, notified: 1 })),
  runProjectDueSweepMock: vi.fn(async () => ({ considered: 2, notified: 2 })),
  runStoppedConnectionSweepMock: vi.fn(async () => ({ stopped: 1, notified: 1 })),
  runApprovalReminderSweepMock: vi.fn(async () => 4),
  runDigestTickMock: vi.fn(async () => ({
    recipientsProcessed: 2,
    recipientsFailed: 0,
    emailsEnqueued: 1,
    notificationsQueued: 3,
  })),
  runJobDueReminderSweepMock: vi.fn(async () => ({ considered: 5, notified: 2 })),
  runFailedRunSweepMock: vi.fn(async () => ({ failing: 3, notified: 1 })),
  runGlossaryProposalSweepMock: vi.fn(async () => ({ queues: 2, notified: 3 })),
  runSlackSweepMock: vi.fn(async () => ({ slackMessagesSent: 1 })),
  runSourceChangeSweepMock: vi.fn(async () => ({ considered: 2, notified: 1 })),
  runUnclaimedTaskSweepMock: vi.fn(async () => ({ considered: 1, notified: 1 })),
}));

vi.mock("@/lib/projects/issue-sheet/issue-notification-email-service", () => ({
  issueNotificationEmailService: {
    runDigestTick: runDigestTickMock,
  },
}));

vi.mock("@/lib/projects/issue-sheet/issue-notification-slack-service", () => ({
  issueNotificationSlackService: { runSweep: runSlackSweepMock },
}));

vi.mock("@/lib/projects/jobs/job-notifications", () => ({
  runJobDueReminderSweep: runJobDueReminderSweepMock,
  runUnclaimedTaskSweep: runUnclaimedTaskSweepMock,
}));

vi.mock("@/lib/projects/translations/source-change-notifications", () => ({
  runSourceChangeSweep: runSourceChangeSweepMock,
}));

vi.mock("@/lib/notifications/ai-credit-notifications", () => ({
  runAiCreditSweep: runAiCreditSweepMock,
}));

vi.mock("@/lib/notifications/project-due-notifications", () => ({
  runProjectDueSweep: runProjectDueSweepMock,
}));

vi.mock("@/lib/notifications/stopped-connection-notifications", () => ({
  runStoppedConnectionSweep: runStoppedConnectionSweepMock,
}));

vi.mock("@/lib/notifications/run-failure-notifications", () => ({
  runFailedRunSweep: runFailedRunSweepMock,
}));

vi.mock("@/lib/notifications/glossary-proposal-notifications", () => ({
  runGlossaryProposalSweep: runGlossaryProposalSweepMock,
}));

vi.mock("@/lib/visual-workflows/human-approval-notifications", () => ({
  runApprovalReminderSweep: runApprovalReminderSweepMock,
}));

vi.mock("@/lib/env", () => ({
  env: {
    CRON_SECRET: "cron-secret",
  },
}));

function createClient() {
  return testClient(createIssueNotificationDigestRoutes());
}

describe("issue notification digest cron route", () => {
  afterEach(() => {
    runDigestTickMock.mockClear();
    runJobDueReminderSweepMock.mockClear();
    runUnclaimedTaskSweepMock.mockClear();
    runApprovalReminderSweepMock.mockClear();
    vi.useRealTimers();
  });

  const tick = () =>
    createClient().index.$get({}, { headers: { authorization: "Bearer cron-secret" } });

  it("sends the digest and runs the other sweeps when one fails", async () => {
    runSourceChangeSweepMock.mockRejectedValueOnce(new Error("statement timeout"));
    runGlossaryProposalSweepMock.mockClear();
    const response = await tick();

    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toMatchObject({
      error: "issue_notification_digest_incomplete",
      details: {
        failedSweeps: ["sourceChanges"],
        results: { emailsEnqueued: 1, glossaryProposals: { queues: 2, notified: 3 } },
      },
    });
    expect(runGlossaryProposalSweepMock).toHaveBeenCalledTimes(1);
    expect(runDigestTickMock).toHaveBeenCalledTimes(1);
  });

  it("answers as failed when someone's digest failed", async () => {
    runDigestTickMock.mockResolvedValueOnce({
      recipientsProcessed: 2,
      recipientsFailed: 1,
      emailsEnqueued: 1,
      notificationsQueued: 1,
    });
    const response = await tick();

    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toMatchObject({
      error: "issue_notification_digest_incomplete",
      details: { failedSweeps: [], results: { recipientsFailed: 1, emailsEnqueued: 1 } },
    });
  });

  it("sends the digest when a sweep does not end", async () => {
    vi.useFakeTimers();
    runJobDueReminderSweepMock.mockReturnValueOnce(new Promise(() => undefined));
    const response = tick();
    await vi.advanceTimersByTimeAsync(26_000);

    await expect((await response).json()).resolves.toMatchObject({
      details: { failedSweeps: ["dueReminders"] },
    });
    expect(runDigestTickMock).toHaveBeenCalledTimes(1);
  });

  it("runs due reminders and digest delivery when authorized", async () => {
    const client = createClient();
    const response = await client.index.$get(
      {},
      {
        headers: {
          authorization: "Bearer cron-secret",
        },
      },
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      results: {
        recipientsProcessed: 2,
        recipientsFailed: 0,
        emailsEnqueued: 1,
        notificationsQueued: 3,
        dueReminders: { considered: 5, notified: 2 },
        unclaimedReminders: { considered: 1, notified: 1 },
        approvalReminders: 4,
        sourceChanges: { considered: 2, notified: 1 },
        failedRuns: { failing: 3, notified: 1 },
        glossaryProposals: { queues: 2, notified: 3 },
        projectsDue: { considered: 2, notified: 2 },
        stoppedConnections: { stopped: 1, notified: 1 },
        aiCredit: { checked: 4, failed: 0, notified: 1 },
        slackMessages: { slackMessagesSent: 1 },
      },
    });
    expect(runJobDueReminderSweepMock).toHaveBeenCalledTimes(1);
    expect(runUnclaimedTaskSweepMock).toHaveBeenCalledTimes(1);
    expect(runDigestTickMock).toHaveBeenCalledTimes(1);
  });
});
