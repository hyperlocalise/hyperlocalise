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
import { useIntl } from "react-intl";

import { projectContentEditorBehaviorQueryKey } from "@/lib/ai/use-project-ai-disabled-by";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { LivePreviewSettings } from "@/packages/projects/setting-editor-behavior/live-preview-settings";
import { projectLivePreviewSettingsMessages as messages } from "@/packages/projects/setting-editor-behavior/live-preview-settings.messages";

/** Loads and saves the staging websites that may show a project's drafts. */
export function ProjectLivePreviewSettings({
  organizationSlug,
  projectId,
  canManage,
  onDirtyChange,
}: {
  organizationSlug: string;
  projectId: string;
  canManage: boolean;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const { client } = useGoSvcClient();
  const queryKey = projectContentEditorBehaviorQueryKey(organizationSlug, projectId);

  const behaviorQuery = useQuery({
    queryKey,
    queryFn: async () =>
      (await client.project.contentEditorBehavior(organizationSlug, projectId))
        .contentEditorBehavior,
  });

  return (
    <LivePreviewSettings
      sites={behaviorQuery.data ? (behaviorQuery.data.livePreviewUrls ?? []) : undefined}
      loadFailed={behaviorQuery.isError}
      canManage={canManage}
      onDirtyChange={onDirtyChange}
      onRetry={() => void behaviorQuery.refetch()}
      onSave={async (livePreviewUrls) => {
        try {
          const { contentEditorBehavior } = await client.project.updateContentEditorBehavior(
            organizationSlug,
            projectId,
            { livePreviewUrls },
          );
          queryClient.setQueryData(queryKey, contentEditorBehavior);
        } catch (error) {
          throw new Error(goSvcErrorMessage(error, intl.formatMessage(messages.saveFailed)), {
            cause: error,
          });
        }
      }}
    />
  );
}
