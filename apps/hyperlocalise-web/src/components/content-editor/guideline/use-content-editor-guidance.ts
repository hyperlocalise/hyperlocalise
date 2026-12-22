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
import { useQuery } from "@tanstack/react-query";

import { useProjectPageQuery } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/_components/project-page-shell";
import type { GoSvcClient } from "@/lib/go-svc/go-svc-client";
import type { GuidelineDocument } from "@/lib/go-svc/go-svc-guidelines-api";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { parseProviderProjectId } from "@/lib/providers/jobs/tms-provider-resource-id";

const NO_DOCUMENTS: GuidelineDocument[] = [];

/**
 * The style guide and guidelines of the project open in the editor.
 *
 * A project stored here has one editor route for both, which someone who reaches the project
 * through a task can read too. A project read live from another TMS has an encoded id and no row
 * for that route, so it keeps the project and workspace guideline reads.
 */
export function useContentEditorGuidance({
  organizationSlug,
  projectId,
  open,
  withDocuments,
  client: clientProp,
}: {
  organizationSlug: string;
  projectId: string;
  open: boolean;
  /** False on a plan without guidelines, where only the style guide is shown. */
  withDocuments: boolean;
  client?: GoSvcClient;
}) {
  const { client: hookClient, loading: clientLoading } = useGoSvcClient();
  const client = clientProp ?? hookClient;
  const enabled = open && (clientProp != null || !clientLoading);
  const isLiveTmsProject = parseProviderProjectId(projectId) !== null;

  const guidanceQuery = useQuery({
    queryKey: ["content-editor-guidance", organizationSlug, projectId],
    enabled: enabled && !isLiveTmsProject,
    // Reopening the sheet after an edit in settings must show the edit.
    staleTime: 0,
    queryFn: ({ signal }) =>
      client.guidelines.getEditorGuidance(organizationSlug, projectId, { signal }),
  });

  const projectQuery = useProjectPageQuery(organizationSlug, projectId, {
    enabled: open && isLiveTmsProject,
  });
  const liveDocumentsQuery = useQuery({
    queryKey: ["guideline-sheet-live-documents", organizationSlug, projectId],
    enabled: enabled && isLiveTmsProject && withDocuments,
    queryFn: async ({ signal }) => {
      const [documents, { assignments }] = await Promise.all([
        client.guidelines.listDocuments(organizationSlug, undefined, { signal }),
        client.guidelines.listAllDocumentAssignments(organizationSlug, { signal }),
      ]);
      const assigned = new Set(
        assignments
          .filter((assignment) => assignment.projectIds.includes(projectId))
          .map((assignment) => assignment.documentId),
      );
      return documents.filter(
        (document) =>
          document.projectId == null && (document.isGlobal || assigned.has(document.id)),
      );
    },
  });

  const loadDocument = async (documentId: string, signal: AbortSignal) => {
    const document = isLiveTmsProject
      ? await client.guidelines.getDocument(organizationSlug, documentId, undefined, { signal })
      : await client.guidelines.getEditorGuidanceDocument(organizationSlug, projectId, documentId, {
          signal,
        });
    return document.content ?? "";
  };

  if (isLiveTmsProject) {
    return {
      enabled,
      loadDocument,
      taskScoped: false,
      isFetching: projectQuery.isFetching,
      styleGuide: {
        content: projectQuery.data?.translationContextValue ?? "",
        isNative: projectQuery.data?.source === "native",
        isPending: projectQuery.isPending,
        isError: projectQuery.isError,
      },
      documents: {
        items: liveDocumentsQuery.data ?? NO_DOCUMENTS,
        isPending: liveDocumentsQuery.isPending,
        isError: liveDocumentsQuery.isError,
      },
    };
  }
  return {
    enabled,
    loadDocument,
    // Until the server says otherwise, offer no links to project pages: they may be closed to them.
    taskScoped: guidanceQuery.data?.taskScoped ?? true,
    isFetching: guidanceQuery.isFetching,
    styleGuide: {
      content: guidanceQuery.data?.styleGuide ?? "",
      isNative: guidanceQuery.data?.projectSource === "native",
      isPending: guidanceQuery.isPending,
      isError: guidanceQuery.isError,
    },
    documents: {
      items: guidanceQuery.data?.guidelineDocuments ?? NO_DOCUMENTS,
      isPending: guidanceQuery.isPending,
      isError: guidanceQuery.isError,
    },
  };
}
