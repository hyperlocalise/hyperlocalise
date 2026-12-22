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
  WorkspaceAutomationRecord,
  WorkspaceAutomationRunRecord,
} from "@/lib/agents/workspace-automation-types";
import type { WorkspaceAutomationWritePayload } from "@/lib/agents/workspace-automation-view-model";

import type { GoSvcPageQuery, GoSvcRequestOptions } from "./go-svc-client.types";
import { orgPath, type GoSvcRequest } from "./go-svc-request";

export type AutomationUpdateBody = Partial<Omit<WorkspaceAutomationWritePayload, "projectId">> & {
  /** Null detaches the project. */
  projectId?: string | null;
  /** The version the change was made from; go-svc refuses it when the automation has changed. */
  expectedConfigVersion?: number;
};

/** Workspace automations on go-svc's `/v1/orgs/{slug}/automations`. */
export class GoSvcAutomationApi {
  constructor(private readonly request: GoSvcRequest) {}

  list(
    organizationSlug: string,
    query: GoSvcPageQuery & { projectId?: string; status?: "active" | "paused" } = {},
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ automations: WorkspaceAutomationRecord[] }>(
      orgPath(organizationSlug, "automations"),
      { query, ...options },
    );
  }

  get(organizationSlug: string, automationId: string, options: GoSvcRequestOptions = {}) {
    return this.request.json<{
      automation: WorkspaceAutomationRecord;
      recentRuns: WorkspaceAutomationRunRecord[];
    }>(orgPath(organizationSlug, "automations", automationId), options);
  }

  create(
    organizationSlug: string,
    body: WorkspaceAutomationWritePayload,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ automation: WorkspaceAutomationRecord }>(
      orgPath(organizationSlug, "automations"),
      { method: "POST", body, ...options },
    );
  }

  update(
    organizationSlug: string,
    automationId: string,
    body: AutomationUpdateBody,
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ automation: WorkspaceAutomationRecord }>(
      orgPath(organizationSlug, "automations", automationId),
      { method: "PATCH", body, ...options },
    );
  }

  delete(organizationSlug: string, automationId: string, options: GoSvcRequestOptions = {}) {
    return this.request.empty(orgPath(organizationSlug, "automations", automationId), {
      method: "DELETE",
      ...options,
    });
  }
}
