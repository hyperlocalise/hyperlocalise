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
/**
 * AI usage in a workspace with the usage billing flag: the app records it, go-svc sends it, and the
 * private billing service charges it and writes the ledger. Only in a stack with that service: set
 * E2E_BILLING_REPO. What happens when a charge fails is in the billing tests, which scripts/e2e.sh runs
 * after these.
 */
import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vite-plus/test";

import { db, schema } from "@/lib/database/client";
import {
  WORKSPACE_FILE_TRANSLATION_PIPELINE_FLAG,
  WORKSPACE_USAGE_BILLING_FLAG,
} from "@/lib/flags/workos-flag-entities";

import { useE2eBrowser } from "../fixtures/browser";
import {
  HAS_BILLING_SERVICE,
  readBilledUsage,
  readRecordedCharges,
  waitForCharges,
} from "../helpers/billing";
import {
  addSourceFile,
  type JobWorkspace,
  PIPELINE_RUN,
  signInToNewWorkspace,
  startFileJob,
  waitForFileJob,
} from "../helpers/file-job-fixture";
import { enableWorkspaceFlag } from "../helpers/workspace-flags";

const TEST_TIMEOUT = 300_000;

/** Has AI translate a file, and returns the job and what Autumn took for it. */
async function translateFile(workspace: JobWorkspace) {
  const file = await addSourceFile(workspace, {
    strings: { save: "Save your changes", close: "Close the window" },
  });
  const { organizationId } = file;
  const before = await readBilledUsage(organizationId, "ai_tokens");
  const jobId = await startFileJob(file);
  const job = await waitForFileJob(jobId);
  expect(job).toMatchObject({ status: "succeeded", lastError: null });
  return {
    jobId,
    organizationId,
    runId: job.runId,
    readChargedUsd: async () => (await readBilledUsage(organizationId, "ai_tokens")) - before,
  };
}

async function readAiUsageEvents(jobId: string) {
  const events = await db
    .select({ feature: schema.usageEvents.featureId, status: schema.usageEvents.status })
    .from(schema.usageEvents)
    .where(eq(schema.usageEvents.jobId, jobId));
  return events.filter(({ feature }) => feature === "ai_tokens");
}

describe.skipIf(!HAS_BILLING_SERVICE)("billing service", () => {
  useE2eBrowser();
  let workspace: JobWorkspace;

  beforeAll(async () => {
    workspace = await signInToNewWorkspace();
  }, 180_000);

  it(
    "leaves a workspace without the flag to the old charge",
    async () => {
      const job = await translateFile(workspace);
      expect(await readAiUsageEvents(job.jobId)).toEqual([
        { feature: "ai_tokens", status: "tracking_succeeded" },
      ]);
      expect(await job.readChargedUsd()).toBeGreaterThan(0);
      expect(await readRecordedCharges(job.organizationId)).toEqual([]);
    },
    TEST_TIMEOUT,
  );

  describe.each([
    { place: "the sandbox", flags: [WORKSPACE_USAGE_BILLING_FLAG], pipeline: false },
    {
      place: "the queued pipeline",
      flags: [WORKSPACE_USAGE_BILLING_FLAG, WORKSPACE_FILE_TRANSLATION_PIPELINE_FLAG],
      pipeline: true,
    },
  ])("with the flag, for a job in $place", ({ flags, pipeline }) => {
    it(
      "charges the AI once, and the ledger says what Autumn took",
      async () => {
        const flagged = await signInToNewWorkspace();
        for (const flag of flags) await enableWorkspaceFlag(flagged.identity, flag);

        const job = await translateFile(flagged);
        expect(PIPELINE_RUN.test(job.runId ?? "")).toBe(pipeline);

        const charges = await waitForCharges(job.organizationId);
        for (const charge of charges) {
          expect(charge).toMatchObject({
            lineItemId: "ai.translate.tokens",
            jobId: job.jobId,
            lastError: null,
          });
          expect(charge.ledgerUsd).toBe(charge.amountUsd);
        }
        const ledgerUsd = charges.reduce((sum, { ledgerUsd: usd }) => sum + Number(usd), 0);
        expect(ledgerUsd).toBeGreaterThan(0);
        // The old charge would come on top.
        expect(await job.readChargedUsd()).toBeCloseTo(ledgerUsd, 9);
      },
      TEST_TIMEOUT,
    );
  });
});
