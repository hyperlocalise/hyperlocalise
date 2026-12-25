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
import type { MemoryInterchangeAttemptStatus } from "@/lib/go-svc/go-svc-client.types";

/** What each state of a translation memory import means. A finished preview waits for a person. */
export const TM_IMPORT_STATUS_KINDS = {
  upload_pending: "queued",
  queued: "queued",
  running: "running",
  preview_completed: "waiting",
  completed: "done",
  partially_successful: "problem",
  failed: "failed",
} as const satisfies Record<MemoryInterchangeAttemptStatus, StatusKind>;
