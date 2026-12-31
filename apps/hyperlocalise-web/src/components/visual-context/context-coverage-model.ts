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
import { buildProjectPath } from "@/components/app-shell/navigation-config";
import { DEFAULT_PROJECT_BRANCH_NAME } from "@/lib/projects/branches/project-branch-name";
import {
  contentEditorWorkspaceQueueAdvancedParam,
  serializeAdvancedQueueFilter,
  type ContentEditorScreenshotFilter,
} from "@/lib/projects/content-editor/content-editor-advanced-queue-filter";
import type { ProjectVisualContextCoverageCounts } from "@/lib/visual-context/project-screenshots.types";

/** Prefix of every coverage query of a project, to refetch after bindings change. */
export const contextCoverageQueryKey = (organizationSlug: string, projectId: string) =>
  ["context-coverage", organizationSlug, projectId] as const;

/**
 * Shares of a string count, in percent. Covered rounds down so a project with one string
 * left never reads as 100%; the pending share is what is left of the rounded total.
 */
export function contextCoveragePercents(counts: ProjectVisualContextCoverageCounts) {
  if (counts.totalStrings <= 0) {
    return { covered: 0, pending: 0 };
  }
  const covered = Math.floor((counts.coveredStrings * 100) / counts.totalStrings);
  const withPending = Math.floor(
    ((counts.coveredStrings + counts.pendingStrings) * 100) / counts.totalStrings,
  );
  return { covered, pending: Math.max(0, withPending - covered) };
}

/** Opens the editor on the strings in one coverage state, for one file or the whole branch. */
export function buildContextCoverageEditorHref(input: {
  organizationSlug: string;
  projectId: string;
  branch: string;
  state: ContentEditorScreenshotFilter;
  sourcePath?: string | null;
}) {
  const params = new URLSearchParams();
  if (input.sourcePath) {
    params.set("sourcePath", input.sourcePath);
  }
  if (input.branch && input.branch !== DEFAULT_PROJECT_BRANCH_NAME) {
    params.set("branch", input.branch);
  }
  params.set(
    contentEditorWorkspaceQueueAdvancedParam,
    serializeAdvancedQueueFilter({ screenshots: input.state })!,
  );
  return `${buildProjectPath(input.organizationSlug, input.projectId, "strings")}?${params.toString()}`;
}
