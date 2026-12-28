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

import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { GuidelinePicker } from "@/packages/guidelines/assigning-guidelines/guideline-picker";

import { assignableGuidelinesForProject } from "./assignable-guidelines";
import {
  guidelineAssignmentsQueryKey,
  guidelineDocumentsQueryKey,
  withGuidelineFailureReason,
} from "./guideline-documents";

/** `GuidelinePicker` with the workspace's guidelines that a project doesn't use yet. */
export function WorkspaceGuidelinePicker({
  organizationSlug,
  projectId,
  placement,
  onAssigned,
}: {
  organizationSlug: string;
  projectId: string;
  placement?: "footer" | "inline";
  onAssigned: (guidelineId: string) => void;
}) {
  const queryClient = useQueryClient();
  const { client, loading } = useGoSvcClient();
  const documentsQuery = useQuery({
    queryKey: guidelineDocumentsQueryKey(organizationSlug),
    enabled: !loading,
    queryFn: ({ signal }) =>
      client.guidelines.listDocuments(organizationSlug, undefined, { signal }),
  });
  const assignmentsQuery = useQuery({
    queryKey: guidelineAssignmentsQueryKey(organizationSlug),
    enabled: !loading,
    queryFn: ({ signal }) =>
      client.guidelines.listAllDocumentAssignments(organizationSlug, { signal }),
  });
  const assignments = new Map(
    (assignmentsQuery.data?.assignments ?? []).map((entry) => [entry.documentId, entry.projectIds]),
  );

  return (
    <GuidelinePicker
      placement={placement}
      loading={loading || documentsQuery.isPending || assignmentsQuery.isPending}
      guidelines={assignableGuidelinesForProject(
        documentsQuery.data ?? [],
        assignments,
        projectId,
      ).toSorted((a, b) => a.title.localeCompare(b.title))}
      onAssign={async (guidelineId) => {
        await withGuidelineFailureReason(() =>
          client.guidelines.attachDocumentProject(organizationSlug, guidelineId, projectId),
        );
        await Promise.all([
          queryClient.invalidateQueries({
            queryKey: guidelineAssignmentsQueryKey(organizationSlug),
          }),
          queryClient.invalidateQueries({
            queryKey: guidelineDocumentsQueryKey(organizationSlug, projectId),
          }),
        ]);
      }}
      onAssigned={onAssigned}
    />
  );
}
