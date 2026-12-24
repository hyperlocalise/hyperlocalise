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
import type { StatusKind } from "@/components/ui/status-badge";

import type { KanbanStatus } from "./jobs-view-helpers";

/** What each job status means, for `StatusBadge` and `StatusMark`. */
export const JOB_STATUS_KINDS = {
  queued: "queued",
  running: "running",
  waiting_for_review: "waiting",
  failed: "failed",
  succeeded: "done",
  cancelled: "stopped",
} as const satisfies Record<KanbanStatus, StatusKind>;
