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
  OverviewActivityItem,
  OverviewAutomationItem,
  OverviewBoardItem,
  OverviewPersonal,
  OverviewProjectItem,
  OverviewRisks,
  OverviewSummary,
  OverviewWorkload,
  WorkspaceOverviewSnapshot,
} from "@/packages/workspace/viewing-overview/overview";

import type { GoSvcRequestOptions } from "./go-svc-client.types";
import { orgPath, type GoSvcJsonRequest, type GoSvcRequest } from "./go-svc-request";

export class GoSvcOverviewApi {
  constructor(private readonly request: GoSvcRequest) {}

  metrics(organizationSlug: string, options: GoSvcRequestOptions = {}) {
    return this.request.json<{ metrics: WorkspaceOverviewSnapshot["metrics"] }>(
      orgPath(organizationSlug, "overview", "metrics"),
      options,
    );
  }

  activity(organizationSlug: string, options: GoSvcRequestOptions = {}) {
    return this.request.json<{ activity: OverviewActivityItem[] }>(
      orgPath(organizationSlug, "overview", "activity"),
      options,
    );
  }

  projects(organizationSlug: string, options: GoSvcJsonRequest = {}) {
    return this.request.json<{ projects: OverviewProjectItem[] }>(
      orgPath(organizationSlug, "overview", "projects"),
      options,
    );
  }

  board(organizationSlug: string, options: GoSvcRequestOptions = {}) {
    return this.request.json<{ board: OverviewBoardItem[] }>(
      orgPath(organizationSlug, "overview", "board"),
      options,
    );
  }

  automations(organizationSlug: string, options: GoSvcRequestOptions = {}) {
    return this.request.json<{ automations: OverviewAutomationItem[] }>(
      orgPath(organizationSlug, "overview", "automations"),
      options,
    );
  }

  /** Open work, setup steps and outcomes of the whole workspace. */
  summary(organizationSlug: string, options: GoSvcRequestOptions = {}) {
    return this.request.json<{ summary: OverviewSummary }>(
      orgPath(organizationSlug, "overview", "summary"),
      options,
    );
  }

  /** Unresolved late or failed work, whatever its age. */
  risks(organizationSlug: string, options: GoSvcRequestOptions = {}) {
    return this.request.json<{ risks: OverviewRisks }>(
      orgPath(organizationSlug, "overview", "risks"),
      options,
    );
  }

  /** The reader's own results, and their queries nobody has answered. */
  personal(organizationSlug: string, options: GoSvcRequestOptions = {}) {
    return this.request.json<{ personal: OverviewPersonal }>(
      orgPath(organizationSlug, "overview", "personal"),
      options,
    );
  }

  /** What is left in the reader's own open tasks. Tasks it cannot count are left out. */
  workload(organizationSlug: string, jobIds: readonly string[], options: GoSvcRequestOptions = {}) {
    return this.request.json<{ workload: OverviewWorkload[] }>(
      orgPath(organizationSlug, "overview", "workload"),
      { ...options, query: { job: [...jobIds] } },
    );
  }
}
