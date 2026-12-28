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
import type { MemoryInterchangeFormat } from "@/lib/memory/interchange-formats";

export type MemoryImportStatus =
  | "upload_pending"
  | "queued"
  | "running"
  | "preview_completed"
  | "completed"
  | "partially_successful"
  | "failed";

/** One import into a memory, or one export from it, as the history lists it. */
export type MemoryImportAttempt = {
  id: string;
  operation: "import" | "export";
  status: MemoryImportStatus;
  format: MemoryInterchangeFormat;
  /** The file people imported. */
  sourceFilename: string | null;
  /** The file an export made. */
  resultFilename: string | null;
  /** What it read, saved and left out. `memoryImportHistorySummary` reads it. */
  counts: Record<string, unknown> | null;
  /** Who started it. */
  actorDisplayName: string | null;
  createdAt: string;
};
