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
import path from "node:path";
import { fileURLToPath } from "node:url";

import { config as loadDotenv } from "dotenv";
import { defineConfig } from "vite-plus";

import { SlowestFilesReporter } from "./src/e2e/slowest-files-reporter";

const rootDir = path.dirname(fileURLToPath(import.meta.url));
// Never .env: it points at the development database. The first file to set a value wins.
loadDotenv({ path: [path.join(rootDir, ".env.e2e"), path.join(rootDir, "e2e/e2e.env")] });

function parsePositiveInt(value: string | undefined, fallback: number): number {
  if (!value) return fallback;
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function parseNonNegativeInt(value: string | undefined, fallback: number): number {
  if (!value) return fallback;
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
}

/**
 * Flows that mutate shared stack state (pausing/purging Floci worker queues or invoking global
 * crons) run after the isolated flows, one file at a time.
 */
const SERIAL_FLOWS = [
  "src/e2e/flows/file-translation-pipeline.e2e.ts",
  "src/e2e/flows/cron.e2e.ts",
  "src/e2e/flows/job-template.e2e.ts",
  // Runs the global job-change-events and reminder jobs, and checks which steps have opened.
  "src/e2e/flows/job-template-chains.e2e.ts",
  "src/e2e/flows/translator-task-scope.e2e.ts",
  // Runs job-change-events, which opens the next step of every project's tasks.
  "src/e2e/flows/release-end-to-end.e2e.ts",
  // Runs the global job-change-events job, and checks which proofreads it has opened.
  "src/e2e/flows/create-job-steps.e2e.ts",
  // Runs the global job-change-events job to tell people about their tasks.
  "src/e2e/flows/query-task-side-panels.e2e.ts",
  // Runs the global job-change-events job, and counts the assignment notices it sends.
  "src/e2e/flows/jobs-bulk-actions.e2e.ts",
  // Runs job-change-events to open a task that comes after another.
  "src/e2e/flows/public-jobs.e2e.ts",
  // Both run the global job-change-events and reminder jobs, and count the notices they send.
  "src/e2e/flows/team-tasks.e2e.ts",
  // Runs the global job-change-events job, and counts who it gives tasks to and tells.
  "src/e2e/flows/task-auto-assignment.e2e.ts",
  "src/e2e/flows/task-accept-decline.e2e.ts",
  "src/e2e/flows/job-notifications.e2e.ts",
  // The same two jobs, for tasks whose owner leaves, or that nobody claims before they are due.
  "src/e2e/flows/task-changes.e2e.ts",
  // Runs the same two jobs. The reminder job also sends everyone's email digest.
  "src/e2e/flows/notification-settings.e2e.ts",
  // Runs the same two jobs, and counts the emails and Slack messages they send.
  "src/e2e/flows/notification-delivery.e2e.ts",
  // Runs them too, with the global project-content-sync job, and counts what an admin is told.
  "src/e2e/flows/workspace-warnings.e2e.ts",
  // Runs job-change-events to tell a person about a task by email.
  "src/e2e/flows/own-notification-emails.e2e.ts",
  // Runs the global automation schedule, and checks that an archived workspace has no run.
  "src/e2e/flows/archive-workspace.e2e.ts",
  // Runs the global translation-qa-scan job, which starts every project's daily scan.
  "src/e2e/flows/qa-daily-scan.e2e.ts",
  // Runs the global project-content-sync job, and holds GitLab while a sync is going.
  "src/e2e/flows/content-sync-schedule.e2e.ts",
  // Runs the global jobs that restart lost uploads, guidelines and scans, and pauses a worker.
  "src/e2e/flows/recovery-sweeps.e2e.ts",
  // Runs the global jobs that go on with waiting workflow runs and announce job changes.
  "src/e2e/flows/visual-workflow-events.e2e.ts",
  // Runs the same jobs, which also start the runs of every workspace's syncs.
  "src/e2e/flows/visual-workflow-reviews.e2e.ts",
  // Run the same jobs: runs that wait for a translation job, and runs on a schedule.
  "src/e2e/flows/visual-workflow-jobs.e2e.ts",
  // Goes on with waiting runs through the same scheduled job.
  "src/e2e/flows/visual-workflow-crowdin.e2e.ts",
  // Runs the global job that goes on with waiting runs and starts scheduled workflows.
  "src/e2e/flows/visual-workflow-tms.e2e.ts",
  "src/e2e/flows/visual-workflow-starts.e2e.ts",
  // Runs the global job that starts every workspace's scheduled automations.
  "src/e2e/flows/automation-setup.e2e.ts",
  // Run the same jobs: runs on a schedule, and runs that wait for an approval.
  "src/e2e/flows/visual-workflow-review-sharing.e2e.ts",
  "src/e2e/flows/medical-device-review.e2e.ts",
  // Runs the global job-change-events job, which sends every workspace's webhooks.
  "src/e2e/flows/webhooks.e2e.ts",
  // Runs the same job, which also turns changes of strings and translations into webhooks.
  "src/e2e/flows/webhook-content-events.e2e.ts",
  // Runs the global reporting-capture job, which records every workspace's work for Reports.
  "src/e2e/flows/report-numbers.e2e.ts",
  // Runs the same job.
  "src/e2e/flows/report-raw-data.e2e.ts",
  // Runs the same job.
  "src/e2e/flows/report-filters-quotes.e2e.ts",
  // Runs the same job, and the global report-emails job, which sends every report that is due.
  "src/e2e/flows/report-emails.e2e.ts",
  // Runs the same job.
  "src/e2e/flows/cost-estimates.e2e.ts",
  // Runs the same job, and job-change-events to open the task that waits for another.
  "src/e2e/flows/agency-project.e2e.ts",
  // Runs the same job, and compares what people are paid with sums worked out by hand.
  "src/e2e/flows/linguist-pay.e2e.ts",
  // Runs the global job-change-events job, and counts the notices of a string sent back.
  "src/e2e/flows/send-back.e2e.ts",
  // Runs the same job, and pauses the file translation workers.
  "src/e2e/flows/translation-job-numbers.e2e.ts",
  // Runs the check for changed Drive files, which starts every workspace's due automations.
  "src/e2e/flows/google-drive.e2e.ts",
  // Pauses the worker that creates, syncs and merges every project's branches.
  "src/e2e/flows/branch-large.e2e.ts",
  // Pauses the same worker.
  "src/e2e/flows/branch-recovery.e2e.ts",
];

const e2eWorkers = parsePositiveInt(process.env.E2E_WORKERS, 4);
const e2eRetry = parseNonNegativeInt(process.env.E2E_RETRY, 0);

export default defineConfig({
  cacheDir: ".cache/vite",
  // The address of our API, which the Canva app gets when it is built.
  define: { BACKEND_HOST: JSON.stringify(process.env.E2E_BASE_URL ?? "http://localhost:3000") },
  test: {
    // Vitest v4 compatibility: preserve mock call history.
    // Remove after tests no longer rely on calls from setup or earlier tests.
    // https://viteplus.dev/guide/vitest-v5#remove-unneeded-compatibility-settings
    // https://vitest.dev/guide/migration/#clearmocks-is-enabled-by-default
    clearMocks: false,
    environment: "node",
    pool: "threads",
    // E2E flows do not use vi.mock; sharing the module graph per worker avoids re-importing
    // drizzle-orm, pg, and message catalogs for every file.
    isolate: false,
    maxWorkers: e2eWorkers,
    retry: e2eRetry,
    testTimeout: 60_000,
    hookTimeout: 60_000,
    globalSetup: ["./src/e2e/global-setup.ts"],
    reporters: ["default", new SlowestFilesReporter()],
    projects: [
      {
        extends: true,
        test: {
          name: "e2e-parallel",
          include: ["src/e2e/**/*.e2e.ts"],
          exclude: SERIAL_FLOWS,
          fileParallelism: true,
          sequence: { groupOrder: 0 },
        },
      },
      {
        extends: true,
        test: {
          name: "e2e-serial",
          include: SERIAL_FLOWS,
          fileParallelism: false,
          sequence: { groupOrder: 1 },
        },
      },
    ],
    deps: {
      optimizer: {
        ssr: {
          enabled: true,
          include: [
            "drizzle-orm",
            "drizzle-orm/node-postgres",
            "drizzle-orm/pg-core",
            "pg",
            "react",
            "react-dom",
            "react-intl",
            "zod",
          ],
        },
      },
    },
    server: {
      deps: {
        inline: ["@workos-inc/authkit-nextjs", "@workos-inc/node"],
      },
    },
  },
  resolve: {
    alias: {
      "@": path.resolve(rootDir, "src"),
      // The Canva app's own code runs in some flows. Canva gives it these two when it opens it.
      "@canva/design": path.resolve(rootDir, "src/e2e/plugins/canva-design.ts"),
      "@canva/user": path.resolve(rootDir, "src/e2e/plugins/canva-user.ts"),
      "next/cache": path.resolve(rootDir, "node_modules/next/cache.js"),
      "next/headers": path.resolve(rootDir, "node_modules/next/headers.js"),
      "next/navigation": path.resolve(rootDir, "node_modules/next/navigation.js"),
      "server-only": path.resolve(rootDir, "src/test/mocks/server-only.ts"),
    },
  },
});
