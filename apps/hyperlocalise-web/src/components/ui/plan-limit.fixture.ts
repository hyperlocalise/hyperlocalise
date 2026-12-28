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
import type { PlanLimit, PlanLimitProps, PlanWayOut } from "./plan-limit";

export const changePlanFixture: PlanWayOut = {
  can: "change",
  href: "/org/acme/settings/billing#available-plans",
};

export const askAdminFixture = (
  change: Partial<Extract<PlanWayOut, { can: "ask" }>> = {},
): PlanWayOut => ({
  can: "ask",
  adminNames: ["Mina Chen"],
  askedAt: null,
  onAsk: () => {},
  ...change,
});

/** Seats on Starter, unless the story says something else. */
export const planLimitFixture = (
  limit: Partial<PlanLimit> = {},
  wayOut: PlanWayOut = changePlanFixture,
): PlanLimitProps => ({
  limit: {
    kind: "seats",
    used: 4,
    limit: 5,
    plan: "Starter",
    nextPlan: { name: "Growth", limit: null },
    ...limit,
  },
  wayOut,
});
