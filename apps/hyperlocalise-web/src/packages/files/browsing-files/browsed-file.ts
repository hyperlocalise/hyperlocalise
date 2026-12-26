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
import type { SourceFileIngestState } from "@/lib/projects/files/source-file-ingest-state";
import type { JobStatus } from "@/packages/jobs/tracking-jobs/job-status";

/** What the list knows about a file. The app's own file records have more, and callbacks get them back whole. */
export type BrowsedFile = {
  sourcePath: string;
  filename: string;
  uploadedAt: string;
  byteSize: number | null;
  /** Whether the text of a file stored here has been read. */
  ingestState?: SourceFileIngestState;
  ingestError?: string | null;
  /** The file or string in a connected TMS; null for a file stored here. */
  provider: {
    resourceType: "file" | "key";
    externalResourceId: string;
    revision: string | null;
    format: string | null;
  } | null;
  latestJob: { status: JobStatus } | null;
  /** Hidden from translators, by a TMS, by a manager, or because every string in it is hidden. */
  isHidden?: boolean;
  /** A manager hid this file, so a manager can show it again. */
  isFileHidden?: boolean;
};

/** How much of a file is done, in one language or in all of them together. */
export type FileProgress = {
  sourcePath?: string;
  externalResourceId?: string;
  translationProgress: number;
  approvalProgress: number;
  phrases: { total: number; translated: number; approved: number };
  words?: { total: number; translated: number; approved: number };
  /**
   * The size of the file itself. It is there when several languages are counted together, because
   * `phrases` and `words` then have each string once for every language.
   */
  source?: { phrases: number; words: number };
};
