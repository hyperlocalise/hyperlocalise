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

import type { WorkspacePlanLimits } from "@/lib/go-svc/go-svc-client.types";

/** Starter, with a seat left and no integrations left, for someone who can't change the plan. */
export const planLimitsFixture: WorkspacePlanLimits = {
  plan: { id: "starter", name: "Starter" },
  canChangePlan: false,
  adminNames: ["Mina Chen"],
  limits: [
    {
      featureId: "seats",
      used: 4,
      limit: 5,
      resetsAt: null,
      nextPlan: { id: "growth", name: "Growth", limit: null },
    },
    { featureId: "projects", used: 3, limit: null, resetsAt: null, nextPlan: null },
    {
      featureId: "integrations",
      used: 2,
      limit: 2,
      resetsAt: null,
      nextPlan: { id: "growth", name: "Growth", limit: 5 },
    },
    {
      featureId: "automations",
      used: 0,
      limit: 0,
      resetsAt: null,
      nextPlan: { id: "growth", name: "Growth", limit: 20 },
    },
    {
      featureId: "guideline_checks",
      used: 20,
      limit: 20,
      resetsAt: Date.UTC(2027, 0, 4, 12),
      nextPlan: { id: "growth", name: "Growth", limit: 2000 },
    },
  ],
  featurePlans: {
    ai_features: { id: "starter", name: "Starter" },
    guidelines: { id: "starter", name: "Starter" },
    "queries-board": { id: "starter", name: "Starter" },
    automations: { id: "growth", name: "Growth" },
    automation_workflow: { id: "growth", name: "Growth" },
    activity_log_export: { id: "enterprise", name: "Enterprise" },
  },
  requests: [],
};

/** go-svc's plan limits. An ask is kept, so that it still stands when the limits are read again. */
export function createPlanLimitsMswHandlers(change: Partial<WorkspacePlanLimits> = {}) {
  let limits = { ...planLimitsFixture, ...change };
  return [
    http.get("*/v1/orgs/:organizationSlug/plan-limits", () => HttpResponse.json(limits)),
    http.post("*/v1/orgs/:organizationSlug/plan-limits/requests", async ({ request }) => {
      const { featureId } = (await request.json()) as { featureId: string };
      const asked = {
        featureId,
        askedAt: new Date().toISOString(),
        byReader: true,
        askedByName: null,
      };
      limits = { ...limits, requests: [...limits.requests, asked] };
      return HttpResponse.json({ request: asked });
    }),
  ];
}
