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
import { asc, eq } from "drizzle-orm";
import { vi } from "vite-plus/test";

import { db, schema } from "@/lib/database/client";

const AUTUMN_MOCK_URL = process.env.E2E_AUTUMN_MOCK_URL ?? "http://localhost:4020";

/**
 * Puts a workspace on another plan in the stack's Autumn mock (docker/autumn-mock-e2e/server.mjs).
 * New workspaces are on Growth. public-api remembers for a minute whether a workspace has Queries,
 * so change the plan before the first call with one of its API keys.
 */
export async function setWorkspacePlan(
  organizationId: string,
  planId: "free" | "growth" | "enterprise",
) {
  const response = await fetch(`${AUTUMN_MOCK_URL}/v1/billing.attach`, {
    method: "POST",
    headers: { authorization: "Bearer e2e-mock", "content-type": "application/json" },
    body: JSON.stringify({ customer_id: organizationId, plan_id: planId }),
  });
  if (!response.ok) {
    throw new Error(`The Autumn mock answered ${response.status}: ${await response.text()}`);
  }
}

/** How much of a feature, such as `translation_jobs`, the Autumn mock has charged a workspace. */
export async function readBilledUsage(organizationId: string, featureId: string) {
  return (await readCustomer(organizationId)).balances[featureId]?.usage ?? 0;
}

/** The plan the Autumn mock has a workspace on, and when it was canceled, or null. */
export async function readSubscription(organizationId: string) {
  const [subscription] = (await readCustomer(organizationId)).subscriptions;
  return { planId: subscription!.plan_id, canceledAt: subscription!.canceled_at };
}

async function readCustomer(organizationId: string) {
  const response = await fetch(`${AUTUMN_MOCK_URL}/v1/customers.get`, {
    method: "POST",
    headers: { authorization: "Bearer e2e-mock", "content-type": "application/json" },
    body: JSON.stringify({ customer_id: organizationId }),
  });
  if (!response.ok) {
    throw new Error(`The Autumn mock answered ${response.status}: ${await response.text()}`);
  }
  return (await response.json()) as {
    balances: Record<string, { usage: number }>;
    subscriptions: { plan_id: string; canceled_at: number | null }[];
  };
}

/** Spends all of a workspace's allowance of a feature, such as `guideline_checks`. */
export async function spendAllowance(organizationId: string, featureId: string) {
  // More than any allowance of the mock's plans.
  if ((await trackUsage(organizationId, featureId, 1_000_000)) !== 0) {
    throw new Error(`The workspace's plan has no allowance of ${featureId} to spend`);
  }
}

/** Spends a workspace's allowance of a feature until only this much is left. */
export async function spendAllowanceDownTo(
  organizationId: string,
  featureId: string,
  left: number,
) {
  // Tracking nothing says what is left.
  const remaining = await trackUsage(organizationId, featureId, 0);
  await trackUsage(organizationId, featureId, remaining - left);
}

/** Charges a workspace for a feature, and returns what is left of its allowance. */
async function trackUsage(organizationId: string, featureId: string, value: number) {
  const response = await fetch(`${AUTUMN_MOCK_URL}/v1/balances.track`, {
    method: "POST",
    headers: { authorization: "Bearer e2e-mock", "content-type": "application/json" },
    body: JSON.stringify({ customer_id: organizationId, feature_id: featureId, value }),
  });
  if (!response.ok) {
    throw new Error(`The Autumn mock answered ${response.status}: ${await response.text()}`);
  }
  const { balance } = (await response.json()) as { balance: { remaining: number } | null };
  if (!balance) throw new Error(`The workspace's plan has no allowance of ${featureId}`);
  return balance.remaining;
}

/** Whether the stack has the private billing service: scripts/e2e.sh adds it for E2E_BILLING_REPO. */
export const HAS_BILLING_SERVICE = Boolean(process.env.E2E_BILLING_REPO);

/** The usage a workspace recorded for the billing service, with the ledger line of each record. */
export async function readRecordedCharges(organizationId: string) {
  const { usageOutbox, workLedger } = schema;
  return db
    .select({
      status: usageOutbox.status,
      lastError: usageOutbox.lastError,
      lineItemId: workLedger.lineItemId,
      jobId: workLedger.jobId,
      amountUsd: usageOutbox.amountUsd,
      ledgerUsd: workLedger.amountUsd,
    })
    .from(usageOutbox)
    .leftJoin(workLedger, eq(workLedger.operationKey, usageOutbox.operationKey))
    .where(eq(usageOutbox.organizationId, organizationId))
    .orderBy(asc(usageOutbox.createdAt));
}

/** Waits until go-svc has sent all of a workspace's usage, and the billing service has charged it. */
export async function waitForCharges(organizationId: string) {
  return vi.waitFor(
    async () => {
      const charges = await readRecordedCharges(organizationId);
      const waiting = charges.filter(({ status }) => status !== "sent");
      if (charges.length === 0 || waiting.length > 0) {
        throw new Error(`Usage is not charged yet: ${JSON.stringify(waiting)}`);
      }
      return charges;
    },
    { timeout: 60_000, interval: 500 },
  );
}
