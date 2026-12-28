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
/** Uses the matches of one language for others that have none. */
export type MemoryLocaleFallback = {
  locales: string[];
  fallbackLocale: string;
  enabled: boolean;
};

/** Who sees the people and projects behind a memory's entries. `workspace` leaves vendors out. */
export type MemoryProvenanceVisibility = "everyone" | "workspace" | "managers";

/** How a memory makes suggestions in the editor and what projects add to it. */
export type MemorySettings = {
  suggestionMinScore: number;
  draftPenalty: number;
  autoAddFromProjects: boolean;
  provenanceVisibility: MemoryProvenanceVisibility;
  localeFallbacks: MemoryLocaleFallback[];
};
