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
import { OrgNavLink } from "@/components/app-shell/org-nav-link";

import { buildProjectPath } from "@/components/app-shell/navigation-config";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { GuidelineProjects } from "@/packages/guidelines/assigning-guidelines/guideline-projects";

import {
  guidelineAssignmentProjectsQueryKey,
  guidelineAssignmentsQueryKey,
  withGuidelineFailureReason,
} from "./guideline-documents";

/** `GuidelineProjects` with the projects of the workspace. */
export function WorkspaceGuidelineProjects({
  organizationSlug,
  guidelineId,
  isGlobal,
  canUpdate,
}: {
  organizationSlug: string;
  guidelineId: string;
  isGlobal: boolean;
  canUpdate: boolean;
}) {
  const queryClient = useQueryClient();
  const { client, loading } = useGoSvcClient();
  const assignmentsQuery = useQuery({
    queryKey: guidelineAssignmentsQueryKey(organizationSlug),
    enabled: !loading,
    queryFn: ({ signal }) =>
      client.guidelines.listAllDocumentAssignments(organizationSlug, { signal }),
  });
  const projectsQuery = useQuery({
    queryKey: guidelineAssignmentProjectsQueryKey(organizationSlug),
    enabled: !loading,
    queryFn: ({ signal }) => client.project.list(organizationSlug, { signal }),
  });
  const refreshAssignments = () =>
    queryClient.invalidateQueries({ queryKey: guidelineAssignmentsQueryKey(organizationSlug) });

  const projects = projectsQuery.data?.projects ?? [];
  const names = new Map(projects.map((project) => [project.id, project.name]));
  const assignedIds =
    assignmentsQuery.data?.assignments.find((entry) => entry.documentId === guidelineId)
      ?.projectIds ?? [];

  return (
    <GuidelineProjects
      isGlobal={isGlobal}
      // Ids stand in for the names until those are loaded.
      assigned={assignedIds.map((id) => ({ id, name: names.get(id) ?? id }))}
      available={projects.filter((project) => !assignedIds.includes(project.id))}
      loading={loading || assignmentsQuery.isPending}
      loadFailed={assignmentsQuery.isLoadingError}
      onRetry={() => void assignmentsQuery.refetch()}
      canUpdate={canUpdate}
      renderProjectLink={(project, className) => (
        <OrgNavLink href={buildProjectPath(organizationSlug, project.id)} className={className}>
          {project.name}
        </OrgNavLink>
      )}
      onScopeChange={async (nextIsGlobal) => {
        await withGuidelineFailureReason(() =>
          client.guidelines.updateDocument(organizationSlug, guidelineId, {
            isGlobal: nextIsGlobal,
          }),
        );
        await Promise.all([
          refreshAssignments(),
          queryClient.invalidateQueries({
            queryKey: ["guideline-document", organizationSlug, undefined, guidelineId],
          }),
          queryClient.invalidateQueries({ queryKey: ["guideline-documents", organizationSlug] }),
        ]);
      }}
      onAssign={async (projectId) => {
        await withGuidelineFailureReason(() =>
          client.guidelines.attachDocumentProject(organizationSlug, guidelineId, projectId),
        );
        await refreshAssignments();
      }}
      onUnassign={async (projectId) => {
        await withGuidelineFailureReason(() =>
          client.guidelines.detachDocumentProject(organizationSlug, guidelineId, projectId),
        );
        void refreshAssignments();
      }}
    />
  );
}
