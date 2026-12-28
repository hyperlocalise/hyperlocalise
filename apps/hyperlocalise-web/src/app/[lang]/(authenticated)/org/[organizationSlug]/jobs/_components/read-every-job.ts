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
import type { GoSvcClient } from "@/lib/go-svc/go-svc-client";
import { mapWithConcurrency } from "@/lib/primitives/map-with-concurrency/map-with-concurrency";

import type { JobRow } from "./job-row";
import type { JobNumbersOf } from "./use-job-numbers";

/** What the service hands out at once. */
export const JOB_STEP = 100;
/** A file with more jobs than this takes minutes to read. */
export const MAX_DOWNLOADED_JOBS = 10_000;

/** How many steps of numbers are read at once. */
const NUMBER_READS = 4;

export type EveryJob<T> = { jobs: T[]; isTooMany: boolean };

/** Reads what a file of our own jobs has, also the ones past what the list holds. */
export type NativeJobsReader = {
  readJobs: (onRead: (count: number) => void) => Promise<EveryJob<JobRow>>;
  readNumbers: (jobIds: readonly string[]) => Promise<JobNumbersOf>;
};

/**
 * Reads every job, a step at a time, where a list shows only the first ones. Past
 * `MAX_DOWNLOADED_JOBS` it stops and says so, because a file that ends early would look complete.
 */
export async function readEveryJob<T extends { id: string }>(
  readStep: (after: string) => Promise<readonly T[]>,
  onRead: (count: number) => void,
): Promise<EveryJob<T>> {
  const jobs = new Map<string, T>();
  let after = "";
  for (;;) {
    const step = await readStep(after);
    const known = jobs.size;
    for (const job of step) jobs.set(job.id, job);
    onRead(jobs.size);
    if (jobs.size > MAX_DOWNLOADED_JOBS) return { jobs: [], isTooMany: true };
    if (step.length < JOB_STEP) return { jobs: [...jobs.values()], isTooMany: false };
    // A service that does not know steps answers with the same jobs each time.
    if (jobs.size === known) throw new Error("jobs_not_read_in_steps");
    after = step.at(-1)!.id;
  }
}

/** The words, progress and open comments of any number of jobs. */
export async function readEveryJobNumbers(
  jobApi: GoSvcClient["job"],
  organizationSlug: string,
  jobIds: readonly string[],
): Promise<JobNumbersOf> {
  const steps = Array.from({ length: Math.ceil(jobIds.length / JOB_STEP) }, (_, step) =>
    jobIds.slice(step * JOB_STEP, (step + 1) * JOB_STEP),
  );
  const read = await mapWithConcurrency(steps, NUMBER_READS, async (ids) =>
    jobApi.numbers(organizationSlug, ids),
  );
  const known = new Map(
    read.flatMap(({ numbers }) => numbers.map((of) => [of.jobId, of] as const)),
  );
  return (jobId) => known.get(jobId) ?? null;
}
