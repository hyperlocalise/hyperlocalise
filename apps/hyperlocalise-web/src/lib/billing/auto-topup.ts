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
import { z } from "zod";

import { getAutumnApiUrl } from "@/lib/billing/autumn-config";
import { autumnFeatureIds, autumnPlanIds } from "@/lib/billing/autumn-ids";
import { env } from "@/lib/env";
import { createLogger } from "@/lib/log";

const logger = createLogger("auto-topup");

/** The first version we know to say why top-ups are paused. autumn-js doesn't have it yet. */
const API_VERSION = "2.8.0";
const TIMEOUT_MS = 5_000;

const customerSchema = z.object({
  payment_method: z.unknown(),
  subscriptions: z
    .array(
      z.object({
        plan_id: z.string(),
        status: z.string(),
        add_on: z.boolean().nullish(),
        plan: z
          .object({
            items: z.array(
              z.object({
                feature_id: z.string().nullish(),
                price: z
                  .object({ interval: z.string().nullish(), billing_method: z.string().nullish() })
                  .nullish(),
              }),
            ),
          })
          .nullish(),
      }),
    )
    .nullish(),
  billing_controls: z
    .object({
      auto_topups: z
        .array(
          z.object({
            feature_id: z.string(),
            enabled: z.boolean(),
            threshold: z.number(),
            quantity: z.number(),
            purchase_limit: z
              .object({
                limit_type: z.string().nullish(),
                interval: z.string().nullish(),
                limit: z.number().nullish(),
                amount: z.number().nullish(),
                count: z.number().nullish(),
                next_reset_at: z.number().nullish(),
              })
              .nullish(),
            suspension: z.unknown(),
          }),
        )
        .nullish(),
    })
    .nullish(),
});

type AutoTopupCustomer = z.infer<typeof customerSchema>;

const FREE_PLAN = new RegExp(`^${autumnPlanIds.free}([_-]|$)`, "i");

function sellsAiCredit({ subscriptions }: AutoTopupCustomer) {
  return (subscriptions ?? []).some(
    ({ plan_id, status, add_on, plan }) =>
      status === "active" &&
      !add_on &&
      !FREE_PLAN.test(plan_id) &&
      plan?.items.some(
        ({ feature_id, price }) =>
          feature_id === autumnFeatureIds.aiTokens &&
          price?.interval === "one_off" &&
          price.billing_method === "prepaid",
      ),
  );
}

function aiCreditTopup(customer: AutoTopupCustomer) {
  return customer.billing_controls?.auto_topups?.find(
    ({ feature_id }) => feature_id === autumnFeatureIds.aiTokens,
  );
}

/** The same rule as `WillTopUp` in `internal/autumn/autotopup.go`. Change both together. */
export function willTopUp(customer: AutoTopupCustomer): boolean {
  const settings = aiCreditTopup(customer);
  if (!settings?.enabled || settings.threshold <= 0 || settings.suspension != null) return false;
  if (customer.payment_method == null || !sellsAiCredit(customer)) return false;
  const limit = settings.purchase_limit;
  if (limit?.limit == null) return true;
  // Autumn may start the next period only when it tops up again, so the old numbers don't count.
  if (limit.next_reset_at != null && limit.next_reset_at < Date.now()) {
    return limit.limit_type !== "amount" || settings.quantity <= limit.limit;
  }
  return limit.limit_type === "amount"
    ? (limit.amount ?? 0) + settings.quantity <= limit.limit
    : (limit.count ?? 0) < limit.limit;
}

/** Null for a workspace Autumn doesn't know. An error never holds Autumn's answer. */
async function callAutumn(
  path: "/v1/customers.get" | "/v1/customers.update",
  body: unknown,
  secretKey: string,
  signal?: AbortSignal,
): Promise<unknown> {
  const timeout = AbortSignal.timeout(TIMEOUT_MS);
  const response = await fetch(new URL(path, getAutumnApiUrl() ?? "https://api.useautumn.com"), {
    method: "POST",
    headers: {
      authorization: `Bearer ${secretKey}`,
      "content-type": "application/json",
      "x-api-version": API_VERSION,
    },
    body: JSON.stringify(body),
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`Autumn answered ${response.status}`);
  return response.json();
}

async function readCustomer(organizationId: string, secretKey: string, signal?: AbortSignal) {
  const answer = await callAutumn(
    "/v1/customers.get",
    {
      customer_id: organizationId,
      expand: [
        "payment_method",
        "subscriptions.plan",
        "billing_controls.auto_topups.purchase_limit",
      ],
    },
    secretKey,
    signal,
  );
  return answer === null ? null : customerSchema.parse(answer);
}

/**
 * Whether a workspace that is out of AI credit is about to get more. Autumn tops up when usage is
 * charged, so refusing work at an empty balance would keep it empty. False when it can't be read.
 */
export async function autoTopupIsComing(
  organizationId: string,
  secretKey: string,
  signal?: AbortSignal,
): Promise<boolean> {
  // Nothing would turn it off when each top-up fails, and AI work would go on unpaid.
  if (!env.AUTUMN_WEBHOOK_SECRET) return false;
  try {
    const customer = await readCustomer(organizationId, secretKey, signal);
    return customer !== null && willTopUp(customer);
  } catch (error) {
    // The answer holds balances and payment details, so only the kind of error is logged.
    logger.warn(
      { organizationId, error: error instanceof Error ? error.name : "unknown" },
      "auto top-up not read",
    );
    return false;
  }
}

/** Turns it off and keeps the amounts, so that people can turn it on again. */
export async function turnOffAutoTopup(organizationId: string, secretKey: string): Promise<void> {
  const customer = await readCustomer(organizationId, secretKey);
  const settings = customer && aiCreditTopup(customer);
  if (!settings?.enabled) return;
  const { feature_id, threshold, quantity, purchase_limit: limit } = settings;
  await callAutumn(
    "/v1/customers.update",
    {
      customer_id: organizationId,
      billing_controls: {
        auto_topups: [
          {
            feature_id,
            enabled: false,
            threshold,
            quantity,
            // Without what was charged so far, which sending would change.
            ...(limit?.limit != null && {
              purchase_limit: {
                limit_type: limit.limit_type ?? undefined,
                interval: limit.interval ?? undefined,
                limit: limit.limit,
              },
            }),
          },
        ],
      },
    },
    secretKey,
  );
}
