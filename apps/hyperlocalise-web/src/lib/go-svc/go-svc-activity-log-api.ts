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
import type { ActivityHistoryLimit } from "@/lib/activity-log/activity-history-limit";

import type {
  ActivityLogItem,
  ActivityLogQuery,
  GoSvcRecord,
  GoSvcRequestOptions,
} from "./go-svc-client.types";
import { orgPath, type GoSvcRequest } from "./go-svc-request";

/** A file of the activity log, which is written in the background and kept for a week. */
export type ActivityLogExport = {
  id: string;
  status: "queued" | "running" | "succeeded" | "failed" | "cancelled";
  from: string;
  /** The first moment after the exported days. */
  to: string;
  /** Empty when the person's account is gone. */
  createdByName: string;
  createdAt: string;
  /** When the file is deleted. Null until there is one. */
  expiresAt: string | null;
  filename: string | null;
  rows: number | null;
  bytes: number | null;
  /** What went wrong, in words for the person. */
  error: string | null;
};

export class GoSvcActivityLogApi {
  constructor(private readonly request: GoSvcRequest) {}

  list(organizationSlug: string, query: ActivityLogQuery = {}, options: GoSvcRequestOptions = {}) {
    return this.request.json<
      {
        activityLogs: ActivityLogItem[];
        actors: GoSvcRecord[];
        nextCursor?: string | null;
      } & ActivityHistoryLimit
    >(orgPath(organizationSlug, "activity-logs"), {
      // The list has words for event types it doesn't know. go-svc keeps some from clients without.
      query: { ...query, newEventTypes: true },
      ...options,
    });
  }

  /** The files of the last week. `available` says whether the plan can make a new one. */
  exports(organizationSlug: string, options: GoSvcRequestOptions = {}) {
    return this.request.json<{ available: boolean; exports: ActivityLogExport[] }>(
      orgPath(organizationSlug, "activity-logs", "exports"),
      options,
    );
  }

  /** `from` and `to` name the file after the person's own days, so send their offset too. */
  startExport(organizationSlug: string, body: { from: string; to: string }) {
    return this.request.json<{ export: ActivityLogExport }>(
      orgPath(organizationSlug, "activity-logs", "exports"),
      { method: "POST", body },
    );
  }

  /** A link that works for a few minutes. */
  downloadExport(organizationSlug: string, exportId: string) {
    return this.request.json<{ url: string; filename: string; expiresAt: string }>(
      orgPath(organizationSlug, "activity-logs", "exports", exportId, "download"),
    );
  }
}
