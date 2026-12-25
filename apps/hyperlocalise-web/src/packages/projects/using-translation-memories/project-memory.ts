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
/** How a project uses a translation memory. */
export type MemoryAttachmentRole = "working" | "master" | "reference";

/** A translation memory that a project uses. */
export type ProjectMemory = {
  memoryId: string;
  memoryName: string;
  source: "native" | "external_tms";
  status: string;
  role: MemoryAttachmentRole;
  /** A Master TM promotes approved translations when a task chain finishes. */
  autoPromote: boolean;
  /** Points taken off the memory's match scores in this project, 0 to 50. */
  matchPenalty: number;
  /** On a Master TM, the approved translations it does not hold yet; null otherwise. */
  pendingPromotionCount: number | null;
};

/** A change to how a project uses a memory. */
export type ProjectMemoryChange = Partial<
  Pick<ProjectMemory, "role" | "autoPromote" | "matchPenalty">
>;
