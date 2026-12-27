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
import type { SourceFileStringChanges } from "@/lib/projects/files/source-file-sync-report";

import type { ActivityLogItem } from "./go-svc-client.types";

/** An entry of a file's activity. The optional parts come with `include=details`. */
export type CatActivityLogItem = ActivityLogItem & {
  /** The source file version that an upload or a sync stored. */
  fileVersion?: {
    storedFileId: string;
    uploadSurface: string | null;
    commitSha: string | null;
    ingestState: "pending" | "ingesting" | "ingested" | "failed" | "skipped";
    isCurrent: boolean;
    changes: SourceFileStringChanges | null;
  };
  string?: { key: string; sourceText: string };
  /** What a save wrote. `before` is null for a first translation. */
  textChange?: { before: string | null; after: string };
};
