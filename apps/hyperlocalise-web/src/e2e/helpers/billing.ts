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
const AUTUMN_MOCK_URL = process.env.E2E_AUTUMN_MOCK_URL ?? "http://localhost:4020";

/**
 * Puts a workspace on another plan in the stack's Autumn mock (docker/autumn-mock-e2e/server.mjs).
 * New workspaces are on Growth. public-api remembers for a minute whether a workspace has Queries,
 * so change the plan before the first call with one of its API keys.
 */
export async function setWorkspacePlan(organizationId: string, planId: "free" | "growth") {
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
  const response = await fetch(`${AUTUMN_MOCK_URL}/v1/customers.get`, {
    method: "POST",
    headers: { authorization: "Bearer e2e-mock", "content-type": "application/json" },
    body: JSON.stringify({ customer_id: organizationId }),
  });
  if (!response.ok) {
    throw new Error(`The Autumn mock answered ${response.status}: ${await response.text()}`);
  }
  const customer = (await response.json()) as { balances: Record<string, { usage: number }> };
  return customer.balances[featureId]?.usage ?? 0;
}

/** Spends all of a workspace's allowance of a feature, such as `guideline_checks`. */
export async function spendAllowance(organizationId: string, featureId: string) {
  const response = await fetch(`${AUTUMN_MOCK_URL}/v1/balances.track`, {
    method: "POST",
    headers: { authorization: "Bearer e2e-mock", "content-type": "application/json" },
    // More than any allowance of the mock's plans.
    body: JSON.stringify({
      customer_id: organizationId,
      feature_id: featureId,
      value: 1_000_000,
    }),
  });
  if (!response.ok) {
    throw new Error(`The Autumn mock answered ${response.status}: ${await response.text()}`);
  }
  const { balance } = (await response.json()) as { balance: { remaining: number } | null };
  if (balance?.remaining !== 0) {
    throw new Error(`The workspace's plan has no allowance of ${featureId} to spend`);
  }
}
