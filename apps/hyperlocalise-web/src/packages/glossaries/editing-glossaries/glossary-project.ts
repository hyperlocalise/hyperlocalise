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
import type { ProjectIcon } from "@/packages/projects/choosing-project-icons/project-icon";

/** A project that uses the glossary. */
export type GlossaryProject = {
  projectId: string;
  projectName: string;
  targetLocales: string[];
  /** All glossaries of that project, the most important one first. */
  glossaries: { glossaryId: string; name: string; icon?: ProjectIcon | null }[];
};

/** What to change about the projects of a glossary. */
export type GlossaryProjectChanges = {
  attach: string[];
  detach: string[];
  /** The new order of a project's glossaries, for the projects where it changed. */
  orders: { projectId: string; glossaryIds: string[] }[];
};
