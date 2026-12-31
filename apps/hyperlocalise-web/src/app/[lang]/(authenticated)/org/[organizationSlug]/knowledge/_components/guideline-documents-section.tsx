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

import { buildOrganizationPath, buildProjectPath } from "@/components/app-shell/navigation-config";
import type { GuidelineDocument } from "@/lib/go-svc/go-svc-guidelines-api";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { loadingError } from "@/lib/loading-error";
import {
  GuidelineList,
  type ListedGuideline,
} from "@/packages/guidelines/browsing-guidelines/guideline-list";

import { assignableGuidelinesForProject } from "./assignable-guidelines";
import {
  guidelineAssignmentProjectsQueryKey,
  guidelineAssignmentsQueryKey,
  guidelineDocumentsQueryKey,
  guidelineDocumentsRefetchInterval,
  takeAddedGuidelines,
  toGuideline,
  withGuidelineFailureReason,
} from "./guideline-documents";
import { filterProjectVisibleGuidelineDocuments } from "./guideline-project-visible-documents";
import { WorkspaceGuidelinePicker } from "./workspace-guideline-picker";
import { WorkspaceGuidelineTextDialog } from "./workspace-guideline-text-dialog";
import { SearchMatch } from "@/components/ui/search-match";

/** The guidelines of the workspace, or of one project. */
export function GuidelineDocumentsSection({
  organizationSlug,
  projectId,
  canUpdate,
  canAssignGuideline = false,
  createGuidelineHref,
}: {
  organizationSlug: string;
  projectId?: string;
  canUpdate: boolean;
  /** Project page: attach existing org guidelines to this project (workspace writers). */
  canAssignGuideline?: boolean;
  /** When set, the list shows a link to the upload page (org writers and project pages). */
  createGuidelineHref?: string;
}) {
  const { client, loading } = useGoSvcClient();
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: guidelineDocumentsQueryKey(organizationSlug, projectId),
    enabled: !loading,
    queryFn: ({ signal }) =>
      client.guidelines.listDocuments(organizationSlug, projectId, { signal }),
    refetchInterval: (current) => guidelineDocumentsRefetchInterval(current.state.data),
  });
  // Project views filter server-side (?project= keeps global + assigned docs).
  // The client-side check below stays as a backup for cached unfiltered data.
  // Assignments and project names are always loaded so each row can show its
  // linked projects.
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
  const orgDocumentsQuery = useQuery({
    queryKey: guidelineDocumentsQueryKey(organizationSlug),
    enabled: !loading && projectId != null,
    queryFn: ({ signal }) =>
      client.guidelines.listDocuments(organizationSlug, undefined, { signal }),
  });

  const assignedIdsByDocument = new Map(
    (assignmentsQuery.data?.assignments ?? []).map((entry) => [entry.documentId, entry.projectIds]),
  );
  const projectNames = new Map(
    (projectsQuery.data?.projects ?? []).map((project) => [project.id, project.name]),
  );
  const documents = query.data ?? [];
  const visibleDocuments =
    projectId == null
      ? documents
      : filterProjectVisibleGuidelineDocuments(
          documents,
          projectId,
          assignedIdsByDocument,
          assignmentsQuery.data !== undefined,
        );
  const toListedGuideline = (document: GuidelineDocument): ListedGuideline => {
    const assignedIds = assignedIdsByDocument.get(document.id) ?? [];
    return {
      ...toGuideline(document),
      // Ids stand in for the names until those are loaded.
      linkedProjects: document.isGlobal
        ? null
        : assignedIds.map((id) => ({ id, name: projectNames.get(id) ?? id })),
      canUnassign:
        canAssignGuideline &&
        projectId != null &&
        assignedIds.includes(projectId) &&
        !document.isGlobal &&
        document.projectId == null,
    };
  };
  const hasAssignable =
    projectId != null &&
    canAssignGuideline &&
    assignmentsQuery.data !== undefined &&
    assignableGuidelinesForProject(orgDocumentsQuery.data ?? [], assignedIdsByDocument, projectId)
      .length > 0;

  const refreshList = () =>
    queryClient.invalidateQueries({
      queryKey: guidelineDocumentsQueryKey(organizationSlug, projectId),
    });
  const refreshAssignments = () =>
    queryClient.invalidateQueries({ queryKey: guidelineAssignmentsQueryKey(organizationSlug) });

  return (
    <GuidelineList
      guidelines={visibleDocuments.map(toListedGuideline)}
      state={{
        loading:
          loading ||
          query.isPending ||
          (projectId != null && (assignmentsQuery.isPending || orgDocumentsQuery.isPending)),
        error:
          loadingError(query) ??
          (projectId == null
            ? null
            : (loadingError(assignmentsQuery) ?? loadingError(orgDocumentsQuery))),
        onRetry: () => {
          void query.refetch();
          if (projectId) {
            void assignmentsQuery.refetch();
            void orgDocumentsQuery.refetch();
          }
        },
        upToDate: !query.isFetching && !assignmentsQuery.isFetching,
      }}
      emptyReason={
        hasAssignable
          ? "assignable"
          : projectId != null && documents.length > 0
            ? "not-for-project"
            : "none"
      }
      inProject={projectId != null}
      canUpdate={canUpdate}
      showActions={canUpdate || canAssignGuideline}
      addLink={createGuidelineHref ? <OrgNavLink href={createGuidelineHref} /> : undefined}
      renderGuidelineLink={({ id, title }) => {
        const path = `knowledge/${encodeURIComponent(id)}`;
        return (
          <OrgNavLink
            href={
              projectId
                ? buildProjectPath(organizationSlug, projectId, path)
                : buildOrganizationPath(organizationSlug, path)
            }
          >
            <SearchMatch text={title} />
          </OrgNavLink>
        );
      }}
      renderProjectLink={(project, className) => (
        <OrgNavLink href={buildProjectPath(organizationSlug, project.id)} className={className}>
          {project.name}
        </OrgNavLink>
      )}
      renderEditDialog={
        canUpdate
          ? ({ guideline, onOpenChange, onSaved }) => (
              <WorkspaceGuidelineTextDialog
                open={guideline != null}
                onOpenChange={onOpenChange}
                organizationSlug={organizationSlug}
                projectId={projectId}
                guideline={guideline}
                onSaved={onSaved}
              />
            )
          : undefined
      }
      renderPicker={
        projectId && canAssignGuideline
          ? ({ placement, onAssigned }) => (
              <WorkspaceGuidelinePicker
                organizationSlug={organizationSlug}
                projectId={projectId}
                placement={placement}
                onAssigned={onAssigned}
              />
            )
          : undefined
      }
      onAlwaysApplyChange={async (guidelineId, mandatory) => {
        const update = withGuidelineFailureReason(() =>
          client.guidelines.updateDocument(organizationSlug, guidelineId, { mandatory }, projectId),
        );
        await update.catch((error: unknown) => {
          void refreshList();
          throw error;
        });
        await refreshList();
      }}
      onDelete={(guidelineId) =>
        client.guidelines
          .deleteDocument(organizationSlug, guidelineId, projectId)
          .finally(() => void refreshList())
      }
      onUnassign={(guidelineId) =>
        withGuidelineFailureReason(async () => {
          if (!projectId) return;
          await client.guidelines.detachDocumentProject(organizationSlug, guidelineId, projectId);
        }).finally(() => {
          void refreshList();
          void refreshAssignments();
        })
      }
      onAssign={async (guidelineId) => {
        if (!projectId) return;
        await withGuidelineFailureReason(() =>
          client.guidelines.attachDocumentProject(organizationSlug, guidelineId, projectId),
        );
        await Promise.all([refreshList(), refreshAssignments()]);
      }}
      takeAdded={() => takeAddedGuidelines(queryClient, organizationSlug)}
    />
  );
}
