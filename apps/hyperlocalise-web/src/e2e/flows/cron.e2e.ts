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
import { randomUUID } from "node:crypto";

import { eq } from "drizzle-orm";
import { describe, expect, it } from "vite-plus/test";

import { db, schema } from "@/lib/database/client";
import { insertJobs, updateJobs } from "@/lib/job-change-events/job-writes";

import { getE2ePage, loginAsAdmin, useE2eBrowser } from "../fixtures/browser";
import { runCron } from "../helpers/cron";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";

async function readStatus(jobId: string) {
  const [job] = await db
    .select({ status: schema.jobs.status })
    .from(schema.jobs)
    .where(eq(schema.jobs.id, jobId));
  return job?.status;
}

describe("scheduled jobs", () => {
  useE2eBrowser();

  // @journey edit.done
  it("opens a waiting task once the step before it is done", async () => {
    const identity = await loginAsAdmin(getE2ePage());
    const { organizationId, projectId, userId } = await provisionNativeProjectFixture(
      identity,
      "Cron E2E",
    );
    const task = {
      organizationId,
      projectId,
      ownerUserId: userId,
      assigneeType: "user" as const,
      kind: "proofread" as const,
    };
    const postEditId = `job_${randomUUID()}`;
    const proofreadId = `job_${randomUUID()}`;
    await insertJobs(db, {
      values: {
        ...task,
        id: postEditId,
        status: "waiting_for_review",
        inputPayload: { metadata: { workflowTaskStep: "edit" } },
      },
    });
    await insertJobs(db, {
      values: {
        ...task,
        id: proofreadId,
        status: "queued",
        afterJobId: postEditId,
        inputPayload: { metadata: { workflowTaskStep: "proofread" } },
      },
    });

    await runCron("job-change-events");
    expect(await readStatus(proofreadId)).toBe("queued");

    await updateJobs(db, {
      set: { status: "succeeded", completedAt: new Date() },
      where: eq(schema.jobs.id, postEditId),
    });
    await runCron("job-change-events");
    expect(await readStatus(proofreadId)).toBe("waiting_for_review");
  }, 240_000);
});
