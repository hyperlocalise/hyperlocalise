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
import { buildAutomationsPath, buildProjectPath } from "@/components/app-shell/navigation-config";
import type { ContentSource } from "@/packages/projects/tracking-syncs/content-source";

/** The page where a sync was set up, which also says why it stopped. */
export function contentSourcePath(
  source: Pick<ContentSource, "setUpIn" | "targetId">,
  { organizationSlug, projectId }: { organizationSlug: string; projectId: string },
): string {
  switch (source.setUpIn) {
    case "sync":
      return `${buildProjectPath(organizationSlug, projectId, "sync")}/${source.targetId}`;
    case "github_integration":
      return `/org/${organizationSlug}/integrations/github/repositories/${source.targetId}/automation`;
    case "automation":
      return buildAutomationsPath(organizationSlug, { projectId, automationId: source.targetId });
    case "workflow":
      return `${buildAutomationsPath(organizationSlug)}/visual-workflows/${source.targetId}`;
  }
}
