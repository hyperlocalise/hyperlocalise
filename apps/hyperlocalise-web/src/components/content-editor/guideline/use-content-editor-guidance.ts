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
import { apiClient } from "@/lib/api-client-instance";
import type { GoSvcClient } from "@/lib/go-svc/go-svc-client";
import type { GuidelineDocument } from "@/lib/go-svc/go-svc-guidelines-api";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { parseProviderProjectId } from "@/lib/providers/jobs/tms-provider-resource-id";

const NO_DOCUMENTS: GuidelineDocument[] = [];

const liveDocumentsRoute = () =>
  apiClient.api.orgs[":organizationSlug"].projects[":projectId"].files.detail.cat.guidance
    .documents;

/**
 * The style guide and guidelines of the project open in the editor.
 *
 * A project stored here has one editor route for both, which someone who reaches the project
 * through a task can read too. A project read live from another TMS has an encoded id and may have
 * no row for that route, so this app serves its guidelines after checking the project there.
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
      const response = await liveDocumentsRoute().$get(
        { param: { organizationSlug, projectId } },
        { init: { signal } },
      );
      if (response.status !== 200) {
        throw new Error(`Couldn't load guidelines (${response.status})`);
      }
      return (await response.json()).guidelineDocuments;
    },
  });

  const loadDocument = async (documentId: string, signal: AbortSignal) => {
    if (!isLiveTmsProject) {
      const document = await client.guidelines.getEditorGuidanceDocument(
        organizationSlug,
        projectId,
        documentId,
        { signal },
      );
      return document.content ?? "";
    }
    const response = await liveDocumentsRoute()[":documentId"].$get(
      { param: { organizationSlug, projectId, documentId } },
      { init: { signal } },
    );
    if (response.status !== 200) {
      throw new Error(`Couldn't load guideline (${response.status})`);
    }
    return (await response.json()).guidelineDocument.content ?? "";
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
        isError: projectQuery.isLoadingError,
        refetch: () => void projectQuery.refetch(),
      },
      documents: {
        items: liveDocumentsQuery.data ?? NO_DOCUMENTS,
        isPending: liveDocumentsQuery.isPending,
        isError: liveDocumentsQuery.isLoadingError,
        refetch: () => void liveDocumentsQuery.refetch(),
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
      isError: guidanceQuery.isLoadingError,
      refetch: () => void guidanceQuery.refetch(),
    },
    documents: {
      items: guidanceQuery.data?.guidelineDocuments ?? NO_DOCUMENTS,
      isPending: guidanceQuery.isPending,
      isError: guidanceQuery.isLoadingError,
      refetch: () => void guidanceQuery.refetch(),
    },
  };
}
