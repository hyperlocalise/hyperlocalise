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
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useIntl } from "react-intl";

import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { goSvcErrorMessage, withGoSvcErrorReason } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { ProjectMemoriesPanel } from "@/packages/projects/using-translation-memories/project-memories-panel";
import { projectTranslationMemoriesMessages as messages } from "@/packages/projects/using-translation-memories/project-memories-panel.messages";

export function projectTranslationMemoriesQueryKey(organizationSlug: string, projectId: string) {
  return ["project-translation-memories", organizationSlug, projectId];
}

/** Loads and saves the translation memories of a project of the workspace. */
export function ProjectTranslationMemoriesPanel({
  organizationSlug,
  projectId,
  canManage,
}: {
  organizationSlug: string;
  projectId: string;
  canManage: boolean;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const { client: goSvcClient } = useGoSvcClient();
  const queryKey = projectTranslationMemoriesQueryKey(organizationSlug, projectId);
  const [promoteTargetId, setPromoteTargetId] = useState<string | null>(null);

  const attachmentsQuery = useQuery({
    queryKey,
    queryFn: async () => {
      try {
        const body = await goSvcClient.memory.projects.listForProject(organizationSlug, projectId);
        return body.attachments;
      } catch (error) {
        throw new Error(goSvcErrorMessage(error, intl.formatMessage(messages.loadError)), {
          cause: error,
        });
      }
    },
  });

  const sharedProjectsQuery = useQuery({
    queryKey: ["translation-memory-projects", organizationSlug, promoteTargetId],
    enabled: promoteTargetId !== null,
    queryFn: async () => {
      const body = await goSvcClient.memory.projects.list(organizationSlug, promoteTargetId ?? "");
      return body.projects;
    },
  });

  return (
    <ProjectMemoriesPanel
      memories={attachmentsQuery.data}
      isLoading={attachmentsQuery.isLoading}
      loadError={attachmentsQuery.error?.message ?? null}
      canManage={canManage}
      promoting={{
        otherProjects: sharedProjectsQuery.data?.filter(
          (project) => project.projectId !== projectId,
        ).length,
        isError: sharedProjectsQuery.isError,
        isRetrying: sharedProjectsQuery.isFetching,
        onRetry: () => void sharedProjectsQuery.refetch(),
      }}
      renderMemoryLink={(memoryId, props) => (
        <OrgNavLink href={`/org/${organizationSlug}/translation-memories/${memoryId}`} {...props} />
      )}
      onRetry={() => void attachmentsQuery.refetch()}
      onReload={() => queryClient.invalidateQueries({ queryKey })}
      onChange={(memoryId, change) =>
        withGoSvcErrorReason(
          goSvcClient.memory.projects.attach(organizationSlug, memoryId, { projectId, ...change }),
        )
      }
      onPromoteTargetChange={setPromoteTargetId}
      onPromote={(memoryId) =>
        withGoSvcErrorReason(
          goSvcClient.memory.entries.promoteFromProject(organizationSlug, memoryId, { projectId }),
        )
      }
    />
  );
}
