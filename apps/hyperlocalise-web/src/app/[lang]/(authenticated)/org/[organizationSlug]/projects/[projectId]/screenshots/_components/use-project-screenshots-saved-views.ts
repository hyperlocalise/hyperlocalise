"use client";

"use client";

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
import { useWorkspaceSavedViews } from "@/components/saved-views/use-workspace-saved-views";
import type { ProjectScreenshotsQueryState } from "@/packages/screenshots/managing-screenshots/screenshots-page";
import { screenshotsViewFormat } from "@/packages/screenshots/managing-screenshots/screenshots-view-format";

/** The person's saved views of screenshots. */
export function useProjectScreenshotsSavedViews({
  organizationSlug,
  projectId,
  state,
  onOpen,
}: {
  organizationSlug: string;
  projectId: string;
  state: ProjectScreenshotsQueryState;
  onOpen: (state: ProjectScreenshotsQueryState) => void;
}) {
  return useWorkspaceSavedViews({
    organizationSlug,
    list: "screenshots",
    format: screenshotsViewFormat(projectId),
    state,
    onOpen,
  });
}
