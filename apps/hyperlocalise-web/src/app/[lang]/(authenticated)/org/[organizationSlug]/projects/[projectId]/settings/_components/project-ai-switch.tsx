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

import { projectContentEditorBehaviorQueryKey } from "@/lib/ai/use-project-ai-disabled-by";
import { withGoSvcErrorReason } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { ProjectAiSettings } from "@/packages/projects/editing-project-settings/project-ai-settings";

/** The project's own AI switch. It shares the Content Editor behavior endpoint and its query. */
export function ProjectAiSwitch({
  organizationSlug,
  projectId,
  canManage,
}: {
  organizationSlug: string;
  projectId: string;
  canManage: boolean;
}) {
  const queryClient = useQueryClient();
  const { client } = useGoSvcClient();
  const queryKey = projectContentEditorBehaviorQueryKey(organizationSlug, projectId);
  const behaviorQuery = useQuery({
    queryKey,
    queryFn: async () =>
      (await client.project.contentEditorBehavior(organizationSlug, projectId))
        .contentEditorBehavior,
  });
  const behavior = behaviorQuery.data;
  const disabledBy = behavior?.aiDisabledBy ?? null;

  return (
    <ProjectAiSettings
      ai={
        behavior && {
          isOff: behavior.aiDisabled ?? false,
          offAbove: disabledBy === "project" ? null : disabledBy,
        }
      }
      isError={behaviorQuery.isError}
      canManage={canManage}
      onChange={async (aiDisabled) => {
        const updated = await withGoSvcErrorReason(
          client.project.updateContentEditorBehavior(organizationSlug, projectId, { aiDisabled }),
        );
        queryClient.setQueryData(queryKey, updated.contentEditorBehavior);
      }}
    />
  );
}
