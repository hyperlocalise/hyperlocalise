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
import Link from "next/link";

import { buildProjectPath } from "@/components/app-shell/navigation-config";
import { useContentEditorGuidance } from "@/components/content-editor/guideline/use-content-editor-guidance";
import { StyleGuideSheet } from "@/packages/content-editor/reading-guidelines/style-guide-sheet";

/** The style guide of the project that is open in the editor. */
export function ContentEditorStyleGuideSheet({
  organizationSlug,
  projectId,
  open,
  onOpenChange,
  canWriteProjects = false,
}: {
  organizationSlug: string;
  projectId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  canWriteProjects?: boolean;
}) {
  const guidance = useContentEditorGuidance({
    organizationSlug,
    projectId,
    open,
    withDocuments: false,
  });
  const canEdit = canWriteProjects && !guidance.taskScoped && guidance.styleGuide.isNative;

  return (
    <StyleGuideSheet
      open={open}
      onOpenChange={onOpenChange}
      isRefreshing={guidance.isFetching}
      styleGuide={guidance.styleGuide}
      settingsLink={
        canEdit ? (
          <Link href={buildProjectPath(organizationSlug, projectId, "settings")} />
        ) : undefined
      }
    />
  );
}
