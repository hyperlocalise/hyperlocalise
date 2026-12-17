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
import vercelConfig from "../../../vercel.json";
import { e2eUrl } from "../constants";

const CRON_PATH_PREFIX = "/api/cron/";
/** Well inside a test's own limit, so a job that hangs is reported by name. */
const CRON_TIMEOUT_MS = 60_000;

/**
 * Runs a scheduled job now and returns its answer. `name` is the last part of its path in
 * vercel.json, such as `job-change-events`. Nothing in the e2e stack runs these on a schedule.
 *
 * Vercel's way to run a cron job locally is to request its path:
 * https://vercel.com/docs/cron-jobs/manage-cron-jobs. This sends the headers Vercel sends, and like
 * Vercel does not follow a redirect.
 */
export async function runCron<T = unknown>(name: string): Promise<T> {
  const path = `${CRON_PATH_PREFIX}${name}`;
  const cron = vercelConfig.crons.find((entry) => entry.path === path);
  if (!cron) {
    const names = vercelConfig.crons.map((entry) => entry.path.slice(CRON_PATH_PREFIX.length));
    throw new Error(`vercel.json has no cron job ${name}. It has: ${names.join(", ")}`);
  }
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    throw new Error("CRON_SECRET is not set. It comes from e2e/e2e.env");
  }

  const response = await fetch(e2eUrl(path), {
    headers: {
      authorization: `Bearer ${secret}`,
      "user-agent": "vercel-cron/1.0",
      "x-vercel-cron-schedule": cron.schedule,
    },
    redirect: "manual",
    signal: AbortSignal.timeout(CRON_TIMEOUT_MS),
  });
  const text = await response.text();
  if (!response.ok) {
    throw new Error(`The cron job ${name} answered ${response.status}: ${text}`);
  }
  return JSON.parse(text) as T;
}
