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

/** A model of the AI credit feature, in the form of docker/autumn-mock-e2e/models.json. */
export type CreditModel = { input_cost: number; output_cost: number; markup: number };

/**
 * Puts a workspace on another plan in the stack's Autumn mock (docker/autumn-mock-e2e/server.mjs).
 * New workspaces are on Growth. public-api remembers for a minute whether a workspace has Queries,
 * so change the plan before the first call with one of its API keys. `ownModels` are the workspace's
 * own AI credit models, by name. They replace all of the mock's, and `defaultMarkup` is for the models
 * that they lack. `overageLimitUsd` is how far the workspace may go past its AI credit.
 */
export async function setWorkspacePlan(
  organizationId: string,
  planId: "free" | "pro" | "growth" | "enterprise",
  {
    ownModels,
    defaultMarkup,
    overageLimitUsd,
  }: {
    ownModels?: Record<string, CreditModel>;
    defaultMarkup?: number;
    overageLimitUsd?: number;
  } = {},
) {
  const customize = ownModels && {
    items: [
      {
        feature_id: "ai_tokens",
        feature_override: {
          markups: { model_markups: ownModels, default_markup: defaultMarkup },
        },
      },
    ],
  };
  await change("billing.attach", { customer_id: organizationId, plan_id: planId, customize });
  if (overageLimitUsd !== undefined) {
    await change("customers.update", {
      customer_id: organizationId,
      billing_controls: {
        spend_limits: [{ feature_id: "ai_tokens", enabled: true, overage_limit: overageLimitUsd }],
      },
    });
  }
}

async function change(call: "billing.attach" | "customers.update", body: unknown) {
  const response = await fetch(`${AUTUMN_MOCK_URL}/v1/${call}`, {
    method: "POST",
    headers: { authorization: "Bearer e2e-mock", "content-type": "application/json" },
    body: JSON.stringify(body),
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
