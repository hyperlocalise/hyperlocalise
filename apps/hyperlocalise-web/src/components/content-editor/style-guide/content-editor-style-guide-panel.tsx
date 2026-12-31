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
import { OrgNavLink } from "@/components/app-shell/org-nav-link";

import { buildProjectPath } from "@/components/app-shell/navigation-config";
import { useContentEditorGuidance } from "@/components/content-editor/guideline/use-content-editor-guidance";
import { StyleGuidePanel } from "@/packages/content-editor/reading-guidelines/style-guide-panel";

/** The style guide of the project that is open in the editor. */
export function ContentEditorStyleGuidePanel({
  organizationSlug,
  projectId,
  canWriteProjects = false,
}: {
  organizationSlug: string;
  projectId: string;
  canWriteProjects?: boolean;
}) {
  const guidance = useContentEditorGuidance({
    organizationSlug,
    projectId,
    withDocuments: false,
  });
  const canEdit = canWriteProjects && !guidance.taskScoped && guidance.styleGuide.isNative;

  return (
    <StyleGuidePanel
      isRefreshing={guidance.isFetching}
      styleGuide={guidance.styleGuide}
      settingsLink={
        canEdit ? (
          <OrgNavLink href={buildProjectPath(organizationSlug, projectId, "settings")} />
        ) : undefined
      }
    />
  );
}
