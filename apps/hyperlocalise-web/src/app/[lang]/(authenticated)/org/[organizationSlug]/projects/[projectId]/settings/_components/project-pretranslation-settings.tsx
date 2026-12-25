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

import type { ProjectContentEditorBehavior } from "@/lib/go-svc/go-svc-client.types";
import { withGoSvcErrorReason } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { PretranslationSettings } from "@/packages/projects/setting-editor-behavior/pretranslation-settings";

/** The project's pre-translation settings; they share the Content Editor behavior endpoint. */
export function ProjectPretranslationSettings({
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
  // The same key as the Content Editor behavior section, so the page loads the settings once.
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
    <PretranslationSettings
      policy={behaviorQuery.data?.pretranslation}
      isLoading={behaviorQuery.isLoading}
      isError={behaviorQuery.isError}
      canManage={canManage}
      onChange={async (change) => {
        const updated = await withGoSvcErrorReason(
          goSvcClient.project.updateContentEditorBehavior(organizationSlug, projectId, {
            pretranslation: change,
          }),
        );
        queryClient.setQueryData(queryKey, updated.contentEditorBehavior);
      }}
    />
  );
}
