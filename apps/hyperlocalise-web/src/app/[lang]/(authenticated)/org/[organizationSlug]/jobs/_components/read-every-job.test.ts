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
import { describe, expect, it, vi } from "vite-plus/test";

import { JOB_STEP, MAX_DOWNLOADED_JOBS, readEveryJob } from "./read-every-job";

const jobs = (count: number, from = 0) =>
  Array.from({ length: count }, (_, index) => ({ id: String(from + index).padStart(6, "0") }));

const service = (all: { id: string }[]) =>
  vi.fn(async (after: string) => all.filter(({ id }) => id > after).slice(0, JOB_STEP));

describe("readEveryJob", () => {
  it("reads on after the last job until a step is not full", async () => {
    const all = jobs(250);
    const readStep = service(all);
    const onRead = vi.fn();
    expect(await readEveryJob(readStep, onRead)).toEqual({ jobs: all, isTooMany: false });
    expect(readStep.mock.calls).toEqual([[""], ["000099"], ["000199"]]);
    expect(onRead.mock.calls).toEqual([[100], [200], [250]]);
  });

  it("asks once more when the last step is full", async () => {
    const readStep = service(jobs(JOB_STEP));
    expect((await readEveryJob(readStep, () => {})).jobs).toHaveLength(JOB_STEP);
    expect(readStep).toHaveBeenCalledTimes(2);
  });

  it("gives no jobs instead of a part of too many", async () => {
    const read = await readEveryJob(service(jobs(MAX_DOWNLOADED_JOBS + 1)), () => {});
    expect(read).toEqual({ jobs: [], isTooMany: true });
  });

  it("fails when the service does not know steps", async () => {
    await expect(
      readEveryJob(
        async () => jobs(JOB_STEP),
        () => {},
      ),
    ).rejects.toThrow("jobs_not_read_in_steps");
  });
});
