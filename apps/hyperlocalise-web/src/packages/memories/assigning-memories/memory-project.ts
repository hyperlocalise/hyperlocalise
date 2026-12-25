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
/** How a project uses a memory. */
export type MemoryRole = "working" | "master" | "reference";

export type MemoryInOrder = { memoryId: string; name: string };

/** A project that uses the memory. */
export type MemoryProject = {
  projectId: string;
  projectName: string;
  role: MemoryRole;
  /** On a Master memory: promote approved translations when a task chain finishes. */
  autoPromote: boolean;
  /** Points taken off the memory's match scores in this project. */
  matchPenalty: number;
  targetLocales?: string[];
  /** Every memory the project uses, first the one that wins. */
  memories?: MemoryInOrder[];
};

/** A project that does not use the memory yet. */
export type AssignableMemoryProject = {
  projectId: string;
  projectName: string;
  targetLocales: string[];
  /** The memories it uses now, first the one that wins. */
  memories: MemoryInOrder[];
};

export type MemoryProjectChange = {
  projectId: string;
  role?: MemoryRole;
  autoPromote?: boolean;
  matchPenalty?: number;
};

/** What to change about the projects of a memory. */
export type MemoryProjectChanges = {
  attach: MemoryProjectChange[];
  update: MemoryProjectChange[];
  detach: string[];
  /** The new order of a project's memories, for the projects where it changed. */
  orders: { projectId: string; memoryIds: string[] }[];
};
