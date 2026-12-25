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
import Link from "next/link";

import { buildOrganizationPath, buildProjectPath } from "@/components/app-shell/navigation-config";
import { saveGoSvcDownload } from "@/lib/go-svc/save-go-svc-download";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { GuidelineView } from "@/packages/guidelines/editing-guidelines/guideline-view";

import {
  guidelineDocumentsQueryKey,
  guidelineDocumentsRefetchInterval,
  toGuideline,
  withGuidelineFailureReason,
} from "./guideline-documents";
import { WorkspaceGuidelineProjects } from "./workspace-guideline-projects";
import { WorkspaceGuidelineSourcePanel } from "./workspace-guideline-source-panel";
import { WorkspaceGuidelineTextDialog } from "./workspace-guideline-text-dialog";

/** The page of one guideline, in the workspace or in one of its projects. */
export function GuidelineDocumentDetailContent({
  organizationSlug,
  projectId,
  documentId,
  canUpdate,
}: {
  organizationSlug: string;
  projectId?: string;
  documentId: string;
  canUpdate: boolean;
}) {
  // Project pages are readonly; project scope is managed on the org detail page.
  const canEdit = projectId ? false : canUpdate;
  const queryClient = useQueryClient();
  const { client, loading } = useGoSvcClient();
  const documentQuery = useQuery({
    queryKey: ["guideline-document", organizationSlug, projectId, documentId],
    enabled: !loading,
    queryFn: ({ signal }) =>
      client.guidelines.getDocument(organizationSlug, documentId, projectId, { signal }),
    refetchInterval: ({ state }) =>
      guidelineDocumentsRefetchInterval(state.data ? [state.data] : undefined),
  });
  const document = documentQuery.isError ? undefined : documentQuery.data;
  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({
        queryKey: ["guideline-document", organizationSlug, projectId, documentId],
      }),
      queryClient.invalidateQueries({
        queryKey: guidelineDocumentsQueryKey(organizationSlug, projectId),
      }),
    ]);

  return (
    <GuidelineView
      guideline={document ? toGuideline(document) : null}
      loading={loading || documentQuery.isPending}
      onRetry={() => void documentQuery.refetch()}
      backLink={
        <Link
          href={
            projectId
              ? buildProjectPath(organizationSlug, projectId, "knowledge")
              : buildOrganizationPath(organizationSlug, "knowledge")
          }
        />
      }
      canEdit={canEdit}
      onAlwaysApplyChange={async (mandatory) => {
        const update = withGuidelineFailureReason(() =>
          client.guidelines.updateDocument(organizationSlug, documentId, { mandatory }, projectId),
        );
        await update.catch((error: unknown) => {
          void refresh();
          throw error;
        });
        await refresh();
      }}
      onDownload={() =>
        withGuidelineFailureReason(async () => {
          const file = await client.guidelines.downloadDocument(
            organizationSlug,
            documentId,
            projectId,
          );
          saveGoSvcDownload(file, document?.filename || "guideline");
        })
      }
      renderSource={({ onUnlinked }) =>
        document?.source ? (
          <WorkspaceGuidelineSourcePanel
            organizationSlug={organizationSlug}
            guidelineId={document.id}
            source={document.source}
            canUpdate={canEdit}
            onUnlinked={onUnlinked}
          />
        ) : null
      }
      projects={
        document && document.projectId == null ? (
          <WorkspaceGuidelineProjects
            organizationSlug={organizationSlug}
            guidelineId={document.id}
            isGlobal={document.isGlobal ?? false}
            canUpdate={canEdit}
          />
        ) : null
      }
      renderEditDialog={({ open, onOpenChange, onSaved }) => (
        <WorkspaceGuidelineTextDialog
          open={open}
          onOpenChange={onOpenChange}
          organizationSlug={organizationSlug}
          projectId={projectId}
          guideline={open && document ? toGuideline(document) : null}
          onSaved={onSaved}
        />
      )}
    />
  );
}
