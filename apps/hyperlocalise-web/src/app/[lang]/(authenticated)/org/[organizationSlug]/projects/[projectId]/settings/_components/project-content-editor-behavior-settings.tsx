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
import { useQuery, useQueryClient } from "@tanstack/react-query";

import { withGoSvcErrorReason } from "@/lib/go-svc/go-svc-error";
import type { ProjectContentEditorBehavior } from "@/lib/go-svc/go-svc-client.types";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { EditorBehaviorSettings } from "@/packages/projects/setting-editor-behavior/editor-behavior-settings";

/** Loads and saves how the content editor behaves in a project of the workspace. */
export function ProjectContentEditorBehaviorSettings({
  organizationSlug,
  projectId,
  canManage,
}: {
  organizationSlug: string;
  projectId: string;
  canManage: boolean;
}) {
  const queryClient = useQueryClient();
  const { client: goSvcClient } = useGoSvcClient();
  const queryKey = ["project-content-editor-behavior", organizationSlug, projectId];
  const behaviorQuery = useQuery({
    queryKey,
    queryFn: async () =>
      (
        await withGoSvcErrorReason(
          goSvcClient.project.contentEditorBehavior(organizationSlug, projectId),
        )
      ).contentEditorBehavior as ProjectContentEditorBehavior,
  });

  return (
    <EditorBehaviorSettings
      behavior={behaviorQuery.data}
      isLoading={behaviorQuery.isLoading}
      isError={behaviorQuery.isError}
      isRetrying={behaviorQuery.isFetching}
      canManage={canManage}
      onRetry={() => void behaviorQuery.refetch()}
      onPreviewGrouping={async () =>
        (
          await withGoSvcErrorReason(
            goSvcClient.project.previewContentEditorBehavior(organizationSlug, projectId),
          )
        ).preview
      }
      onChange={async (change) => {
        const updated = await withGoSvcErrorReason(
          goSvcClient.project.updateContentEditorBehavior(organizationSlug, projectId, change),
        );
        queryClient.setQueryData(queryKey, updated.contentEditorBehavior);
      }}
    />
  );
}
