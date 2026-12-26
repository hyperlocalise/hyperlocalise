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
import "dotenv/config";

import { randomUUID } from "node:crypto";

import { eq, inArray } from "drizzle-orm";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { createAuthTestFixture } from "@/api/test-auth.fixture";
import { db, schema } from "@/lib/database/client";

import { recordMeterOnlyAiUsage, trackAiCreditUsageInAutumn } from "./usage-control";

/**
 * Follows AI usage from the web app to the ledger, through the real go-svc worker and the private
 * billing service. That service's repository runs it: see docs/contributing/usage-metering.mdx.
 */
const setupUrl = process.env.BILLING_E2E_URL;

const DELIVERY_TIMEOUT_MS = 45_000;
const TEST_TIMEOUT_MS = 60_000;

const flag = vi.hoisted(() => ({ on: false }));
vi.mock("./usage-billing-flag", () => ({ isUsageBillingEnabled: async () => flag.on }));

const authFixture = createAuthTestFixture();

afterEach(async () => {
  flag.on = false;
  await authFixture.cleanup();
});

const usage = {
  tokenUsage: { inputTokens: 40, outputTokens: 60, totalTokens: 100 },
  meter: { lineItemId: "ai.translate.tokens" as const },
  source: "translation_job_complete",
  modelId: "openai/gpt-6-luna",
  credentialSource: "gateway" as const,
};

type Charge = Parameters<typeof trackAiCreditUsageInAutumn>[0];

async function openWorkspace(faults: Record<string, number> = {}) {
  const { organization } = await authFixture.createLocalWorkosIdentity();
  const organizationId = organization.id;
  const parentOperationKey = `usage_${randomUUID()}`;
  const workspaceUrl = `${setupUrl}/e2e/workspaces/${organizationId}`;
  const setup = await fetch(workspaceUrl, {
    method: "PUT",
    body: JSON.stringify({ plan: "growth", balanceUsd: 10, faults }),
  });
  expect(setup.status).toBe(204);

  const readRows = () =>
    db
      .select()
      .from(schema.usageOutbox)
      .where(eq(schema.usageOutbox.organizationId, organizationId))
      .orderBy(schema.usageOutbox.operationKey);

  return {
    readRows,
    /** Charges the same work every time, as a retry does. */
    attempt: (flagOn: boolean, extra: Partial<Charge> = {}) => {
      flag.on = flagOn;
      return trackAiCreditUsageInAutumn({ organizationId, parentOperationKey, ...usage, ...extra });
    },
    attemptMeterOnly: (flagOn: boolean) => {
      flag.on = flagOn;
      return recordMeterOnlyAiUsage({ organizationId, parentOperationKey, ...usage });
    },
    /** Everything Autumn took, the old way and through the billing service. */
    taken: async () => {
      const response = await fetch(workspaceUrl);
      return (await response.json()) as { charges: number; requests: number; chargedUsd: string };
    },
    /** Waits until the billing service has every row, and returns them with their ledger lines. */
    deliver: async () => {
      await vi.waitUntil(async () => (await readRows()).every((row) => row.status === "sent"), {
        timeout: DELIVERY_TIMEOUT_MS,
        interval: 200,
      });
      const rows = await readRows();
      const lines = await db
        .select()
        .from(schema.workLedger)
        .where(
          inArray(
            schema.workLedger.operationKey,
            rows.map((row) => row.operationKey),
          ),
        )
        .orderBy(schema.workLedger.operationKey);
      expect(lines.map((line) => [line.operationKey, line.amountUsd])).toEqual(
        rows.map((row) => [row.operationKey, row.amountUsd]),
      );
      return lines;
    },
  };
}

function totalUsd(lines: { amountUsd: string }[]) {
  return lines.reduce((sum, line) => sum + Number(line.amountUsd), 0);
}

describe.skipIf(!setupUrl)("billing end to end", { timeout: TEST_TIMEOUT_MS }, () => {
  it.each([
    ["stays off", [false, false]],
    ["is turned on between two attempts", [false, true]],
  ])("charges once the old way when the flag %s", async (_, attempts) => {
    const workspace = await openWorkspace();
    for (const flagOn of attempts) {
      expect(await workspace.attempt(flagOn)).toMatchObject({ ok: true });
    }

    expect(await workspace.readRows()).toEqual([]);
    expect(await workspace.taken()).toMatchObject({ charges: 1, requests: 1 });
  });

  it.each([
    ["stays on", [true, true]],
    ["is turned off between two attempts", [true, false]],
  ])("charges once through the billing service when the flag %s", async (_, attempts) => {
    const workspace = await openWorkspace();
    for (const flagOn of attempts) {
      expect(await workspace.attempt(flagOn)).toMatchObject({ ok: true });
    }

    const lines = await workspace.deliver();
    expect(lines).toHaveLength(1);
    const taken = await workspace.taken();
    expect(taken).toMatchObject({ charges: 1, requests: 1 });
    expect(totalUsd(lines)).toBeGreaterThan(0);
    expect(totalUsd(lines)).toBeCloseTo(Number(taken.chargedUsd), 9);
  });

  it("finishes a refused charge the old way when the flag is turned on before the retry", async () => {
    const workspace = await openWorkspace({ autumn_refuses: 1 });
    expect(await workspace.attempt(false)).toMatchObject({ ok: false });
    expect(await workspace.attempt(true)).toMatchObject({ ok: true });

    expect(await workspace.readRows()).toEqual([]);
    expect(await workspace.taken()).toMatchObject({ charges: 1 });
  });

  it("charges each part of a long job once", async () => {
    const workspace = await openWorkspace();
    const tokenUsage = { inputTokens: 170_001, outputTokens: 10, totalTokens: 170_011 };
    await workspace.attempt(true, { tokenUsage });
    await workspace.attempt(true, { tokenUsage });

    const lines = await workspace.deliver();
    expect(lines).toHaveLength(2);
    const taken = await workspace.taken();
    expect(taken).toMatchObject({ charges: 2, requests: 2 });
    expect(totalUsd(lines)).toBeCloseTo(Number(taken.chargedUsd), 9);
  });

  it("records work on the workspace's own key and charges nothing", async () => {
    const workspace = await openWorkspace();
    await workspace.attempt(true, { credentialSource: "byok" });

    const lines = await workspace.deliver();
    expect(lines).toHaveLength(1);
    expect(totalUsd(lines)).toBe(0);
    expect(await workspace.taken()).toMatchObject({ requests: 0 });
  });

  it("charges work that was free before only while the flag is on", async () => {
    const workspace = await openWorkspace();
    await workspace.attemptMeterOnly(false);
    expect(await workspace.taken()).toMatchObject({ requests: 0 });

    await workspace.attemptMeterOnly(true);
    await workspace.attemptMeterOnly(true);
    expect(await workspace.deliver()).toHaveLength(1);
    expect(await workspace.taken()).toMatchObject({ charges: 1, requests: 1 });
  });
});
