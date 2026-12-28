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
import type {
  GoSvcRequestOptions,
  PlanRequest,
  PlanRequestFeature,
  WorkspacePlanLimits,
  WorkspaceResourceUsage,
} from "./go-svc-client.types";
import { orgPath, type GoSvcRequest } from "./go-svc-request";

export class GoSvcBillingApi {
  constructor(private readonly request: GoSvcRequest) {}

  resourceUsage(organizationSlug: string, options: GoSvcRequestOptions = {}) {
    return this.request.json<{ resourceUsage: WorkspaceResourceUsage }>(
      orgPath(organizationSlug, "billing", "resource-usage"),
      options,
    );
  }

  /** What is left of the plan, without amounts of money. For everyone in the workspace. */
  planLimits(organizationSlug: string, options: GoSvcRequestOptions = {}) {
    return this.request.json<WorkspacePlanLimits>(
      orgPath(organizationSlug, "plan-limits"),
      options,
    );
  }

  /** Asks the admins for a bigger plan. For people who can't change it themselves. */
  requestPlanChange(
    organizationSlug: string,
    featureId: PlanRequestFeature,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ request: PlanRequest }>(
      orgPath(organizationSlug, "plan-limits", "requests"),
      { method: "POST", body: { featureId }, ...options },
    );
  }

  /**
   * Server only, with a service token. Takes and returns protobuf JSON: call `authorizeUsage` in
   * `lib/billing/meter.ts` instead, which has the message types.
   */
  authorizeUsage(request: unknown, options: GoSvcRequestOptions = {}) {
    return this.request.json<unknown>("/internal/billing/authorize", {
      method: "POST",
      body: request,
      ...options,
    });
  }
}
