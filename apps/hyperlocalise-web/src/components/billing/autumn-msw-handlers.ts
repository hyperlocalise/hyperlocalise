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
import { http, HttpResponse } from "msw";

import { autumnFeatureIds } from "@/lib/billing/autumn-ids";
import { AUTUMN_API_PATH_PREFIX } from "@/lib/billing/autumn-public-config";

/** Sample billing data for stories: a Growth workspace part-way through its cycle. */
const CYCLE_START = Date.UTC(2026, 10, 28);
const CYCLE_END = Date.UTC(2026, 11, 28);

export type AutumnStoryCreditState = "active" | "nearLimit" | "usedUp" | "overage" | "unlimited";

const creditBalances: Record<AutumnStoryCreditState, Record<string, unknown>> = {
  active: { usage: 42.1, granted: 100, remaining: 57.9 },
  nearLimit: { usage: 96.4, granted: 100, remaining: 3.6 },
  usedUp: { usage: 100, granted: 100, remaining: 0 },
  /** A contract that allows more usage than its credit. */
  overage: { usage: 114.25, granted: 100, remaining: 0, overageAllowed: true },
  unlimited: { usage: 18.25, granted: 0, remaining: 0, unlimited: true },
};

export function buildAutumnStoryCustomer(state: AutumnStoryCreditState = "active") {
  // Only contracts go past their credit.
  const plan =
    state === "overage"
      ? { id: "enterprise", name: "Enterprise" }
      : { id: "growth", name: "Growth" };
  return {
    id: "org_story",
    subscriptions: [
      {
        planId: plan.id,
        status: "active",
        plan: { name: plan.name },
        canceledAt: null,
        currentPeriodStart: CYCLE_START,
        currentPeriodEnd: CYCLE_END,
      },
    ],
    balances: {
      [autumnFeatureIds.aiTokens]: { ...creditBalances[state], nextResetAt: CYCLE_END },
      [autumnFeatureIds.seats]: { usage: 4, granted: 10, remaining: 6, nextResetAt: null },
      [autumnFeatureIds.projects]: { usage: 3, granted: 10, remaining: 7, nextResetAt: null },
      [autumnFeatureIds.automations]: { usage: 8, granted: 20, remaining: 12, nextResetAt: null },
    },
    invoices: [
      {
        id: "inv_story_1",
        planIds: [plan.id],
        stripeId: "in_story_1",
        status: "paid",
        total: 99,
        amountPaid: 99,
        refundedAmount: 0,
        currency: "usd",
        createdAt: CYCLE_START,
      },
    ],
  };
}

const storyPlans = [
  { id: "starter", name: "Starter", description: "For small teams getting started" },
  { id: "growth", name: "Growth", description: "For teams shipping in many languages" },
  { id: "scale", name: "Scale", description: "For larger localization programs" },
];

/** Answers the Autumn client's customer and plan requests in Storybook. */
export function autumnMswHandlers(state: AutumnStoryCreditState = "active") {
  return [
    http.post(`*${AUTUMN_API_PATH_PREFIX}/getOrCreateCustomer`, () =>
      HttpResponse.json(buildAutumnStoryCustomer(state)),
    ),
    http.post(`*${AUTUMN_API_PATH_PREFIX}/listPlans`, () =>
      HttpResponse.json({ list: storyPlans }),
    ),
  ];
}
